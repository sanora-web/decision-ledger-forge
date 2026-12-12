import test from 'node:test';
import assert from 'node:assert/strict';
import { createLedger, memoryStore } from '../src/core/ledger.js';
import { createService, safely, toBool } from '../src/service.js';
import { toIssue } from '../src/jira.js';

const para = (t) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });

const RAW = {
  'SCRUM-5': {
    key: 'SCRUM-5',
    fields: {
      summary: 'Pick a database for the reporting service',
      description: para('We need somewhere to keep monthly report snapshots.'),
      status: { name: 'Done' },
      project: { key: 'SCRUM' },
      issuelinks: [{ type: { name: 'Relates' }, outwardIssue: { key: 'SCRUM-12', fields: { summary: 'Migrate reporting to MongoDB' } } }],
      comment: { comments: [
        { id: '100', author: { displayName: 'Dana Lee' }, created: '2026-11-02T10:00:00.000+0000', body: para('Decision: keep Postgres for the reporting service because the data fits on one node') },
        { id: '101', author: { displayName: 'Sam Ortiz' }, created: '2026-11-02T11:00:00.000+0000', body: para('Should we revisit this next year?') }
      ] }
    }
  },
  'SCRUM-12': {
    key: 'SCRUM-12',
    fields: {
      summary: 'Migrate reporting service to MongoDB',
      description: para('Move the reporting data off Postgres. Use MongoDB instead of Postgres so the schema can change freely.'),
      status: { name: 'To Do' },
      project: { key: 'SCRUM' },
      issuelinks: [],
      comment: { comments: [] }
    }
  }
};

function setup() {
  const comments = [];
  const jira = {
    async getIssue(k) { return RAW[k] ? toIssue(RAW[k]) : null; },
    async addComment(k, text) { comments.push({ k, text }); return true; }
  };
  let n = 0;
  const ledger = createLedger(memoryStore(), { newDraftId: () => `draft-${++n}` });
  return { service: createService({ ledger, jira }), comments };
}

test('end to end: find candidate in comments, record it, then catch a conflicting ticket', async () => {
  const { service, comments } = setup();

  const ctx = await service.context({ issueKey: 'SCRUM-5' });
  assert.equal(ctx.issue.linkedIssues[0].key, 'SCRUM-12');
  assert.equal(ctx.unrecordedCandidates.length, 1);
  const cand = ctx.unrecordedCandidates[0];
  assert.equal(cand.summary, 'Keep Postgres for the reporting service');
  assert.equal(cand.source.author, 'Dana Lee');

  const draft = await service.record({ summary: cand.summary, rationale: cand.rationale, issueKey: 'SCRUM-5' }, 'acc-1');
  assert.equal(draft.status, 'needs_confirmation');
  assert.match(draft.instructions, /Nothing has been saved/);

  const saved = await service.record({ confirm: 'true', draftId: draft.draftId }, 'acc-1');
  assert.equal(saved.status, 'recorded');
  assert.equal(saved.decision.id, 'DEC-1');
  assert.equal(saved.commentPosted, true);
  assert.match(comments[0].text, /DEC-1/);

  const after = await service.context({ issueKey: 'SCRUM-5' });
  assert.equal(after.recordedOnThisIssue.length, 1);
  assert.equal(after.unrecordedCandidates.length, 0, 'recorded candidates are not suggested again');

  const check = await service.conflicts({ issueKey: 'SCRUM-12' });
  assert.equal(check.verdict, 'possible_conflict');
  assert.equal(check.findings[0].decision.id, 'DEC-1');

  const linked = await service.context({ issueKey: 'SCRUM-12' });
  assert.equal(linked.relatedDecisions[0].id, 'DEC-1');

  const found = await service.search({ query: 'postgres' });
  assert.equal(found.count, 1);
});

test('confirm without a draft is refused (no one-step writes)', async () => {
  const { service } = setup();
  const res = await safely(() => service.record({ confirm: true, summary: 'Keep Postgres for reporting', rationale: 'x' }, 'acc-1'));
  assert.equal(res.error, 'no_draft');
});

test('bad and unknown issue keys come back as readable errors', async () => {
  const { service } = setup();
  assert.equal((await safely(() => service.context({ issueKey: 'hello' }))).error, 'bad_issue');
  assert.equal((await safely(() => service.context({ issueKey: 'NOPE-1' }))).error, 'not_found');
  const res = await safely(() => { throw new Error('boom'); });
  assert.equal(res.error, 'internal');
});

test('conflicts can check free text', async () => {
  const { service } = setup();
  const res = await service.conflicts({ text: 'anything' });
  assert.equal(res.checked, 'the provided text');
  assert.equal(res.verdict, 'no_known_conflicts');
});

test('toBool', () => {
  assert.equal(toBool('true'), true);
  assert.equal(toBool(false), false);
  assert.equal(toBool(undefined), false);
});

test('seedSamples fills an empty ledger once', async () => {
  const { seedSamples } = await import('../src/service.js');
  const ledger = createLedger(memoryStore());
  const first = await seedSamples(ledger, 'SCRUM', 'acc-1');
  assert.equal(first.seeded, 4);
  const again = await seedSamples(ledger, 'SCRUM', 'acc-1');
  assert.equal(again.seeded, 0);
  const svc = createService({ ledger, jira: { getIssue: async () => null } });
  const res = await svc.conflicts({ text: 'Remove the feature flags from checkout and deploy every Friday evening' });
  assert.equal(res.verdict, 'possible_conflict');
  assert.deepEqual(res.findings.filter((f) => f.kind === 'contradicts').map((f) => f.decision.id).sort(), ['DEC-1', 'DEC-3']);
});

// ---- source links: never invent an issue key or URL ----
import { brief, SAMPLE_DECISIONS, seedSamples } from '../src/service.js';

test('brief: no source issue means no link, and samples say so', () => {
  const sample = brief({ id: 'DEC-2', summary: 's', issueKey: null, sourceType: 'sample' }, 'https://x.atlassian.net');
  assert.equal(sample.source.issueKey, null);
  assert.equal(sample.source.url, undefined);
  assert.match(sample.source.note, /sample/i);
  const manual = brief({ id: 'DEC-5', summary: 's', issueKey: null, sourceType: 'manual' }, 'https://x.atlassian.net');
  assert.equal(manual.source.url, undefined);
  assert.match(manual.source.note, /no source issue/);
});

test('brief: link only for a real issue key and a known base URL', () => {
  const d = { id: 'DEC-1', summary: 's', issueKey: 'SCRUM-7', sourceType: 'agent' };
  assert.equal(brief(d, 'https://x.atlassian.net/').source.url, 'https://x.atlassian.net/browse/SCRUM-7');
  assert.equal(brief(d).source.url, undefined, 'without a base URL there is no link');
  assert.equal(brief(d).source.issueKey, 'SCRUM-7');
});

test('search results carry source.url from the site base URL, only for decisions with an issue', async () => {
  const jira = {
    async getIssue(k) { return RAW[k] ? toIssue(RAW[k]) : null; },
    async getBaseUrl() { return 'https://demo.atlassian.net'; }
  };
  const ledger = createLedger(memoryStore(), { newDraftId: () => 'd1' });
  const service = createService({ ledger, jira });
  await seedSamples(ledger, 'SCRUM', 'acc');
  const res = await service.search({ query: 'postgres database' });
  assert.ok(res.decisions.length);
  for (const d of res.decisions) {
    assert.equal(d.source.issueKey, null);
    assert.equal(d.source.url, undefined);
    assert.match(d.source.note, /sample/);
    assert.equal(d.source.type, 'sample');
  }
  assert.ok(SAMPLE_DECISIONS.length >= 4);
});

test('record: a made-up issue key is rejected instead of being stored', async () => {
  const jira = { async getIssue(k) { return RAW[k] ? toIssue(RAW[k]) : null; }, async getBaseUrl() { return 'https://demo.atlassian.net'; } };
  const ledger = createLedger(memoryStore(), { newDraftId: () => 'd2' });
  const service = createService({ ledger, jira });
  const r = await safely(() => service.record({ summary: 'Use queues for email sending', rationale: 'Retries without blocking requests', issueKey: 'MSD-1' }, 'acc'));
  assert.equal(r.error, 'not_found');
  assert.equal((await ledger.all()).length, 0);
});

test('search failure of getBaseUrl falls back to no link instead of failing', async () => {
  const jira = { async getIssue() { return null; }, async getBaseUrl() { throw new Error('boom'); } };
  const ledger = createLedger(memoryStore(), { newDraftId: () => 'd3' });
  await seedSamples(ledger, 'SCRUM', 'acc');
  const res = await createService({ ledger, jira }).search({ query: 'feature flags' });
  assert.ok(res.count >= 1);
  assert.equal(res.decisions[0].source.url, undefined);
});
