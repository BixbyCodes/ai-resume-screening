// REST API (Express). The same app runs locally (server/dev.js), on Vercel (api/index.js)
// and on Netlify (netlify/functions/api.js). It is stateless: nothing is stored or logged
// about resume content - uploads are processed in memory and discarded with the response.

import express from 'express';
import { cleanText } from '../lib/engine.js';
import { readResume, ExtractionError } from '../lib/extract.js';
import { loadJobsData, parseJobsCsv, parseSkills, MAX_CUSTOM_JOBS } from '../lib/jobs.js';
import { findBestJobs, rankCandidates } from '../lib/matcher.js';
import { evaluate } from '../lib/evaluate.js';
import { SAMPLE_RESUMES } from '../lib/samples.js';

const MAX_FILE_BYTES = 3 * 1024 * 1024;
const MAX_TEXT_CHARS = 100_000;
const MAX_RECRUITER_RESUMES = 10;
const MAX_JD_CHARS = 20_000;

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
const bool = (v) => v === true || v === 'true' || v === '1' || v === 1;
const clampInt = (v, lo, hi, dflt) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

/** Accepts { filename, contentBase64 } or { text } and returns cleaned text. */
async function resolveResume(input, label = 'resume') {
  if (!input || typeof input !== 'object') throw new ApiError(400, 'NO_RESUME', `No ${label} was provided.`);
  if (typeof input.contentBase64 === 'string' && input.contentBase64) {
    const buf = Buffer.from(input.contentBase64, 'base64');
    if (buf.length > MAX_FILE_BYTES) throw new ApiError(413, 'FILE_TOO_LARGE', `"${input.filename || label}" is larger than 3 MB.`);
    try {
      const { text, type } = await readResume(buf, String(input.filename ?? ''));
      return { text: text.slice(0, MAX_TEXT_CHARS), type, filename: input.filename };
    } catch (e) {
      if (e instanceof ExtractionError) throw new ApiError(422, e.code, e.message);
      throw e;
    }
  }
  if (typeof input.text === 'string') {
    const text = cleanText(input.text).slice(0, MAX_TEXT_CHARS);
    if (text.length < 40) throw new ApiError(422, 'NO_TEXT', 'The resume text is too short to analyse (minimum 40 characters).');
    return { text, type: 'text', filename: input.filename || 'pasted text' };
  }
  throw new ApiError(400, 'NO_RESUME', `No ${label} was provided.`);
}

function resolveJobs(body) {
  if (typeof body.jobsCsv === 'string' && body.jobsCsv.trim()) {
    if (body.jobsCsv.length > 1_000_000) throw new ApiError(413, 'JOBS_TOO_LARGE', 'The jobs CSV is larger than 1 MB.');
    const jobs = parseJobsCsv(body.jobsCsv);
    if (!jobs.length) {
      throw new ApiError(422, 'BAD_JOBS_CSV', 'No jobs could be read from the CSV. It needs a header row with at least a "job_title" (or "title") column and a "skills" column.');
    }
    if (jobs.length > MAX_CUSTOM_JOBS) throw new ApiError(413, 'TOO_MANY_JOBS', `A custom jobs CSV can contain at most ${MAX_CUSTOM_JOBS} jobs.`);
    return { jobs, source: 'custom CSV' };
  }
  return loadJobsData();
}

function cleanFilters(f = {}) {
  const out = {};
  if (typeof f.location === 'string' && f.location.trim()) out.location = f.location.trim().slice(0, 60);
  if (bool(f.includeRemote)) out.includeRemote = true;
  if (f.experience !== undefined && f.experience !== '' && f.experience !== null && Number.isFinite(+f.experience)) out.experience = Math.max(0, Math.min(60, +f.experience));
  if (f.minSalary !== undefined && f.minSalary !== '' && f.minSalary !== null && Number.isFinite(+f.minSalary)) out.minSalary = Math.max(0, +f.minSalary);
  return out;
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    });
    next();
  });

  const api = express.Router();

  api.get('/health', (req, res) => {
    const { jobs, source } = loadJobsData();
    res.json({ status: 'ok', jobs: jobs.length, jobsSource: source, time: new Date().toISOString() });
  });

  api.get('/samples', (req, res) => {
    res.json({ samples: SAMPLE_RESUMES.map(({ id, label, name, text, expectedRole }) => ({ id, label, name, text, expectedRole })) });
  });

  api.get('/jobs', (req, res) => {
    const { jobs, source } = loadJobsData();
    const locations = [...new Set(jobs.map((j) => j.location).filter(Boolean))].sort();
    res.json({ source, count: jobs.length, locations, jobs });
  });

  // Candidate mode: one resume -> ranked jobs.
  api.post('/match', wrap(async (req, res) => {
    const body = req.body ?? {};
    let resume;
    if (body.sampleId) {
      const s = SAMPLE_RESUMES.find((x) => x.id === body.sampleId);
      if (!s) throw new ApiError(404, 'UNKNOWN_SAMPLE', 'Unknown sample resume.');
      resume = await resolveResume({ text: s.text, filename: s.name });
    } else resume = await resolveResume(body.resume);

    const { jobs, source } = resolveJobs(body);
    const topN = clampInt(body.topN, 1, 50, 10);
    const aliases = bool(body.aliases);
    const result = findBestJobs({ resumeText: resume.text, jobs, topN, aliases, filters: cleanFilters(body.filters) });
    res.json({
      ...result,
      warning: result.topScore === 0 ? 'None of the resume terms overlap with any job posting, so every score is 0. Check that the resume text was extracted correctly.' : undefined,
      jobsSource: source,
      aliases,
      resume: { filename: resume.filename, type: resume.type, chars: resume.text.length, preview: resume.text.slice(0, 1500) },
    });
  }));

  // Recruiter mode: many resumes -> ranked against one job description.
  api.post('/rank', wrap(async (req, res) => {
    const body = req.body ?? {};
    const jd = body.job ?? {};
    const title = String(jd.title ?? '').trim().slice(0, 200);
    const description = String(jd.description ?? '').trim().slice(0, MAX_JD_CHARS);
    const skills = parseSkills(jd.skills).slice(0, 60);
    if (!title && !description && !skills.length) throw new ApiError(400, 'NO_JOB', 'Provide a job title, description or required skills.');
    if (description.length + title.length + skills.join(' ').length < 20) throw new ApiError(422, 'JOB_TOO_SHORT', 'The job description is too short to compare against.');

    const inputs = Array.isArray(body.resumes) ? body.resumes : [];
    if (inputs.length < 1) throw new ApiError(400, 'NO_RESUME', 'Add at least one resume.');
    if (inputs.length > MAX_RECRUITER_RESUMES) throw new ApiError(413, 'TOO_MANY_RESUMES', `At most ${MAX_RECRUITER_RESUMES} resumes can be ranked per request.`);

    const candidates = [], failed = [];
    for (const [i, input] of inputs.entries()) {
      const name = String(input?.filename || `resume ${i + 1}`).slice(0, 120);
      try {
        const r = await resolveResume(input, name);
        candidates.push({ name, text: r.text });
      } catch (e) {
        if (e instanceof ApiError) failed.push({ name, code: e.code, message: e.message });
        else throw e;
      }
    }
    if (!candidates.length) throw new ApiError(422, 'NO_READABLE_RESUMES', `None of the resumes could be read. ${failed.map((f) => f.message).join(' ')}`);

    const aliases = bool(body.aliases);
    const job = { title, role: description, skills };
    res.json({ ...rankCandidates({ job, candidates, aliases }), failed, aliases, job: { title, skills } });
  }));

  // Paper section IV-F: the three test profiles + weighting ablation, computed live.
  api.get('/evaluate', (req, res) => {
    const { jobs, source } = loadJobsData();
    res.json({ jobsSource: source, ...evaluate(jobs, { aliases: bool(req.query.aliases) }) });
  });

  api.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown API route.' } }));

  // Mounted on both bases so it works behind Vercel rewrites and Netlify function paths.
  app.use('/api', api);
  app.use('/.netlify/functions/api', api);

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof ApiError) return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'The upload is too large. Keep each file under 3 MB.' } });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'BAD_JSON', message: 'The request body is not valid JSON.' } });
    console.error('Unhandled error:', err?.message);
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong while processing the request.' } });
  });

  return app;
}

export default createApp();
