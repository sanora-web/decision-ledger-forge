// Plain-text helpers shared by extraction, search and conflict checks.

// Jira Cloud REST v3 returns descriptions and comments as Atlassian Document Format (ADF).
// We only need readable text, one line per block.
export function adfToText(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(adfToText).join('');
  if (node.type === 'text') return node.text || '';
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'mention') return node.attrs?.text || '';
  if (node.type === 'inlineCard' || node.type === 'blockCard') return node.attrs?.url || '';
  const inner = adfToText(node.content || []);
  const blocks = new Set(['paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock', 'panel', 'tableRow', 'decisionItem', 'taskItem', 'rule']);
  return blocks.has(node.type) ? inner + '\n' : inner;
}

const STOPWORDS = new Set(`a an and are as at be been being but by can could did do does doing for from had has have
having he her here hers him his how i if in into is it its itself just me more most my of on once only or other our
ours out over own same she should so some such than that the their theirs them then there these they this those
through to too under until up very was we were what when where which while who whom why will with would you your
yours also via per let lets we'll we're it's that's let's should've going go gonna about after again all any
before below between both during each few further off same us
decide decided decision decisions agreed agree team`.split(/\s+/).filter(Boolean));

// Words that flip the stance of a sentence. Kept out of the topic tokens on purpose.
export const NEGATION_CUES = [
  'not', 'no', 'never', 'stop', 'stopped', 'avoid', 'drop', 'dropped', 'remove', 'removed', 'deprecate',
  'deprecated', 'ban', 'banned', 'reject', 'rejected', 'against', 'without', 'instead', 'retire', 'retired',
  "don't", 'dont', "won't", 'wont', "can't", 'cannot', 'nobody', 'abandon', 'abandoned', 'disable', 'disabled',
  'freeze', 'frozen', 'skip', 'skipped', 'replace', 'replaced', 'move away', 'moving away', 'no longer'
];

// Pure negators carry no topic, so they are dropped from topic tokens. Verbs like "freeze" or "remove"
// are also stance cues, but they are topic words too ("freeze deploys"), so they stay in the tokens.
const FUNCTION_NEGATORS = new Set(['not', 'no', 'never', 'without', 'dont', "don't", "won't", 'wont', "can't", 'cannot', 'nobody', 'against', 'instead']);

// Small domain lexicon: words a team uses interchangeably in tickets. Keys and values are stems
// (see stem()); everything on the left is folded into the canonical word on the right.
export const LEXICON = {
  freez: 'freeze', frozen: 'freeze', halt: 'freeze', moratorium: 'freeze', lockdown: 'freeze', blackout: 'freeze',
  release: 'deploy', rollout: 'deploy', 'roll-out': 'deploy', ship: 'deploy', push: 'deploy', launch: 'deploy', deployment: 'deploy',
  sprint: 'sprint', iteration: 'sprint', cycle: 'sprint',
  db: 'database', datastore: 'database', 'data-store': 'database',
  postgres: 'postgre', postgresql: 'postgre', pg: 'postgre',
  mongo: 'mongodb', mongodb: 'mongodb',
  toggle: 'flag', 'feature-flag': 'flag', switch: 'flag',
  endpoint: 'api', 'rest-api': 'api',
  incident: 'outage', downtime: 'outage', 'on-call': 'oncall', oncall: 'oncall',
  weekend: 'weekend', saturday: 'weekend', sunday: 'weekend',
  friday: 'friday', fri: 'friday',
  prod: 'production', live: 'production',
  qa: 'test', testing: 'test', tests: 'test'
};

export function canon(stemmed) {
  return LEXICON[stemmed] || stemmed;
}

export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"');
}

// Very small stemmer: enough to match "deploys"/"deploying"/"deployed".
export function stem(word) {
  let w = word;
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ied')) w = w.slice(0, -3) + 'y';
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.length > 4 && w.endsWith('es') && /(ch|sh|x|ss)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  return w;
}

export function rawWords(text) {
  return normalize(text).match(/[a-z0-9][a-z0-9'+#._-]*/g)?.map((w) => w.replace(/[._'-]+$/, '')) || [];
}

export function tokenize(text) {
  return rawWords(text)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w) && !FUNCTION_NEGATORS.has(w))
    .map((w) => canon(stem(w)));
}

export function splitSentences(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function truncate(text, max = 280) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}
