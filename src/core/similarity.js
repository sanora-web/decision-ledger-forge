// TF-IDF + cosine similarity over a small corpus (the ledger is hundreds of rows, not millions).
import { tokenize } from './text.js';

export function decisionText(d) {
  return [d.summary, d.summary, d.rationale, (d.alternatives || []).join(' '), (d.tags || []).join(' ')].join(' ');
}

function termFreq(tokens) {
  const tf = new Map();
  for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
  return tf;
}

export function buildIndex(docs, toText = decisionText) {
  const entries = docs.map((doc) => ({ doc, tf: termFreq(tokenize(toText(doc))) }));
  const df = new Map();
  for (const e of entries) for (const t of e.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const n = entries.length;
  const idf = (t) => Math.log(1 + (n + 1) / ((df.get(t) || 0) + 0.5));
  for (const e of entries) {
    e.vec = new Map();
    let norm = 0;
    for (const [t, f] of e.tf) {
      const w = (1 + Math.log(f)) * idf(t);
      e.vec.set(t, w);
      norm += w * w;
    }
    e.norm = Math.sqrt(norm) || 1;
  }
  return { entries, idf };
}

export function vectorize(text, idf) {
  const vec = new Map();
  let norm = 0;
  for (const [t, f] of termFreq(tokenize(text))) {
    const w = (1 + Math.log(f)) * idf(t);
    vec.set(t, w);
    norm += w * w;
  }
  return { vec, norm: Math.sqrt(norm) || 1 };
}

export function cosine(a, b) {
  let dot = 0;
  const [small, big] = a.vec.size < b.vec.size ? [a, b] : [b, a];
  for (const [t, w] of small.vec) {
    const o = big.vec.get(t);
    if (o) dot += w * o;
  }
  return dot / (a.norm * b.norm);
}

export function sharedTerms(a, b, limit = 6) {
  const out = [];
  for (const [t, w] of a.vec) if (b.vec.has(t)) out.push([t, w * b.vec.get(t)]);
  return out.sort((x, y) => y[1] - x[1]).slice(0, limit).map(([t]) => t);
}

/** Rank docs against a free-text query. */
export function rank(query, docs, { limit = 10, minScore = 0.05, toText = decisionText } = {}) {
  if (!docs.length || !String(query || '').trim()) return [];
  const index = buildIndex(docs, toText);
  const q = vectorize(query, index.idf);
  if (!q.vec.size) return [];
  return index.entries
    .map((e) => ({ doc: e.doc, score: cosine(q, e), terms: sharedTerms(q, e) }))
    .filter((r) => r.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
