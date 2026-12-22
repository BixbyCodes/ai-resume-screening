# AI Resume Screening — TF-IDF & Cosine Similarity

Working implementation of the paper *"An Automated Resume-to-Job Matching and Recommendation System
Using TF-IDF and Cosine Similarity"* (ABES Engineering College, CSE-AIML) as a full-stack web app.

- **Find jobs** – upload a PDF/DOCX/TXT resume (or paste text) → ranked jobs with match %, the terms that
  produced the score, skill gaps (found / missing), filters (location, experience, salary), CSV export.
- **Rank resumes** – recruiter mode: paste a job description, add up to 10 resumes → ranked candidates.
- **Evaluation** – the paper's experiment (3 test profiles, rank-1 vs rank-2 gap, weighted-vs-unweighted ablation) computed live.
- **Job database / How it works** – browse the 25 postings; method, equations, limitations.
- **Bring your own jobs** – upload a CSV of real postings and match against those instead.

## Run locally

```bash
npm install
npm start          # http://localhost:3000
npm test           # 13 tests, incl. parity with scikit-learn
```

Fully offline when run locally (as in the paper) – nothing leaves your machine.

## How it maps to the paper

| Paper | Here |
|---|---|
| `app.py` presentation layer | `public/` (HTML/CSS/JS) |
| `utils.py` `read_resume()` | `lib/extract.js` – pdf.js (unpdf), mammoth for DOCX incl. tables, plain-text fallback |
| `matcher.py` `find_best_jobs()` | `lib/engine.js`, `lib/matcher.js` |
| `jobs.csv` (25 jobs, 9 fields) + `DEFAULT_JOBS` | `data/jobs.csv`, `lib/defaultJobs.js` |
| Eq. 4.1 `title+title+role+skills+skills` | `buildJobDocument()` |
| Eq. 4.2–4.5, Table 4.3 | `fitTfidf()` – ngram (1,2), English stop words, sublinear tf, smooth idf, L2 |
| Future work: skill gaps, location/experience filters | implemented (`analyzeSkills`, `passesFilters`) |
| Future work: vocabulary mismatch | optional alias normalisation (`lib/aliases.js`), off by default |

The engine is JavaScript (so it runs in serverless functions) but is verified against scikit-learn 1.10's
`TfidfVectorizer` + `cosine_similarity`: `tests/engine.parity.test.js` compares every score to 1e-9.
To regenerate the reference fixture: `python scripts/make_parity_fixture.py` (needs scikit-learn).

## API

| Route | Purpose |
|---|---|
| `GET /api/health` | status, job count |
| `GET /api/samples` | sample resumes |
| `GET /api/jobs` | job database |
| `POST /api/match` | `{resume:{filename,contentBase64}\|{text}\|sampleId, topN, aliases, filters, jobsCsv?}` |
| `POST /api/rank` | `{job:{title,skills,description}, resumes:[…], aliases}` |
| `GET /api/evaluate?aliases=` | paper experiment |

Stateless: resumes are processed in memory and never stored or logged. Limits: 3 MB per file, 10 resumes per ranking, 500 custom jobs.

## Deploy

Same code runs on both hosts (`server/app.js` is the Express app).

```bash
vercel deploy --prod                                              # api/index.js + vercel.json
netlify deploy --prod --dir public --functions netlify/functions  # netlify.toml
```

After editing `data/jobs.csv` run `npm run gen:data` so the embedded copy used in serverless bundles stays in sync.

## Honest limitations (same as the paper)

- Scores are cosine similarities, typically 20–50 % even for a strong match; use them to **rank**, not as a probability of hiring.
- Word-level matching: "JS" ≠ "JavaScript" unless alias normalisation is on. Semantic matching (Sentence-BERT) is future work.
- No OCR – scanned PDFs are rejected with a clear message. Legacy `.doc` is not supported.
- The bundled 25 postings are illustrative sample data, not live openings; scores differ from the paper's numbers because the paper's `jobs.csv` was not provided.
