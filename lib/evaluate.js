// Reproduces the paper's evaluation protocol (section IV-F, tables 6.1-6.4)
// live on the bundled dataset, plus an ablation for RQ2 (does weighting help?).

import { SAMPLE_RESUMES } from './samples.js';
import { cleanText, rank, buildJobDocument } from './engine.js';

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

function plainDocument(job) {
  // Unweighted variant: title + role + skills once each.
  const skills = Array.isArray(job.skills) ? job.skills.join(' ') : '';
  return [job.title, job.role, skills].filter(Boolean).join(' ');
}

function run(resume, jobs, docBuilder, aliases) {
  const { results } = rank(cleanText(resume.text), jobs.map(docBuilder), { aliases });
  return results.map((r) => ({ title: jobs[r.index].title, company: jobs[r.index].company, location: jobs[r.index].location, score: round(r.score) }));
}

export function evaluate(jobs, { aliases = false } = {}) {
  const profiles = SAMPLE_RESUMES.map((resume) => {
    const weighted = run(resume, jobs, buildJobDocument, aliases);
    const plain = run(resume, jobs, plainDocument, aliases);
    const top = weighted[0];
    return {
      id: resume.id,
      label: resume.label,
      chars: cleanText(resume.text).length,
      expectedRole: resume.expectedRole,
      top1Correct: top.title === resume.expectedRole,
      top5: weighted.slice(0, 5),
      gap12: round(weighted[0].score - weighted[1].score),
      ablation: {
        weighted: { top1: weighted[0].title, score: weighted[0].score, gap12: round(weighted[0].score - weighted[1].score) },
        unweighted: { top1: plain[0].title, score: plain[0].score, gap12: round(plain[0].score - plain[1].score), correct: plain[0].title === resume.expectedRole },
      },
    };
  });
  return {
    jobsCount: jobs.length,
    aliases,
    top1Accuracy: `${profiles.filter((p) => p.top1Correct).length}/${profiles.length}`,
    profiles,
  };
}
