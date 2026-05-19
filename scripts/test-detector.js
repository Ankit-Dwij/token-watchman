import { extractAddresses, detectLaunchPhrases, analyzeTweet } from '../src/detector.js';

let failed = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    console.log(`ok   - ${name}`);
  } else {
    failed++;
    console.log(`FAIL - ${name}`);
    console.log('  expected:', expected);
    console.log('  got:     ', actual);
  }
}

// --- Address extraction ---
check(
  'EVM address',
  extractAddresses('check this gem 0xdAC17F958D2ee523a2206206994597C13D831ec7 LFG'),
  [{ chain: 'EVM', address: '0xdAC17F958D2ee523a2206206994597C13D831ec7' }],
);
check(
  'Solana address (BONK)',
  extractAddresses('aping DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 right now'),
  [{ chain: 'Solana', address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' }],
);
check('No address', extractAddresses('gm just vibing, no ca yet'), []);
check('Zero EVM filtered', extractAddresses('burn to 0x0000000000000000000000000000000000000000'), []);
check(
  'Both chains',
  extractAddresses('ETH: 0xdAC17F958D2ee523a2206206994597C13D831ec7 SOL: DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'),
  [
    { chain: 'EVM', address: '0xdAC17F958D2ee523a2206206994597C13D831ec7' },
    { chain: 'Solana', address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  ],
);
check(
  'Random base58-shaped string rejected',
  extractAddresses('username thisIsJustAUsername123456789012345678 hi'),
  [],
);

// --- Launch phrase detection ---
function labels(text) {
  return detectLaunchPhrases(text).map((m) => m.label);
}
check('Just launched', labels('we just launched our token, get in'), ['just launched']);
check('Live now', labels('it is live now on Solana'), ['live now']);
check('Fair launch', labels('Fair launch in 5 minutes'), ['fair launch']);
check('Stealth launch', labels('stealth launched, no presale'), ['stealth launch']);
check('CA incoming', labels('CA soon, get ready'), ['ca incoming']);
check('LP locked', labels('LP locked, dev renounced'), ['lp added/locked']);
check('Deployed on Solana', labels('deployed on Solana, dropping ca shortly'), ['dropping ca', 'deployed on chain']);
check('New token', labels('new memecoin dropping today'), ['new token']);
check('No launch phrase', labels('just had a great cup of coffee'), []);

// --- Combined analysis ---
const a1 = analyzeTweet('new token live now: 0xdAC17F958D2ee523a2206206994597C13D831ec7');
check('analyzeTweet hasSignal (both)', a1.hasSignal, true);
check('analyzeTweet addresses count (both)', a1.addresses.length, 1);
// "new token live now" legitimately fires three patterns: new token, token live, live now
check('analyzeTweet launches count (both)', a1.launches.length, 3);

const a2 = analyzeTweet('just launched, ca soon');
check('analyzeTweet hasSignal (launch only)', a2.hasSignal, true);
check('analyzeTweet addresses (launch only)', a2.addresses, []);

const a3 = analyzeTweet('gm');
check('analyzeTweet hasSignal (none)', a3.hasSignal, false);

if (failed > 0) {
  console.error(`\n${failed} test(s) failed`);
  process.exit(1);
}
console.log('\nall good');
