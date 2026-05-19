# twitter-ca-listener

Polls Twitter accounts every minute via [twitterapi.io](https://twitterapi.io) and pings a Telegram bot whenever a tracked account posts a tweet containing an EVM/Solana token contract address **or** language that implies a launch.

Multi-tenant: any user or group can add the bot and subscribe to its own list of accounts. Alerts are fanned out to every chat subscribed to the handle.

## Setup

```bash
cp .env.example .env
# fill TELEGRAM_BOT_TOKEN and TWITTERAPI_IO_KEY
npm install
npm start
```

Node 20+. `better-sqlite3` builds a native binding on install; on Linux you'll need build tools (`gcc`, `make`, `python3`).

## Using the bot

DM the bot, or add it to a group (groups: address commands as `/add@your_bot_name elonmusk`, or disable privacy mode via @BotFather → `/setprivacy` → Disable so plain `/add` works).

- `/add <handle> [handle ...]` — subscribe this chat to those accounts
- `/remove <handle> [handle ...]` — unsubscribe
- `/list` — show subscriptions for this chat
- `/id` — show this chat's id (handy for debugging)
- `/start` — help

The first poll for a newly added handle baselines silently (no spam from historical tweets); subsequent polls alert on anything newer.

When the same handle is subscribed by multiple chats, we only poll it once and fan out the alert.

## What triggers an alert

A tweet fires an alert if **either** holds:

1. **Contract address detected**
   - EVM: `0x` + 40 hex chars (zero / dead addresses filtered)
   - Solana: base58 32–44 chars, validated by decoding to exactly 32 bytes
2. **Launch phrase detected** — e.g. *just launched*, *live now*, *fair launch*, *stealth launch*, *new token*, *CA soon/in bio*, *LP locked*, *deployed on \<chain\>*. Full list in `src/detector.js`.

Retweets and quote-tweets are scanned too: the detector reads the main tweet text plus any `retweeted_tweet` / `quoted_tweet` body, so a retweeted launch still fires.

If the bot is blocked or kicked from a chat, the subscriptions for that chat are dropped automatically the next time we try to deliver.

## twitterapi.io endpoint

`src/twitter.js` calls `GET https://api.twitterapi.io/twitter/user/last_tweets?userName=…&includeReplies=false&cursor=` with header `X-API-Key`. Response shape `{ tweets, has_next_page, next_cursor, status }`, newest-first, 20 per page. We only read page 1 each tick.
