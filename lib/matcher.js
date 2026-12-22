// Matching layer (paper section F, matcher.py): find_best_jobs() + recruiter ranking.

import { ENGLISH_STOP_WORDS } from './stopwords.js';
import { buildJobDocument, rank, tokenize } from './engine.js';
import { canonicalSkill, normalizeAliases } from './aliases.js';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Prepared view of a resume used for skill detection (always alias-aware). */
function prepareResume(text) {
  const norm = ' ' + normalizeAliases(text.toLowerCase()).replace(/\s+/g, ' ') + ' ';
  return { norm, tokens: new Set(tokenize(norm)) };
}

function hasSkill(prepared, skill) {
  const canon = canonicalSkill(skill);
  if (!canon) return false;
  // 1) the phrase itself (allowing a plural "s")
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRe(canon)}s?(?![\\p{L}\\p{N}_])`, 'u');
  if (re.test(prepared.norm)) return true;
  // 2) multi-word skills: every content word appears somewhere in the resume
  const words = tokenize(canon).filter((t) => !ENGLISH_STOP_WORDS.has(t));
  if (words.length < 2) return false;
  return words.every((w) => prepared.tokens.has(w) || prepared.tokens.has(w + 's') || prepared.tokens.has(w.replace(/s$/, '')));
}

/** Skill-gap analysis (paper "in progress" feature): which required skills were detected. */
export function analyzeSkills(resumeText, skills) {
  const prepared = prepareResume(resumeText);
  const matched = [], missing = [];
  for (const s of skills) (hasSkill(prepared, s) ? matched : missing).push(s);
  const total = skills.length;
  return { matched, missing, coverage: total ? round((100 * matched.length) / total, 1) : null };
}

/** Filters for location, experience and salary (paper "in progress" feature). Applied AFTER scoring. */
export function passesFilters(job, f = {}) {
  if (f.location) {
    const want = String(f.location).toLowerCase();
    const loc = String(job.location ?? '').toLowerCase();
    const ok = want === 'remote' ? loc.includes('remote') : loc.includes(want) || (f.includeRemote && loc.includes('remote'));
    if (!ok) return false;
  }
  if (f.experience != null && f.experience !== '' && Number.isFinite(+f.experience)) {
    const y = +f.experience; // ±1 year tolerance either side of the posting's range
    if (job.experienceMin != null && job.experienceMin > y + 1) return false;
    if (job.experienceMax != null && job.experienceMax < y - 1) return false;
  }
  if (f.minSalary != null && f.minSalary !== '' && Number.isFinite(+f.minSalary)) {
    if (job.salaryMax != null && job.salaryMax < +f.minSalary) return false;
  }
  return true;
}

/**
 * find_best_jobs(): rank all postings against one resume.
 * @returns {{matches:Array, totalJobs:number, afterFilters:number, vocabularySize:number, topScore:number}}
 */
export function findBestJobs({ resumeText, jobs, topN = 10, aliases = false, filters = {} }) {
  const docs = jobs.map(buildJobDocument);
  const { results, vocabularySize } = rank(resumeText, docs, { aliases });
  const kept = results.filter((r) => passesFilters(jobs[r.index], filters));
  const topScore = results.length ? results[0].score : 0;
  const matches = kept.slice(0, topN).map((r, i) => {
    const job = jobs[r.index];
    const skills = analyzeSkills(resumeText, job.skills);
    return {
      rank: i + 1,
      score: round(r.score),
      relativeScore: topScore > 0 ? round((100 * r.score) / topScore, 1) : 0,
      job,
      sharedTerms: r.explanation.map((e) => ({ term: e.term, share: round(e.share * 100, 1) })),
      skills,
    };
  });
  return { matches, totalJobs: jobs.length, afterFilters: kept.length, vocabularySize, topScore: round(topScore) };
}

/**
 * Recruiter mode: rank many resumes against ONE job description.
 * The job document is built exactly like a posting (title x2 + description + skills x2).
 */
export function rankCandidates({ job, candidates, aliases = false }) {
  const query = buildJobDocument(job);
  const { results, vocabularySize } = rank(query, candidates.map((c) => c.text), { aliases, explainTerms: 8 });
  const topScore = results.length ? results[0].score : 0;
  const ranked = results.map((r, i) => {
    const c = candidates[r.index];
    const skills = job.skills.length ? analyzeSkills(c.text, job.skills) : null;
    return {
      rank: i + 1,
      name: c.name,
      chars: c.text.length,
      score: round(r.score),
      relativeScore: topScore > 0 ? round((100 * r.score) / topScore, 1) : 0,
      sharedTerms: r.explanation.map((e) => ({ term: e.term, share: round(e.share * 100, 1) })),
      skills,
    };
  });
  return { ranked, vocabularySize, topScore: round(topScore) };
}
