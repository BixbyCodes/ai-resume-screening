import test from 'node:test';
import assert from 'node:assert/strict';
import { loadJobsData } from '../lib/jobs.js';
import { findBestJobs, rankCandidates, analyzeSkills } from '../lib/matcher.js';
import { evaluate } from '../lib/evaluate.js';
import { SAMPLE_RESUMES } from '../lib/samples.js';
import { cleanText, analyze } from '../lib/engine.js';
import { normalizeAliases } from '../lib/aliases.js';

const { jobs } = loadJobsData();

test('each sample profile ranks its own role first (RQ1)', () => {
  const e = evaluate(jobs);
  assert.equal(e.top1Accuracy, '3/3');
});

test('scores are within 0..100 and sorted descending', () => {
  const r = findBestJobs({ resumeText: cleanText(SAMPLE_RESUMES[0].text), jobs, topN: 25 });
  assert.equal(r.matches.length, 25);
  for (const m of r.matches) assert.ok(m.score >= 0 && m.score <= 100);
  for (let i = 1; i < r.matches.length; i++) assert.ok(r.matches[i - 1].score >= r.matches[i].score);
});

test('filters are applied after scoring and do not change scores', () => {
  const text = cleanText(SAMPLE_RESUMES[1].text);
  const all = findBestJobs({ resumeText: text, jobs, topN: 25 });
  const blr = findBestJobs({ resumeText: text, jobs, topN: 25, filters: { location: 'Bengaluru' } });
  assert.ok(blr.matches.length < all.matches.length);
  assert.ok(blr.matches.every((m) => m.job.location === 'Bengaluru'));
  for (const m of blr.matches) assert.equal(m.score, all.matches.find((a) => a.job.id === m.job.id).score);
});

test('experience filter keeps jobs within a 1-year tolerance', () => {
  const r = findBestJobs({ resumeText: cleanText(SAMPLE_RESUMES[0].text), jobs, topN: 25, filters: { experience: 1 } });
  assert.ok(r.matches.every((m) => m.job.experienceMin <= 2));
});

test('skill-gap analysis detects present and missing skills, incl. aliases', () => {
  const g = analyzeSkills('Built APIs with Node.js and k8s; strong JS skills. Used Postgres.', ['JavaScript', 'Kubernetes', 'PostgreSQL', 'Terraform', 'Node.js']);
  assert.deepEqual(g.matched.sort(), ['JavaScript', 'Kubernetes', 'Node.js', 'PostgreSQL']);
  assert.deepEqual(g.missing, ['Terraform']);
});

test('alias normalisation maps variants to one token and avoids false positives', () => {
  assert.ok(analyze('Senior JS and Node.js dev, C++ and C#', { aliases: true }).includes('javascript'));
  assert.ok(analyze('I know JS', { aliases: true }).includes('javascript'));
  assert.ok(!analyze('Updated my CV and the rest of the file', { aliases: true }).includes('computervision'));
  assert.ok(normalizeAliases('React and ReactJS').match(/reactjs/g).length === 2);
});

test('recruiter ranking puts the matching candidate first and reports coverage', () => {
  const job = { title: 'Cybersecurity Analyst', role: 'Monitor threats and respond to incidents using a SIEM', skills: ['SIEM', 'Incident Response', 'Splunk', 'Firewalls'] };
  const candidates = SAMPLE_RESUMES.map((s) => ({ name: s.name, text: cleanText(s.text) }));
  const { ranked } = rankCandidates({ job, candidates });
  assert.equal(ranked[0].name, 'sample_cybersecurity.txt');
  assert.equal(ranked[0].skills.coverage, 100);
});

test('empty overlap yields zero scores without NaN', () => {
  const r = findBestJobs({ resumeText: 'zzzz qqqq xxxx wwww', jobs, topN: 3 });
  assert.equal(r.topScore, 0);
  for (const m of r.matches) assert.equal(m.score, 0);
});
