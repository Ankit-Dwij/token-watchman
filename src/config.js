import 'dotenv/config';

function required(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

export const config = {
  telegram: {
    botToken: required('TELEGRAM_BOT_TOKEN'),
  },
  twitterapi: {
    key: required('TWITTERAPI_IO_KEY'),
    baseUrl: 'https://api.twitterapi.io',
  },
  pollIntervalMs: (Number(process.env.POLL_INTERVAL_SECONDS) || 60) * 1000,
  dbPath: process.env.DB_PATH || './data/listener.db',
};
