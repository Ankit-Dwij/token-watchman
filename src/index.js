import { bot } from './telegram.js';
import { startPoller } from './poller.js';
import { config } from './config.js';

bot.launch();
startPoller();

console.log(`twitter-ca-listener running (poll every ${config.pollIntervalMs / 1000}s)`);

const shutdown = (sig) => {
  console.log(`Shutting down (${sig})...`);
  bot.stop(sig);
  process.exit(0);
};
process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
