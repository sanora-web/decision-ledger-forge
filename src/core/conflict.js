// Checks a piece of new work (issue summary + description, or free text) against active decisions.
// Output is meant to be explainable: every hit says why it was raised, which terms overlap, and which
// sentences of the new work triggered it, so a person (or the agent) can judge it.
//
// Two signals mark a possible contradiction:
//  1. the new work takes the opposite stance to the decision ("remove feature flags" vs "ship behind
//     feature flags", or "deploy on Friday" vs "freeze deploys on Fridays")
//  2. the new work proposes an option the decision already considered and rejected ("move to MongoDB")
import { NEGATION_CUES, normalize, splitSentences, tokenize } from './text.js';
import { buildIndex, vectorize, cosine, sharedTerms } from './similarity.js';

const NEG_PATTERNS = NEGATION_CUES.map((c) => new RegExp(`(^|[^a-z'])${c.replace(/'/g, "'?")}($|[^a-z'])`));
const REJECT_CLAUSE = /\b(?:instead of|rather than|in place of|replac(?:e|ing)|migrat(?:e|ing) (?:away )?from|mov(?:e|ing) (?:away )?(?:from|off)|off of|off|get rid of|rip out|turn off)\s+([^,.;]+?)(?:\s+(?:with|to|for)\s+[^,.;]+)?(?=$|[,.;])/;

export function isNegated(sentence) {
  const s = normalize(sentence);
  return NEG_PATTERNS.some((re) => re.test(s));
}

// Splits a sentence into the part it argues against (after "instead of", "replace X", "move off X")
// and the rest. Without such a clause, the whole sentence is "rest".
export function splitRejected(sentence) {
  const s = normalize(sentence);
  const m = s.match(REJECT_CLAUSE);
  if (!m) return { rejected: [], rest: tokenize(s), hasClause: false };
  return { rejected: tokenize(m[1]), rest: tokenize(s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)), hasClause: true };
}

// Negation rarely reaches past "and"/"but"/a comma: "remove the flags and deploy on Friday" says two things.
export function clauses(text) {
  return splitSentences(text).flatMap((s) => s.split(/\s*[,;:]\s+|\s+(?:and|but|then|while|whereas)\s+/i)).filter(Boolean);
}

// -1 if any clause argues against these terms, +1 if some argue for them and none against, 0 no signal.
// One clear "remove X" outweighs later sentences that merely mention X, which is how tickets read.
export function stanceToward(text, terms) {
  const want = new Set(terms);
  let pos = 0;
  let neg = 0;
  for (const sentence of clauses(text)) {
    const { rejected, rest, hasClause } = splitRejected(sentence);
    if (hasClause) {
      if (rejected.some((t) => want.has(t))) neg++;
      else if (rest.some((t) => want.has(t))) pos++;
    } else if (rest.some((t) => want.has(t))) {
      if (isNegated(sentence)) neg++;
      else pos++;
    }
  }
  return neg ? -1 : pos ? 1 : 0;
}

// A decision can itself be negative ("Freeze deploys on Fridays"), so compare the two stances
// instead of only looking for negation in the new work.
function opposite(mine, theirs) {
  return mine !== 0 && theirs !== 0 && mine !== theirs;
}

function sentencesWith(text, terms) {
  const want = new Set(terms);
  return splitSentences(text)
    .filter((s) => tokenize(s).some((t) => want.has(t)))
    .slice(0, 2)
    .map((s) => (s.length > 220 ? s.slice(0, 219) + '…' : s));
}

/**
 * @returns {Array<{decision, kind, reason, score, terms, evidence}>}
 *   kind: 'contradicts' | 'restates' | 'related'
 */
export function findConflicts(text, decisions, { threshold = 0.12, limit = 5 } = {}) {
  const active = decisions.filter((d) => d.status !== 'superseded');
  if (!active.length || !String(text || '').trim()) return [];
  const index = buildIndex(active);
  const q = vectorize(text, index.idf);
  const hits = [];
  for (const e of index.entries) {
    const d = e.doc;
    const score = cosine(q, e);
    const summaryTerms = new Set(tokenize(d.summary));
    const shared = sharedTerms(q, e, 8);
    const sharedSummary = shared.filter((t) => summaryTerms.has(t));

    // Signal 2: a rejected alternative shows up in the new work and isn't itself argued against.
    let altHit = null;
    for (const alt of d.alternatives || []) {
      const distinctive = tokenize(alt).filter((t) => !summaryTerms.has(t));
      if (!distinctive.length) continue;
      const altVec = new Set(distinctive);
      const mentioned = tokenize(text).some((t) => altVec.has(t));
      if (mentioned && stanceToward(text, distinctive) > 0) {
        altHit = alt;
        break;
      }
    }
    if (score < threshold && !altHit) continue;
    if (!shared.length && !altHit) continue;

    let kind = 'related';
    let reason = 'Talks about the same things.';
    let evidenceTerms = shared;
    if (altHit) {
      kind = 'contradicts';
      reason = `Proposes "${altHit}", which ${d.id} considered and did not pick.`;
      evidenceTerms = tokenize(altHit).filter((t) => !summaryTerms.has(t));
    } else if (sharedSummary.length && opposite(stanceToward(text, sharedSummary), stanceToward(d.summary, sharedSummary))) {
      kind = 'contradicts';
      reason = `Argues against what ${d.id} decided.`;
      evidenceTerms = sharedSummary;
    } else if (score >= 0.3 && sharedSummary.length) {
      kind = 'restates';
      reason = `Looks like it repeats ${d.id}, which is already decided.`;
    }
    hits.push({ decision: d, kind, reason, score: Math.round(score * 100) / 100, terms: shared, evidence: sentencesWith(text, evidenceTerms) });
  }
  const order = { contradicts: 0, restates: 1, related: 2 };
  return hits.sort((a, b) => order[a.kind] - order[b.kind] || b.score - a.score).slice(0, limit);
}
