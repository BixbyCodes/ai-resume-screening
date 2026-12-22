// Data layer (paper section B): load jobs.csv, normalise rows, fall back to DEFAULT_JOBS.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseCsv } from './csv.js';
import { DEFAULT_JOBS } from './defaultJobs.js';
import { JOBS_CSV } from './jobsCsv.js';

// Serverless bundlers (esbuild -> CJS) leave import.meta.url undefined, so resolve paths defensively.
const here = (() => { try { return import.meta.url ? path.dirname(new URL(import.meta.url).pathname) : null; } catch { return null; } })();
const CSV_PATHS = [here && path.join(here, '..', 'data', 'jobs.csv'), path.join(process.cwd(), 'data', 'jobs.csv')].filter(Boolean);
export const MAX_CUSTOM_JOBS = 500;

const num = (v) => {
  const n = parseFloat(String(v ?? '').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : null;
};

export function parseSkills(v) {
  if (Array.isArray(v)) return v.map((s) => String(s).trim()).filter(Boolean);
  return String(v ?? '')
    .split(/[;|\n]|,(?![^()]*\))/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const pick = (row, ...keys) => {
  for (const k of keys) if (row[k] !== undefined && row[k] !== '') return row[k];
  return '';
};

/** Turn a raw CSV row into the canonical job shape. Returns null for unusable rows. */
export function normalizeJob(row, i) {
  const title = pick(row, 'job_title', 'title', 'position', 'job', 'role_title');
  if (!title) return null;
  return {
    id: i + 1,
    title,
    company: pick(row, 'company', 'employer', 'organization', 'organisation'),
    role: pick(row, 'role', 'description', 'summary', 'job_description'),
    location: pick(row, 'location', 'city'),
    experienceMin: num(pick(row, 'experience_min', 'min_experience', 'exp_min')),
    experienceMax: num(pick(row, 'experience_max', 'max_experience', 'exp_max')),
    salaryMin: num(pick(row, 'salary_min', 'min_salary')),
    salaryMax: num(pick(row, 'salary_max', 'max_salary')),
    skills: parseSkills(pick(row, 'skills', 'required_skills', 'skill')),
  };
}

export function parseJobsCsv(text) {
  return parseCsv(text).map(normalizeJob).filter(Boolean).map((j, i) => ({ ...j, id: i + 1 }));
}

let cache = null;

/**
 * load_jobs_data(): data/jobs.csv if readable (edit it freely when running locally), else the
 * copy of it embedded at build time (lib/jobsCsv.js), else the 10-job DEFAULT_JOBS fallback.
 */
export function loadJobsData() {
  if (cache) return cache;
  for (const p of CSV_PATHS) {
    try {
      const jobs = parseJobsCsv(readFileSync(p, 'utf8'));
      if (jobs.length) return (cache = { jobs, source: 'jobs.csv' });
    } catch { /* try next path */ }
  }
  try {
    const jobs = parseJobsCsv(JOBS_CSV);
    if (jobs.length) return (cache = { jobs, source: 'jobs.csv' });
  } catch { /* fall through */ }
  return (cache = { jobs: DEFAULT_JOBS.map((j, i) => ({ ...j, id: i + 1 })), source: 'DEFAULT_JOBS' });
}
