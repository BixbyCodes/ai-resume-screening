import test from 'node:test';
import assert from 'node:assert/strict';
import { loadJobsData, parseJobsCsv } from '../lib/jobs.js';
import { JOBS_CSV } from '../lib/jobsCsv.js';
import { DEFAULT_JOBS } from '../lib/defaultJobs.js';

test('jobs.csv has the 25 postings with 7-10 skills each (paper section B)', () => {
  const { jobs, source } = loadJobsData();
  assert.equal(source, 'jobs.csv');
  assert.equal(jobs.length, 25);
  for (const j of jobs) assert.ok(j.skills.length >= 7 && j.skills.length <= 10, `${j.title}: ${j.skills.length} skills`);
});

test('embedded CSV copy is in sync with data/jobs.csv (run `npm run gen:data` if this fails)', () => {
  assert.equal(parseJobsCsv(JOBS_CSV).length, loadJobsData().jobs.length);
  assert.equal(DEFAULT_JOBS.length, 10);
});
