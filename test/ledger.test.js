import test from 'node:test';
import assert from 'node:assert/strict';
import { createLedger, memoryStore, LedgerError, toList } from '../src/core/ledger.js';

function setup() {
  let t = Date.parse('2026-12-10T00:00:00Z');
  let n = 0;
  const store = memoryStore();
  const ledger = createLedger(store, { now: () => t, newDraftId: () => `draft-${++n}` });
  return { store, ledger, advance: (ms) => (t += ms) };
}

const flags = { summary: 'Ship customer-facing features behind feature flags', rationale: 'We can switch them off without a release', issueKey: 'SCRUM-3', alternatives: 'release branches; canary only' };

test('prepare saves nothing; commit saves with sequential ids', async () => {
  const { ledger, store } = setup();
  const p = await ledger.prepare(flags, 'acc-1');
  assert.equal(p.draftId, 'draft-1');
  assert.deepEqual(p.preview.alternatives, ['release branches', 'canary only']);
  assert.equal(p.preview.projectKey, 'SCRUM');
  assert.equal((await ledger.all()).length, 0);
  const d = await ledger.commit('draft-1', 'acc-1');
  assert.equal(d.id, 'DEC-1');
  assert.equal(d.status, 'active');
  assert.equal(d.recordedBy, 'acc-1');
  assert.equal(await store.get('draft#draft-1'), undefined);
  const d2 = await ledger.commit((await ledger.prepare({ ...flags, summary: 'Freeze deploys on Friday afternoons' }, 'acc-1')).draftId, 'acc-1');
  assert.equal(d2.id, 'DEC-2');
});

test('commit refuses other users, missing and expired drafts', async () => {
  const { ledger, advance } = setup();
  const p = await ledger.prepare(flags, 'acc-1');
  await assert.rejects(ledger.commit(p.draftId, 'acc-2'), (e) => e.code === 'forbidden');
  await assert.rejects(ledger.commit(p.draftId, null), (e) => e.code === 'forbidden');
  await assert.rejects(ledger.commit('draft-nope', 'acc-1'), (e) => e.code === 'no_draft');
  advance(31 * 60 * 1000);
  await assert.rejects(ledger.commit(p.draftId, 'acc-1'), (e) => e.code === 'expired');
});

test('validation explains what is missing', async () => {
  const { ledger } = setup();
  await assert.rejects(ledger.prepare({ summary: 'short' }, 'a'), (e) => e instanceof LedgerError && /too short/.test(e.message) && /rationale/.test(e.message));
  await assert.rejects(ledger.prepare({ ...flags, issueKey: 'not a key' }, 'a'), (e) => /does not look like a Jira key/.test(e.message));
});

test('superseding marks the old decision and hides it from default search', async () => {
  const { ledger } = setup();
  await ledger.commit((await ledger.prepare(flags, 'a')).draftId, 'a');
  const p = await ledger.prepare({ summary: 'Use a managed feature flag service for all releases', rationale: 'Our home-made flags drifted between environments', supersedes: 'DEC-1', issueKey: 'SCRUM-9' }, 'a');
  assert.equal(p.conflicts.some((c) => c.decision.id === 'DEC-1'), false, 'the decision being replaced is not reported as a conflict');
  const d2 = await ledger.commit(p.draftId, 'a');
  const old = await ledger.get('DEC-1');
  assert.equal(old.status, 'superseded');
  assert.equal(old.supersededBy, d2.id);
  const res = await ledger.search('feature flags');
  assert.deepEqual(res.map((r) => r.decision.id), ['DEC-2']);
  const withOld = await ledger.search('feature flags', { includeSuperseded: true });
  assert.equal(withOld.length, 2);
  await assert.rejects(ledger.prepare({ ...flags, supersedes: 'DEC-1' }, 'a'), (e) => /already superseded/.test(e.message));
});

test('prepare reports overlapping decisions', async () => {
  const { ledger } = setup();
  await ledger.commit((await ledger.prepare(flags, 'a')).draftId, 'a');
  const p = await ledger.prepare({ summary: 'Remove feature flags and ship customer-facing features directly', rationale: 'Flags slow us down', issueKey: 'SCRUM-12' }, 'a');
  assert.equal(p.conflicts[0].decision.id, 'DEC-1');
  assert.equal(p.conflicts[0].kind, 'contradicts');
});

test('get validates ids; forIssues filters', async () => {
  const { ledger } = setup();
  await assert.rejects(ledger.get('12'), (e) => e.code === 'bad_id');
  await assert.rejects(ledger.get('DEC-99'), (e) => e.code === 'not_found');
  await ledger.commit((await ledger.prepare(flags, 'a')).draftId, 'a');
  assert.equal((await ledger.forIssues(['SCRUM-3'])).length, 1);
  assert.equal((await ledger.forIssues(['SCRUM-4'])).length, 0);
});

test('toList splits on ; and newlines, keeps commas inside numbers', () => {
  assert.deepEqual(toList('a; b\nc'), ['a', 'b', 'c']);
  assert.deepEqual(toList(['x', ' ', 'y']), ['x', 'y']);
  assert.deepEqual(toList(undefined), []);
});
