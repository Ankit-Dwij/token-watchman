import { config } from './config.js';

async function call(path, params) {
  const url = new URL(path, config.twitterapi.baseUrl);
  for (const [k, v] of Object.entries(params || {})) {
    if (v != null) url.searchParams.set(k, v);
  }
  const res = await fetch(url, {
    headers: { 'X-API-Key': config.twitterapi.key },
  });
  if (!res.ok) {
    throw new Error(`twitterapi.io ${res.status}: ${await res.text().catch(() => '')}`);
  }
  const json = await res.json();
  if (json?.status === 'error') {
    throw new Error(`twitterapi.io error: ${json.message || 'unknown'}`);
  }
  return json;
}

// Concatenates the main tweet text with any retweeted / quoted body so the
// detector sees the full content. RTs in particular often have empty top-level
// text and put the real content under retweeted_tweet.
function fullText(t) {
  return [t?.text, t?.retweeted_tweet?.text, t?.quoted_tweet?.text]
    .filter(Boolean)
    .join('\n\n');
}

// https://docs.twitterapi.io/api-reference/endpoint/get_user_last_tweets
// The docs advertise a flat { tweets, has_next_page, next_cursor } but the
// live API actually returns { status, code, msg, data: { pin_tweet, tweets } }.
// We accept either shape so we don't break if they realign with the docs.
// Tweets are newest-first, up to ~20 per page.
export async function fetchLatestTweets(userName, { includeReplies = false } = {}) {
  const json = await call('/twitter/user/last_tweets', {
    userName,
    includeReplies,
    cursor: '',
  });
  const tweets = Array.isArray(json?.data?.tweets)
    ? json.data.tweets
    : Array.isArray(json?.tweets)
      ? json.tweets
      : [];
  return tweets
    .map((t) => ({
      id: String(t.id || ''),
      text: fullText(t),
      author: t.author?.userName || userName,
      createdAt: t.createdAt || null,
      url: t.url || (t.id ? `https://x.com/${t.author?.userName || userName}/status/${t.id}` : null),
      isRetweet: Boolean(t.retweeted_tweet),
      isQuote: Boolean(t.quoted_tweet),
    }))
    .filter((t) => t.id && t.text);
}
