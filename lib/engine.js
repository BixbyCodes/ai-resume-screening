// TF-IDF + cosine-similarity matching engine.
//
// Re-implements, in JavaScript, the exact configuration described in the paper
// (Table 4.3 / Eq. 4.2-4.5) so it can run in a serverless function:
//
//   TfidfVectorizer(ngram_range=(1,2), stop_words="english", sublinear_tf=True)
//     tf-idf(t,d) = (1 + ln tf(t,d)) * idf(t)          (4.2)
//     idf(t)      = ln((1 + n) / (1 + df(t))) + 1       (4.3)   [smooth_idf]
//     each document vector is L2-normalised
//   score(r, j) = 100 * cos(r, j) = 100 * r . j          (4.4, 4.5)
//
// tests/engine.parity.test.js checks the output against scikit-learn.

import { ENGLISH_STOP_WORDS } from './stopwords.js';
import { normalizeAliases } from './aliases.js';

/** Paper section C: collapse whitespace / strip control + decorative characters. */
export function cleanText(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    // bullets, box drawing, private-use glyphs and other decorations
    .replace(/[\u2022\u25CF\u25CB\u25AA\u25A0\u2023\u2043\u00B7\uF000-\uF8FF\u2500-\u257F]/g, ' ')
    .replace(/[ \t\u00A0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** sklearn default token_pattern r"(?u)\b\w\w+\b" on lower-cased text. */
export function tokenize(text) {
  return (String(text).toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) ?? []);
}

/** Tokens -> terms: drop stop words, then build unigrams + bigrams (as sklearn does). */
export function analyze(text, { aliases = false } = {}) {
  const src = aliases ? normalizeAliases(text) : text;
  const tokens = tokenize(src).filter((t) => !ENGLISH_STOP_WORDS.has(t));
  const terms = tokens.slice();
  for (let i = 0; i < tokens.length - 1; i++) terms.push(tokens[i] + ' ' + tokens[i + 1]);
  return terms;
}

/**
 * Fit a TF-IDF vectorizer on `docs` (resume + all job docs in one call, so they
 * share vocabulary and document frequencies, per paper section E) and return
 * L2-normalised sparse vectors (Map<term, weight>) plus the idf table.
 */
export function fitTfidf(docs, opts = {}) {
  const counts = docs.map((d) => {
    const m = new Map();
    for (const t of analyze(d, opts)) m.set(t, (m.get(t) ?? 0) + 1);
    return m;
  });
  const n = docs.length;
  const df = new Map();
  for (const m of counts) for (const t of m.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const idf = new Map();
  for (const [t, d] of df) idf.set(t, Math.log((1 + n) / (1 + d)) + 1);

  const vectors = counts.map((m) => {
    const v = new Map();
    let norm = 0;
    for (const [t, tf] of m) {
      const w = (1 + Math.log(tf)) * idf.get(t);
      v.set(t, w);
      norm += w * w;
    }
    norm = Math.sqrt(norm);
    if (norm > 0) for (const [t, w] of v) v.set(t, w / norm);
    return v;
  });
  return { vectors, idf, vocabularySize: df.size };
}

/** Dot product of two sparse unit vectors == cosine similarity. */
export function dot(a, b) {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let s = 0;
  for (const [t, w] of small) {
    const o = large.get(t);
    if (o !== undefined) s += w * o;
  }
  return s;
}

/** Shared terms ranked by their contribution r(t)*j(t) to the score (paper 4.8). */
export function explain(rVec, jVec, limit = 8) {
  const total = dot(rVec, jVec);
  const rows = [];
  for (const [t, w] of rVec) {
    const o = jVec.get(t);
    if (o !== undefined) rows.push({ term: t, contribution: w * o });
  }
  rows.sort((a, b) => b.contribution - a.contribution);
  return rows.slice(0, limit).map((r) => ({
    term: r.term,
    share: total > 0 ? r.contribution / total : 0,
    points: r.contribution * 100,
  }));
}

/** Paper section D / eq. 4.1: doc(j) = title + title + role + skills + skills. */
export function buildJobDocument(job) {
  const skills = Array.isArray(job.skills) ? job.skills.join(' ') : String(job.skills ?? '');
  return [job.title, job.title, job.role, skills, skills].filter(Boolean).join(' ');
}

/**
 * Rank documents against a query document.
 * @param {string} query   cleaned resume (or job description) text
 * @param {string[]} docs  documents to rank
 * @returns {{index:number, score:number, explanation:Array}[]} sorted by score desc (stable)
 */
export function rank(query, docs, opts = {}) {
  const { vectors, vocabularySize } = fitTfidf([query, ...docs], opts);
  const [q, ...rest] = vectors;
  const results = rest.map((v, index) => ({
    index,
    score: 100 * dot(q, v),
    explanation: explain(q, v, opts.explainTerms ?? 8),
  }));
  results.sort((a, b) => b.score - a.score || a.index - b.index);
  return { results, vocabularySize };
}
