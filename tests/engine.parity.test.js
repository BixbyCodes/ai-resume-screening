// The JS engine must reproduce scikit-learn's TfidfVectorizer + cosine_similarity
// (ngram_range=(1,2), stop_words="english", sublinear_tf=True) on the bundled data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fitTfidf, dot } from '../lib/engine.js';

const cases = JSON.parse(readFileSync(new URL('./fixtures/sklearn_parity.json', import.meta.url), 'utf8'));

for (const c of cases) {
  test(`parity with scikit-learn: ${c.id}`, () => {
    const { vectors, vocabularySize } = fitTfidf([c.query, ...c.docs]);
    assert.equal(vocabularySize, c.vocabulary, 'vocabulary size');
    const [q, ...rest] = vectors;
    rest.forEach((v, i) => {
      assert.ok(Math.abs(100 * dot(q, v) - c.scores[i]) < 1e-9, `job ${i}: ${100 * dot(q, v)} vs ${c.scores[i]}`);
    });
  });
}
