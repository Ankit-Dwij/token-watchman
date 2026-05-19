import bs58 from 'bs58';

const EVM_RE = /0x[a-fA-F0-9]{40}/g;
const SOL_CANDIDATE_RE = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;

const EVM_BLACKLIST = new Set([
  '0x0000000000000000000000000000000000000000',
  '0x000000000000000000000000000000000000dead',
]);

// Phrases that imply a launch/announcement even when no CA is in the tweet yet.
// Order doesn't matter; each pattern reports its own label on a hit.
const LAUNCH_PATTERNS = [
  { label: 'just launched', re: /\bjust\s+launched\b/i },
  { label: 'token launched', re: /\b(?:token|coin)\s+(?:is\s+)?(?:launched|live)\b/i },
  { label: 'new token', re: /\bnew\s+(?:token|coin|memecoin|meme\s+coin)\b/i },
  { label: 'live now', re: /\b(?:live\s+now|now\s+live)\b/i },
  { label: 'we are live', re: /\bwe(?:'re|\s+are)\s+live\b/i },
  { label: 'it is live', re: /\bit'?s\s+live\b/i },
  { label: 'going live', re: /\b(?:going|gone)\s+live\b/i },
  { label: 'fair launch', re: /\bfair\s+launch(?:ed|ing)?\b/i },
  { label: 'stealth launch', re: /\bstealth\s+launch(?:ed|ing)?\b/i },
  { label: 'launching now/today/soon', re: /\blaunch(?:ing|ed)\s+(?:now|today|soon|in|at|on)\b/i },
  { label: 'minting live', re: /\b(?:mint(?:ing)?\s+(?:is\s+)?(?:now|live)|mint\s+live)\b/i },
  { label: 'presale live', re: /\bpresale\s+(?:is\s+)?live\b/i },
  { label: 'ca incoming', re: /\bca\s+(?:soon|incoming|inc|below|above|in\s+bio|dropping)\b/i },
  { label: 'dropping ca', re: /\bdropping\s+(?:the\s+)?ca\b/i },
  { label: 'lp added/locked', re: /\b(?:lp|liquidity)\s+(?:is\s+)?(?:added|locked|in)\b/i },
  { label: 'deployed on chain', re: /\bdeployed\s+(?:on|to)\s+(?:eth|ethereum|sol|solana|bsc|base|arb(?:itrum)?|polygon|matic|blast)\b/i },
];

function isValidSolanaAddress(s) {
  try {
    return bs58.decode(s).length === 32;
  } catch {
    return false;
  }
}

export function extractAddresses(text) {
  if (!text) return [];
  const seen = new Set();
  const hits = [];

  for (const m of text.matchAll(EVM_RE)) {
    const addr = m[0];
    const key = `evm:${addr.toLowerCase()}`;
    if (seen.has(key) || EVM_BLACKLIST.has(addr.toLowerCase())) continue;
    seen.add(key);
    hits.push({ chain: 'EVM', address: addr });
  }

  const cleaned = text.replace(EVM_RE, ' ');
  for (const m of cleaned.matchAll(SOL_CANDIDATE_RE)) {
    const addr = m[0];
    const key = `sol:${addr}`;
    if (seen.has(key) || !isValidSolanaAddress(addr)) continue;
    seen.add(key);
    hits.push({ chain: 'Solana', address: addr });
  }

  return hits;
}

export function detectLaunchPhrases(text) {
  if (!text) return [];
  const found = [];
  const seen = new Set();
  for (const { label, re } of LAUNCH_PATTERNS) {
    const m = text.match(re);
    if (m && !seen.has(label)) {
      seen.add(label);
      found.push({ label, match: m[0] });
    }
  }
  return found;
}

export function analyzeTweet(text) {
  const addresses = extractAddresses(text);
  const launches = detectLaunchPhrases(text);
  return { addresses, launches, hasSignal: addresses.length > 0 || launches.length > 0 };
}
