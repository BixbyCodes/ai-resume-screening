// Dumps (query, docs) pairs for scripts/make_parity_fixture.py (scikit-learn reference).
import { writeFileSync } from 'node:fs';
import { loadJobsData } from '../lib/jobs.js';
import { buildJobDocument, cleanText } from '../lib/engine.js';
import { SAMPLE_RESUMES } from '../lib/samples.js';
const { jobs } = loadJobsData();
const docs = jobs.map(buildJobDocument);
const cases = SAMPLE_RESUMES.map((r) => ({ id: r.id, query: cleanText(r.text), docs }));
writeFileSync(process.argv[2], JSON.stringify(cases));
