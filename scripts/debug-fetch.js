// Usage: node scripts/debug-fetch.js <handle>
// Calls twitterapi.io directly and prints the raw + parsed responses, plus
// what the detector would do with each tweet. Helps debug "I tweeted but
// got no alert" situations.

import 'dotenv/config';
import { analyzeTweet } from '../src/detector.js';

const handle = process.argv[2];
if (!handle) {
  console.error('Usage: node scripts/debug-fetch.js <handle>');
  process.exit(1);
}

const key = process.env.TWITTERAPI_IO_KEY;
if (!key) {
  console.error('TWITTERAPI_IO_KEY missing in .env');
  process.exit(1);
}

const url = new URL('https://api.twitterapi.io/twitter/user/last_tweets');
url.searchParams.set('userName', handle);
url.searchParams.set('includeReplies', 'false');
url.searchParams.set('cursor', '');

console.log('GET', url.toString());
const res = await fetch(url, { headers: { 'X-API-Key': key } });
console.log('HTTP', res.status, res.statusText);

const body = await res.text();
let json;
try {
  json = JSON.parse(body);
} catch {
  console.log('Non-JSON body:', body.slice(0, 500));
  process.exit(1);
}

const tweets = Array.isArray(json?.data?.tweets)
  ? json.data.tweets
  : Array.isArray(json?.tweets)
    ? json.tweets
    : [];

console.log('\n--- Top-level shape ---');
console.log({
  status: json.status,
  msg: json.msg ?? json.message,
  has_next_page: json.has_next_page ?? json.data?.has_next_page,
  next_cursor: json.next_cursor ?? json.data?.next_cursor,
  tweet_count: tweets.length,
});

if (tweets.length === 0) {
  console.log('\nNo tweets returned. Full response:');
  console.log(JSON.stringify(json, null, 2).slice(0, 2000));
  process.exit(0);
}

console.log('\n--- Tweets (newest first) ---');
for (const t of tweets) {
  const id = String(t.id || '');
  const text = [t.text, t.retweeted_tweet?.text, t.quoted_tweet?.text].filter(Boolean).join(' || ');
  const analysis = analyzeTweet(text);
  console.log('\nid:        ', id);
  console.log('createdAt: ', t.createdAt);
  console.log('isReply:   ', t.isReply);
  console.log('rt/quote:  ', Boolean(t.retweeted_tweet), '/', Boolean(t.quoted_tweet));
  console.log('text:      ', (text || '').slice(0, 200));
  console.log('hasSignal: ', analysis.hasSignal);
  console.log('addresses: ', analysis.addresses);
  console.log('launches:  ', analysis.launches.map((l) => l.label));
}
