import test from 'node:test';
import assert from 'node:assert/strict';
import { findConflicts, isNegated, stanceToward, splitRejected } from '../src/core/conflict.js';
import { stem } from '../src/core/text.js';
import { rank } from '../src/core/similarity.js';
import { DECISIONS } from './fixtures.js';

test('negation cues', () => {
  assert.equal(isNegated("We don't need feature flags here"), true);
  assert.equal(isNegated('Remove the feature flag'), true);
  assert.equal(isNegated('Add a feature flag'), false);
  assert.equal(isNegated('Nothing to see'), false); // "no" must be a whole word
});

test('stance: "instead of X" counts against X, not against the rest of the sentence', () => {
  const pg = [stem('postgres')];
  assert.equal(stanceToward('Move the reporting service to MongoDB instead of Postgres', pg), -1);
  assert.equal(stanceToward('Keep Postgres', pg), 1);
  assert.equal(stanceToward('Use feature flags instead of release branches', [stem('flags')]), 1);
  assert.equal(stanceToward('Replace the feature flags with config files', [stem('flags')]), -1);
  assert.deepEqual(splitRejected('Move reporting off Postgres to MongoDB').rejected, [stem('postgres')]);
});

test('flags an issue that goes against an active decision', () => {
  const issue = 'Migrate reporting service to MongoDB. Move reporting off Postgres instead of keeping Postgres as the reporting database.';
  const [top] = findConflicts(issue, DECISIONS);
  assert.equal(top.decision.id, 'DEC-2');
  assert.equal(top.kind, 'contradicts');
  assert.match(top.reason, /MongoDB/);
  assert.ok(top.evidence.length > 0);
});

test('flags a ticket that removes feature flags', () => {
  const [top] = findConflicts('Remove feature flags from the checkout flow and ship new features directly', DECISIONS);
  assert.equal(top.decision.id, 'DEC-1');
  assert.equal(top.kind, 'contradicts');
});

test('recognises a restatement', () => {
  const [top] = findConflicts('Ship the new customer-facing onboarding features behind feature flags', DECISIONS);
  assert.equal(top.decision.id, 'DEC-1');
  assert.equal(top.kind, 'restates');
});

test('reasons are specific', () => {
  const [top] = findConflicts('Remove feature flags from checkout', DECISIONS);
  assert.equal(top.reason, 'Argues against what DEC-1 decided.');
});

test('mentioning a rejected option only to rule it out is not a contradiction', () => {
  const hits = findConflicts('Keep the reporting service on Postgres instead of MongoDB', DECISIONS);
  assert.notEqual(hits[0].kind, 'contradicts');
});

test('a negative decision is contradicted by doing the thing', () => {
  const [top] = findConflicts('Deploy the billing hotfix to production on Friday evening', DECISIONS);
  assert.equal(top.decision.id, 'DEC-3');
  assert.equal(top.kind, 'contradicts');
  const same = findConflicts('Do not deploy to production on Friday afternoons', DECISIONS);
  assert.notEqual(same[0].kind, 'contradicts');
});

test('ignores superseded decisions and unrelated work', () => {
  assert.equal(findConflicts('Stop using REST for the mobile API', DECISIONS).some((h) => h.decision.id === 'DEC-4'), false);
  assert.deepEqual(findConflicts('Fix typo in the login page footer', DECISIONS), []);
  assert.deepEqual(findConflicts('', DECISIONS), []);
});

test('rank orders by relevance', () => {
  const r = rank('friday deploy freeze', DECISIONS);
  assert.equal(r[0].doc.id, 'DEC-3');
});

test('recall: "freeze" is a topic word, not just a negation cue', () => {
  const hits = findConflicts('We freeze deploys during the last two days of a sprint. QA needs a stable build', DECISIONS);
  assert.equal(hits[0].decision.id, 'DEC-3');
  assert.equal(hits[0].kind, 'related');
});

test('recall: synonyms from the domain lexicon match', () => {
  const halt = findConflicts('Halt all releases on Friday afternoons until the on-call rota is fixed', DECISIONS);
  assert.equal(halt[0].decision.id, 'DEC-3');
  const prod = findConflicts('Roll out the invoice fix to prod on Friday evening', DECISIONS);
  assert.equal(prod[0].decision.id, 'DEC-3');
  assert.equal(prod[0].kind, 'contradicts');
  const db = findConflicts('Replace the datastore behind reporting with MongoDB', DECISIONS);
  assert.equal(db[0].decision.id, 'DEC-2');
});
