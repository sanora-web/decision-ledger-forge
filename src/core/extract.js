// Finds decision statements in free text (Jira comments, descriptions).
// We look for the ways people actually write decisions down in tickets, e.g.
//   "Decision: we'll keep Postgres for the reporting service"
//   "We agreed to ship the CSV export behind a feature flag"
//   "Going with option B because the vendor SDK is unmaintained"
import { splitSentences, truncate } from './text.js';

const PREFIX = /^\s*(?:[-*•>]\s*)?(?:\*\*|__)?\s*(decision|decided|agreed|resolution|outcome|ruling|adr)\s*(?:\*\*|__)?\s*[:\-–—]\s*(.+)$/i;
const PHRASES = [
  /\bwe(?:'ve| have)?\s+(?:all\s+)?(?:decided|agreed|chose|chosen|settled on)\b\s*(?:to|that|on)?\s*(.+)/i,
  /\b(?:the\s+)?team\s+(?:has\s+)?(?:decided|agreed|chose)\b\s*(?:to|that|on)?\s*(.+)/i,
  /\b(?:final\s+)?decision\s+(?:is|was)\s+(?:to\s+|that\s+)?(.+)/i,
  /\bgoing\s+(?:forward\s+)?with\s+(.+)/i,
  /\blet'?s\s+go\s+with\s+(.+)/i,
  /\bwe\s+will\s+no\s+longer\s+(.+)/i
];
const BECAUSE = /\s+(?:because|since|as|due to|given that)\s+(.+)$/i;

function clean(s) {
  return s.replace(/^[\s"'“”]+|[\s"'“”.]+$/g, '').trim();
}

export function splitRationale(statement) {
  const m = statement.match(BECAUSE);
  if (!m || m.index < 5) return { summary: clean(statement), rationale: '' };
  return { summary: clean(statement.slice(0, m.index)), rationale: clean(m[1]) };
}

/**
 * @param {string} text
 * @param {object} source  { issueKey, commentId, author, created, url }
 * @returns {Array<{summary, rationale, quote, confidence, source}>}
 */
export function extractDecisionCandidates(text, source = {}) {
  const out = [];
  const seen = new Set();
  const lines = String(text || '').split(/\n+/);
  for (const line of lines) {
    const p = line.match(PREFIX);
    if (p && clean(p[2]).length >= 8) {
      push(p[2], line, 0.9);
      continue;
    }
    for (const sentence of splitSentences(line)) {
      if (/\?\s*$/.test(sentence)) continue; // questions are not decisions
      if (/\b(should we|do we|can we|did we|have we|are we)\b/i.test(sentence)) continue;
      for (const re of PHRASES) {
        const m = sentence.match(re);
        if (m && clean(m[1]).length >= 8) {
          push(re === PHRASES[5] ? 'no longer ' + m[1] : m[1], sentence, 0.7);
          break;
        }
      }
    }
  }
  return out;

  function push(statement, quote, confidence) {
    const { summary, rationale } = splitRationale(clean(statement));
    const key = summary.toLowerCase();
    if (!summary || seen.has(key)) return;
    seen.add(key);
    out.push({
      summary: capitalize(truncate(summary, 200)),
      rationale: truncate(rationale, 400),
      quote: truncate(quote, 300),
      confidence,
      source
    });
  }
}

function capitalize(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
