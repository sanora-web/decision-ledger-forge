// The ledger itself. Storage is injected so the same code runs on Forge KVS and in unit tests.
// store: { get(key), set(key, value), delete(key), list(prefix) -> [{key, value}] }
import { findConflicts } from './conflict.js';
import { rank } from './similarity.js';
import { truncate } from './text.js';

export const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,9}-\d{1,7}$/;
export const DECISION_ID = /^DEC-\d+$/;
const DRAFT_TTL_MS = 30 * 60 * 1000;

export class LedgerError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function createLedger(store, { now = () => Date.now(), newDraftId = defaultDraftId } = {}) {
  async function all() {
    const rows = await store.list('decision#');
    return rows.map((r) => r.value).sort((a, b) => idNum(b.id) - idNum(a.id));
  }

  async function get(id) {
    if (!DECISION_ID.test(String(id || ''))) throw new LedgerError('bad_id', `"${id}" is not a decision id (expected DEC-<number>).`);
    const d = await store.get(`decision#${id}`);
    if (!d) throw new LedgerError('not_found', `Decision ${id} does not exist.`);
    return d;
  }

  async function nextId() {
    const n = ((await store.get('meta#counter')) || 0) + 1;
    await store.set('meta#counter', n);
    return `DEC-${n}`;
  }

  function validate(input) {
    const summary = truncate(input.summary, 200);
    const rationale = truncate(input.rationale, 1000);
    const problems = [];
    if (summary.length < 8) problems.push('summary is missing or too short (write the decision as one sentence)');
    if (!rationale) problems.push('rationale is missing (why was this decided?)');
    if (input.issueKey && !ISSUE_KEY.test(input.issueKey)) problems.push(`issueKey "${input.issueKey}" does not look like a Jira key`);
    if (input.supersedes && !DECISION_ID.test(input.supersedes)) problems.push(`supersedes "${input.supersedes}" is not a decision id`);
    if (problems.length) throw new LedgerError('invalid', 'Cannot record this decision: ' + problems.join('; ') + '.');
    return {
      summary,
      rationale,
      alternatives: toList(input.alternatives).map((a) => truncate(a, 160)).slice(0, 8),
      tags: toList(input.tags).map((t) => t.toLowerCase().replace(/[^a-z0-9-]/g, '')).filter(Boolean).slice(0, 8),
      issueKey: input.issueKey || null,
      projectKey: input.issueKey ? input.issueKey.split('-')[0] : input.projectKey || null,
      sourceUrl: input.sourceUrl || null,
      sourceType: input.sourceType || 'manual',
      supersedes: input.supersedes || null
    };
  }

  return {
    all,
    get,

    async search(query, { projectKey, includeSuperseded = false, limit = 10 } = {}) {
      let rows = await all();
      if (!includeSuperseded) rows = rows.filter((d) => d.status !== 'superseded');
      if (projectKey) rows = rows.filter((d) => d.projectKey === projectKey);
      if (!String(query || '').trim()) return rows.slice(0, limit).map((d) => ({ decision: d, score: null, terms: [] }));
      return rank(query, rows, { limit }).map((r) => ({ decision: r.doc, score: Math.round(r.score * 100) / 100, terms: r.terms }));
    },

    async forIssues(issueKeys) {
      const keys = new Set(issueKeys);
      return (await all()).filter((d) => keys.has(d.issueKey));
    },

    async checkConflicts(text, opts) {
      return findConflicts(text, await all(), opts);
    },

    // Step 1 of 2: validate, look for conflicts, and park a draft. Nothing is written to the ledger yet.
    async prepare(input, accountId) {
      const clean = validate(input);
      if (clean.supersedes) {
        const old = await get(clean.supersedes);
        if (old.status === 'superseded') throw new LedgerError('invalid', `${old.id} is already superseded by ${old.supersededBy}.`);
      }
      const conflicts = (await this.checkConflicts(`${clean.summary}. ${clean.rationale}`))
        .filter((c) => c.decision.id !== clean.supersedes);
      const draftId = newDraftId();
      const draft = { draftId, input: clean, accountId: accountId || null, expiresAt: now() + DRAFT_TTL_MS };
      await store.set(`draft#${draftId}`, draft);
      return { draftId, preview: clean, conflicts, expiresAt: new Date(draft.expiresAt).toISOString() };
    },

    // Step 2 of 2: only the person who prepared the draft can commit it, and only before it expires.
    async commit(draftId, accountId) {
      const draft = await store.get(`draft#${draftId}`);
      if (!draft) throw new LedgerError('no_draft', `There is no pending draft "${draftId}". Prepare the decision again and show it to the user first.`);
      if (draft.expiresAt < now()) {
        await store.delete(`draft#${draftId}`);
        throw new LedgerError('expired', 'That draft expired. Prepare it again.');
      }
      if (draft.accountId && draft.accountId !== accountId) throw new LedgerError('forbidden', 'Only the person who prepared this draft can confirm it.');
      const id = await nextId();
      const decision = {
        id,
        ...draft.input,
        status: 'active',
        supersededBy: null,
        recordedBy: accountId || draft.accountId || null,
        recordedAt: new Date(now()).toISOString()
      };
      await store.set(`decision#${id}`, decision);
      if (decision.supersedes) {
        const old = await get(decision.supersedes);
        await store.set(`decision#${old.id}`, { ...old, status: 'superseded', supersededBy: id, supersededAt: decision.recordedAt });
      }
      await store.delete(`draft#${draftId}`);
      return decision;
    }
  };
}

export function toList(v) {
  if (Array.isArray(v)) return v.map(String).map((s) => s.trim()).filter(Boolean);
  if (typeof v === 'string') return v.split(/[;\n]|,(?=\s*[A-Za-z])/).map((s) => s.trim()).filter(Boolean);
  return [];
}

function idNum(id) {
  return Number(String(id).slice(4)) || 0;
}

function defaultDraftId() {
  return 'draft-' + Math.random().toString(36).slice(2, 10);
}

// In-memory store, used by tests and local scripts.
export function memoryStore() {
  const m = new Map();
  return {
    async get(k) { return m.has(k) ? structuredClone(m.get(k)) : undefined; },
    async set(k, v) { m.set(k, structuredClone(v)); },
    async delete(k) { m.delete(k); },
    async list(prefix) { return [...m].filter(([k]) => k.startsWith(prefix)).map(([key, value]) => ({ key, value: structuredClone(value) })); },
    _map: m
  };
}
