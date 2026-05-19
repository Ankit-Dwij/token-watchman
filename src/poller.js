import { store } from './db.js';
import { fetchLatestTweets } from './twitter.js';
import { analyzeTweet } from './detector.js';
import { sendAlertTo } from './telegram.js';
import { config } from './config.js';

// Twitter snowflake epoch (2010-11-04T01:42:54.657Z). The top 41 bits of a
// tweet id encode the post timestamp, letting us derive a "minimum id for
// time T" without parsing the createdAt string.
const TWITTER_EPOCH_MS = 1288834974657n;
function msToSnowflake(ms) {
  return (BigInt(ms) - TWITTER_EPOCH_MS) << 22n;
}

function toBigIntSafe(idLike) {
  try {
    return BigInt(idLike);
  } catch {
    return null;
  }
}

async function deliverToSubscribers(handle, payload) {
  const chatIds = store.chatsForHandle(handle);
  let allDelivered = true;
  for (const chatId of chatIds) {
    const result = await sendAlertTo(chatId, payload);
    if (result === 'dead') {
      store.purgeChat(chatId);
    } else if (result === 'error') {
      allDelivered = false;
    }
  }
  return allDelivered;
}

async function processTweet(handle, t) {
  const { addresses, launches, hasSignal } = analyzeTweet(t.text);
  if (!hasSignal) return true;
  return await deliverToSubscribers(handle, { tweet: t, addresses, launches });
}

async function pollOne({ handle, last_tweet_id, added_at }) {
  let tweets;
  try {
    tweets = await fetchLatestTweets(handle);
  } catch (err) {
    console.error(`[poll] @${handle}: ${err.message}`);
    return;
  }
  if (tweets.length === 0) return;

  // Threshold for "newer than what we've already handled":
  //   - with a cursor: BigInt of the cursor itself
  //   - without a cursor (first poll): derived from added_at, so tweets posted
  //     after the user ran /add are picked up even on the very first tick
  const cursorBig = last_tweet_id ? toBigIntSafe(last_tweet_id) : null;
  const threshold = cursorBig != null ? cursorBig : msToSnowflake(added_at);

  // Pick fresh by numeric comparison, not string equality. This way a flaky
  // twitterapi.io response that omits the cursor row won't make us treat
  // everything as fresh and rewind the cursor backwards.
  const fresh = tweets.filter((t) => {
    const id = toBigIntSafe(t.id);
    return id != null && id > threshold;
  });

  if (fresh.length === 0) {
    // No new signal-eligible tweets. Baseline the cursor on first poll so
    // we have a fast comparison anchor going forward.
    if (!last_tweet_id && tweets[0]?.id) {
      store.setLastTweet(handle, tweets[0].id);
    }
    return;
  }

  // Process oldest-first so alerts arrive chronologically. Track the newest
  // tweet id we successfully handled (delivered, or had no signal).
  let lastHandledBig = cursorBig;
  let lastHandledId = last_tweet_id;
  for (const t of [...fresh].reverse()) {
    const ok = await processTweet(handle, t);
    if (!ok) break; // transient delivery error — retry from here next tick
    const idBig = toBigIntSafe(t.id);
    if (idBig != null && (lastHandledBig == null || idBig > lastHandledBig)) {
      lastHandledBig = idBig;
      lastHandledId = t.id;
    }
  }

  // Strictly monotonic: only advance, never rewind.
  if (
    lastHandledId &&
    lastHandledId !== last_tweet_id &&
    (cursorBig == null || (lastHandledBig != null && lastHandledBig > cursorBig))
  ) {
    store.setLastTweet(handle, lastHandledId);
  }
}

let running = false;
async function tick() {
  if (running) return;
  running = true;
  try {
    const accounts = store.listAccountsToPoll();
    for (const a of accounts) {
      await pollOne(a);
    }
  } finally {
    running = false;
  }
}

export function startPoller() {
  tick();
  setInterval(tick, config.pollIntervalMs);
}
