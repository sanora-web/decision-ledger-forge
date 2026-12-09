import test from 'node:test';
import assert from 'node:assert/strict';
import { extractDecisionCandidates, splitRationale } from '../src/core/extract.js';

test('picks up "Decision:" lines with rationale', () => {
  const [c] = extractDecisionCandidates('Thanks all.\nDecision: keep Postgres for reporting because the data fits on one node', { issueKey: 'SCRUM-5' });
  assert.equal(c.summary, 'Keep Postgres for reporting');
  assert.equal(c.rationale, 'the data fits on one node');
  assert.equal(c.confidence, 0.9);
  assert.equal(c.source.issueKey, 'SCRUM-5');
});

test('picks up natural phrasing', () => {
  const out = extractDecisionCandidates("After the call we agreed to ship the CSV export behind a flag. Let's go with option B since the vendor SDK is unmaintained.");
  assert.equal(out.length, 2);
  assert.match(out[0].summary, /^Ship the CSV export behind a flag/);
  assert.equal(out[1].summary, 'Option B');
  assert.equal(out[1].rationale, 'the vendor SDK is unmaintained');
});

test('ignores questions and open discussion', () => {
  assert.equal(extractDecisionCandidates('Should we decide to move to GraphQL?').length, 0);
  assert.equal(extractDecisionCandidates('Have we agreed to the new on-call rota yet').length, 0);
  assert.equal(extractDecisionCandidates('I think GraphQL might be nicer.').length, 0);
});

test('dedupes the same decision written twice', () => {
  assert.equal(extractDecisionCandidates('Decision: use feature flags for releases\nDecision: use feature flags for releases').length, 1);
});

test('"no longer" keeps the negation in the summary', () => {
  const [c] = extractDecisionCandidates('We will no longer support IE11 in the admin console.');
  assert.equal(c.summary, 'No longer support IE11 in the admin console');
});

test('splitRationale does not split very short heads', () => {
  assert.deepEqual(splitRationale('go because x'), { summary: 'go because x', rationale: '' });
});
