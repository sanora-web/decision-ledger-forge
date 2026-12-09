import test from 'node:test';
import assert from 'node:assert/strict';
import { adfToText, tokenize, stem, splitSentences, truncate } from '../src/core/text.js';

test('adfToText flattens paragraphs, mentions and hard breaks', () => {
  const doc = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'mention', attrs: { text: '@Dana' } }, { type: 'text', text: ' Decision: keep Postgres' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'line one' }, { type: 'hardBreak' }, { type: 'text', text: 'line two' }] }
    ]
  };
  assert.equal(adfToText(doc), '@Dana Decision: keep Postgres\nline one\nline two\n');
  assert.equal(adfToText(null), '');
});

test('tokenize drops stopwords and negations, and stems', () => {
  assert.deepEqual(tokenize("We won't deploy the reporting services on Fridays"), ['deploy', 'report', 'service', 'friday']);
  assert.equal(stem('deploying'), 'deploy');
  assert.equal(stem('flags'), 'flag');
  assert.equal(stem('class'), 'class');
});

test('splitSentences and truncate', () => {
  assert.deepEqual(splitSentences('One. Two!\nThree?'), ['One.', 'Two!', 'Three?']);
  assert.equal(truncate('a'.repeat(10), 5), 'aaaa…');
});

import { canon, LEXICON } from '../src/core/text.js';

test('lexicon folds synonyms and keeps verbs like freeze/remove as topic words', () => {
  assert.deepEqual(tokenize('Freeze releases'), ['freeze', 'deploy']);
  assert.equal(canon(stem('rollout')), 'deploy');
  assert.ok(tokenize('Remove the feature flags').includes('remove'));
  assert.ok(Object.keys(LEXICON).length > 20);
});
