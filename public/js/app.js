// Frontend for AI Resume Screening. Vanilla ES modules, no build step.

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 1) => Number(n).toFixed(d);

const MAX_FILE = 3 * 1024 * 1024;
const MAX_RECRUIT = 10;

/* ---------------------------------------------------------------- API */
async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON (e.g. platform error page) */ }
  if (!res.ok) {
    if (res.status === 413) throw new Error('The upload is too large. Keep files under 3 MB in total.');
    throw new Error(data?.error?.message || `The server returned an error (${res.status}).`);
  }
  return data;
}

const toBase64 = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    r.readAsDataURL(file);
  });

const downloadCsv = (rows, filename) => {
  const cell = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // defuse spreadsheet formula injection
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const blob = new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

const showError = (el, msg, warn = false) => { el.textContent = msg; el.classList.toggle('warn', warn); el.hidden = !msg; };
const busy = (btn, on, label) => { btn.disabled = on; if (on) { btn.dataset.l = btn.textContent; btn.textContent = label; } else btn.textContent = btn.dataset.l || btn.textContent; };

/* --------------------------------------------------------------- tabs */
const TABS = ['find', 'recruit', 'eval', 'jobs', 'about'];
const loaded = {};
function showTab(name) {
  if (!TABS.includes(name)) name = 'find';
  for (const t of TABS) $(`#tab-${t}`).hidden = t !== name;
  for (const b of $$('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
  if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
  if (name === 'eval' && !loaded.eval) { loaded.eval = true; runEvaluation(); }
  if (name === 'jobs' && !loaded.jobs) { loaded.jobs = true; loadJobsTable(); }
}
$$('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));

/* -------------------------------------------------------- drop zones */
function wireDrop(zone, onFiles) {
  const input = $('input[type=file]', zone);
  input.addEventListener('change', () => { if (input.files.length) onFiles([...input.files]); });
  ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove('over'); }));
  zone.addEventListener('drop', (e) => { if (e.dataTransfer?.files?.length) onFiles([...e.dataTransfer.files]); });
}

/* ------------------------------------------------------- shared UI bits */
function skillTags(skills) {
  if (!skills) return '';
  const have = skills.matched.map((s) => `<span class="tag have" title="Found in the resume">✓ ${esc(s)}</span>`).join('');
  const miss = skills.missing.map((s) => `<span class="tag miss" title="Not found in the resume">${esc(s)}</span>`).join('');
  return `<div class="skills">${have}${miss}</div>`;
}
function termList(terms) {
  if (!terms?.length) return '<p class="hint">No shared terms.</p>';
  const max = Math.max(...terms.map((t) => t.share), 1);
  return `<div class="terms">${terms.map((t) => `<div class="term"><span>${esc(t.term)}</span><span class="tb"><i style="width:${(100 * t.share) / max}%"></i></span><span>${fmt(t.share)}%</span></div>`).join('')}</div>`;
}
const scoreNote = `<div class="note"><b>How to read the score:</b> it is the cosine similarity between your resume and the posting, ×100. A long resume seldom shares most of its words with a short job description, so even a strong match is often 25–50%. Use it to <b>rank</b> jobs — it is not a probability of being hired.</div>`;

/* ================================================================ FIND JOBS */
const find = { mode: 'file', file: null, sampleId: null, customCsv: null, last: null };

function setFindMode(mode) {
  find.mode = mode;
  $$('#find-form .seg-btn').forEach((b) => { const on = b.dataset.mode === mode; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
  $('#find-file-mode').hidden = mode !== 'file';
  $('#find-text-mode').hidden = mode !== 'text';
}
$$('#find-form .seg-btn').forEach((b) => b.addEventListener('click', () => { setFindMode(b.dataset.mode); clearSampleChip(); }));

function clearSampleChip() { find.sampleId = null; $$('#find-samples .chip').forEach((c) => c.classList.remove('on')); }
function setFindFile(file) {
  if (file.size > MAX_FILE) { showError($('#find-error'), `"${file.name}" is larger than 3 MB.`); return; }
  showError($('#find-error'), '');
  find.file = file; clearSampleChip(); setFindMode('file');
  $('#find-drop').classList.add('has-file');
  $('#find-file-name').textContent = `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
}
wireDrop($('#find-drop'), (files) => setFindFile(files[0]));

async function initSamples() {
  try {
    const { samples } = await api('/api/samples');
    const box = $('#find-samples');
    box.innerHTML = samples.map((s) => `<button type="button" class="chip" data-id="${esc(s.id)}">${esc(s.label)}</button>`).join('');
    box.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip'); if (!chip) return;
      const s = samples.find((x) => x.id === chip.dataset.id);
      clearSampleChip(); chip.classList.add('on');
      find.sampleId = s.id; find.file = null;
      $('#find-text').value = s.text; setFindMode('text');
      $('#find-drop').classList.remove('has-file');
      $('#find-file-name').textContent = 'Drop a PDF or DOCX here, or click to browse';
    });
    initRecruitSamples(samples);
  } catch { /* samples are optional */ }
}

async function initLocations() {
  try {
    const { locations } = await api('/api/jobs');
    $('#flt-location').insertAdjacentHTML('beforeend', locations.map((l) => `<option>${esc(l)}</option>`).join(''));
  } catch { /* optional */ }
}

$('#jobs-csv').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  if (f.size > 900_000) { showError($('#find-error'), 'The jobs CSV must be under 900 KB.'); e.target.value = ''; return; }
  find.customCsv = await f.text();
  $('#jobs-csv-clear').hidden = false;
  showError($('#find-error'), `Using custom jobs from "${f.name}". Location filter options apply to the built-in list only.`, true);
});
$('#jobs-csv-clear').addEventListener('click', () => { find.customCsv = null; $('#jobs-csv').value = ''; $('#jobs-csv-clear').hidden = true; showError($('#find-error'), ''); });

$('#find-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#find-error'); showError(err, '');
  const body = {
    topN: +$('#opt-topn').value,
    aliases: $('#opt-alias').checked,
    filters: { location: $('#flt-location').value, experience: $('#flt-exp').value, minSalary: $('#flt-salary').value, includeRemote: $('#flt-remote').checked },
  };
  if (find.customCsv) body.jobsCsv = find.customCsv;
  try {
    if (find.mode === 'text') {
      const text = $('#find-text').value.trim();
      if (!text) throw new Error('Paste your resume text or upload a file first.');
      if (find.sampleId && text === (await sampleText(find.sampleId))) body.sampleId = find.sampleId; else body.resume = { text, filename: 'pasted text' };
    } else {
      if (!find.file) throw new Error('Choose a PDF or DOCX resume first, or try one of the samples.');
      body.resume = { filename: find.file.name, contentBase64: await toBase64(find.file) };
    }
  } catch (ex) { showError(err, ex.message); return; }

  const btn = $('#find-submit'); busy(btn, true, 'Analysing…');
  $('#find-results').innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
  try {
    const data = await api('/api/match', { method: 'POST', body });
    find.last = data;
    renderFind(data);
  } catch (ex) {
    $('#find-results').innerHTML = '';
    showError(err, ex.message);
  } finally { busy(btn, false); }
});
let sampleCache = null;
async function sampleText(id) { sampleCache ??= (await api('/api/samples')).samples; return sampleCache.find((s) => s.id === id)?.text; }

function renderFind(d) {
  const filtered = d.afterFilters !== d.totalJobs;
  const stats = `
    <div class="stats">
      <div class="stat"><b>${d.resume.chars.toLocaleString()}</b><span>characters read (${esc(d.resume.type.toUpperCase())})</span></div>
      <div class="stat"><b>${d.totalJobs}</b><span>jobs scored · ${esc(d.jobsSource)}</span></div>
      <div class="stat"><b>${d.vocabularySize.toLocaleString()}</b><span>terms in vocabulary</span></div>
      <div class="stat"><b>${fmt(d.topScore, 1)}%</b><span>best match score</span></div>
    </div>`;
  const warn = d.warning ? `<div class="alert warn">${esc(d.warning)}</div>` : '';
  if (!d.matches.length) {
    $('#find-results').innerHTML = stats + warn + `<div class="empty"><h3>No jobs pass your filters</h3><p>${d.totalJobs} jobs were scored but none match the location, experience or salary filters. Relax a filter and try again.</p></div>`;
    return;
  }
  const cards = d.matches.map((m) => {
    const j = m.job;
    const exp = j.experienceMin != null ? `${j.experienceMin}${j.experienceMax != null ? '–' + j.experienceMax : '+'} yrs` : '';
    const sal = j.salaryMin != null ? `₹${j.salaryMin}${j.salaryMax != null ? '–' + j.salaryMax : '+'} LPA` : '';
    const sk = m.skills;
    return `
    <article class="card ${m.rank === 1 ? 'best' : ''}">
      <div class="card-head">
        <div class="rank" aria-label="Rank ${m.rank}">${m.rank}</div>
        <div>
          <h3>${esc(j.title)}</h3>
          <div class="sub">${[j.company, j.location, exp, sal].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}</div>
        </div>
        <div class="score"><b>${fmt(m.score, 1)}%</b><small>${fmt(m.relativeScore, 0)}% of best</small></div>
      </div>
      <div class="bar" role="img" aria-label="Score relative to best match"><i style="width:${m.relativeScore}%"></i></div>
      ${j.role ? `<p class="hint">${esc(j.role)}</p>` : ''}
      ${sk && j.skills.length ? `<div class="cov"><b>${sk.matched.length} of ${j.skills.length}</b> required skills found (${fmt(sk.coverage, 0)}%)</div>${skillTags(sk)}` : ''}
      <details class="why"><summary>Why this score?</summary>
        <p class="hint">Terms shared by your resume and this posting, ranked by how much each adds to the score:</p>${termList(m.sharedTerms)}
      </details>
    </article>`;
  }).join('');
  $('#find-results').innerHTML = `
    ${stats}${warn}
    <div class="toolbar"><h2>Top ${d.matches.length} matches${filtered ? ` <span class="hint">(${d.afterFilters} of ${d.totalJobs} pass your filters)</span>` : ''}</h2>
      <button class="btn" id="find-csv" type="button">Download CSV</button></div>
    ${scoreNote}${cards}
    <details class="panel"><summary><b>Extracted resume text</b> <span class="hint">(first 1,500 characters)</span></summary><div class="preview">${esc(d.resume.preview)}</div></details>`;
  $('#find-csv').addEventListener('click', () => {
    const rows = [['Rank', 'Job Title', 'Company', 'Location', 'Experience (yrs)', 'Salary (LPA)', 'Match %', 'Skills found', 'Skills missing']];
    for (const m of d.matches) {
      const j = m.job;
      rows.push([m.rank, j.title, j.company, j.location, j.experienceMin != null ? `${j.experienceMin}-${j.experienceMax ?? ''}` : '', j.salaryMin != null ? `${j.salaryMin}-${j.salaryMax ?? ''}` : '', m.score, m.skills.matched.join('; '), m.skills.missing.join('; ')]);
    }
    downloadCsv(rows, 'resume-job-matches.csv');
  });
}

/* ================================================================ RECRUITER */
const rc = { files: [], samples: [] };
const rcSize = () => rc.files.reduce((n, f) => n + (f.size ?? f.text?.length ?? 0), 0);

function renderFileList() {
  $('#rc-count').textContent = `(${rc.files.length} / ${MAX_RECRUIT})`;
  $('#rc-list').innerHTML = rc.files.map((f, i) => `<li><span title="${esc(f.name)}">${esc(f.name)}</span><button type="button" data-i="${i}" aria-label="Remove ${esc(f.name)}">×</button></li>`).join('');
}
$('#rc-list').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; rc.files.splice(+b.dataset.i, 1); renderFileList(); });
wireDrop($('#rc-drop'), (files) => {
  const err = $('#rc-error'); showError(err, '');
  for (const f of files) {
    if (rc.files.length >= MAX_RECRUIT) { showError(err, `You can rank at most ${MAX_RECRUIT} resumes at a time.`); break; }
    if (f.size > MAX_FILE) { showError(err, `"${f.name}" is larger than 3 MB and was skipped.`); continue; }
    if (rcSize() + f.size > 3.2 * 1024 * 1024) { showError(err, 'Total upload size is limited to about 3 MB. Remove a file first.'); break; }
    rc.files.push({ name: f.name, size: f.size, file: f });
  }
  renderFileList();
});
function initRecruitSamples(samples) { rc.samples = samples; }
$('#rc-sample').addEventListener('click', () => {
  rc.files = rc.samples.map((s) => ({ name: s.name, text: s.text }));
  $('#rc-title').value = 'Full Stack Software Engineer';
  $('#rc-skills').value = 'JavaScript; React; Node.js; REST APIs; MongoDB; Docker; AWS; Git';
  $('#rc-desc').value = 'We are hiring a full stack engineer to build customer-facing web features end to end. You will create responsive React front ends, design Node.js REST APIs backed by MongoDB, and deploy services with Docker on AWS using CI/CD. Strong JavaScript, HTML and CSS fundamentals required.';
  renderFileList(); showError($('#rc-error'), '');
});

$('#recruit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#rc-error'); showError(err, '');
  if (!rc.files.length) { showError(err, 'Add at least one resume.'); return; }
  const job = { title: $('#rc-title').value, skills: $('#rc-skills').value, description: $('#rc-desc').value };
  if (!(job.title + job.skills + job.description).trim()) { showError(err, 'Describe the job: add a title, required skills or a description.'); return; }
  const btn = $('#rc-submit'); busy(btn, true, 'Ranking…');
  $('#rc-results').innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
  try {
    const resumes = [];
    for (const f of rc.files) resumes.push(f.file ? { filename: f.name, contentBase64: await toBase64(f.file) } : { filename: f.name, text: f.text });
    const data = await api('/api/rank', { method: 'POST', body: { job, resumes, aliases: $('#rc-alias').checked } });
    renderRank(data);
  } catch (ex) { $('#rc-results').innerHTML = ''; showError(err, ex.message); } finally { busy(btn, false); }
});

function renderRank(d) {
  const failed = d.failed?.length ? `<div class="alert warn"><b>${d.failed.length} file(s) skipped:</b><br>${d.failed.map((f) => esc(f.message)).join('<br>')}</div>` : '';
  const cards = d.ranked.map((c) => `
    <article class="card ${c.rank === 1 ? 'best' : ''}">
      <div class="card-head">
        <div class="rank">${c.rank}</div>
        <div><h3>${esc(c.name)}</h3><div class="sub"><span>${c.chars.toLocaleString()} characters</span></div></div>
        <div class="score"><b>${fmt(c.score, 1)}%</b><small>${fmt(c.relativeScore, 0)}% of best</small></div>
      </div>
      <div class="bar"><i style="width:${c.relativeScore}%"></i></div>
      ${c.skills ? `<div class="cov"><b>${c.skills.matched.length} of ${c.skills.matched.length + c.skills.missing.length}</b> required skills found (${fmt(c.skills.coverage, 0)}%)</div>${skillTags(c.skills)}` : ''}
      <details class="why"><summary>Why this score?</summary>${termList(c.sharedTerms)}</details>
    </article>`).join('');
  $('#rc-results').innerHTML = `
    <div class="stats">
      <div class="stat"><b>${d.ranked.length}</b><span>candidates ranked</span></div>
      <div class="stat"><b>${fmt(d.topScore, 1)}%</b><span>best match score</span></div>
      <div class="stat"><b>${d.vocabularySize.toLocaleString()}</b><span>terms in vocabulary</span></div>
    </div>${failed}
    <div class="toolbar"><h2>Candidate ranking${d.job.title ? ` · ${esc(d.job.title)}` : ''}</h2><button class="btn" id="rc-csv" type="button">Download CSV</button></div>
    ${scoreNote}${cards}`;
  $('#rc-csv').addEventListener('click', () => {
    const rows = [['Rank', 'Candidate', 'Match %', 'Required skills found', 'Coverage %', 'Skills found', 'Skills missing']];
    for (const c of d.ranked) rows.push([c.rank, c.name, c.score, c.skills ? `${c.skills.matched.length}/${c.skills.matched.length + c.skills.missing.length}` : '', c.skills?.coverage ?? '', c.skills?.matched.join('; ') ?? '', c.skills?.missing.join('; ') ?? '']);
    downloadCsv(rows, 'candidate-ranking.csv');
  });
}

/* ================================================================ EVALUATION */
async function runEvaluation() {
  const box = $('#eval-results'); box.innerHTML = '<div class="skeleton"></div>';
  try {
    const d = await api('/api/evaluate?aliases=' + $('#ev-alias').checked);
    const profiles = d.profiles.map((p) => {
      const max = Math.max(...p.top5.map((x) => x.score), 1);
      return `
      <div class="panel">
        <h2>${esc(p.label)} <span class="hint">· ${p.chars.toLocaleString()} chars · expected: ${esc(p.expectedRole)}</span></h2>
        <div class="ev-bars">${p.top5.map((x, i) => `<div class="ev-row ${i === 0 ? 'top' : ''}"><span class="lbl" title="${esc(x.title)} — ${esc(x.company)}">${i + 1}. ${esc(x.title)} <span class="hint">· ${esc(x.company)}</span></span><span class="val">${fmt(x.score, 2)}%</span><span class="trk"><i style="width:${(100 * x.score) / max}%"></i></span></div>`).join('')}</div>
        <p class="${p.top1Correct ? 'ok' : 'no'}">${p.top1Correct ? '✓ Top-1 matches the profile’s role' : '✗ Top-1 does not match the profile’s role'} · rank 1 – rank 2 gap: ${fmt(p.gap12, 2)} points</p>
      </div>`;
    }).join('');
    const ablation = d.profiles.map((p) => `
      <tr><td>${esc(p.label)}</td>
      <td>${esc(p.ablation.weighted.top1)}</td><td class="num">${fmt(p.ablation.weighted.score, 2)}</td><td class="num">${fmt(p.ablation.weighted.gap12, 2)}</td>
      <td>${esc(p.ablation.unweighted.top1)}</td><td class="num">${fmt(p.ablation.unweighted.score, 2)}</td><td class="num">${fmt(p.ablation.unweighted.gap12, 2)}</td></tr>`).join('');
    const gap = d.profiles.map((p) => `<tr><td>${esc(p.label)}</td><td class="num">${fmt(p.top5[0].score, 2)}</td><td class="num">${fmt(p.top5[1].score, 2)}</td><td class="num">${fmt(p.gap12, 2)}</td></tr>`).join('');
    box.innerHTML = `
      <div class="stats">
        <div class="stat"><b>${esc(d.top1Accuracy)}</b><span>profiles with correct top-1 (RQ1)</span></div>
        <div class="stat"><b>${d.jobsCount}</b><span>jobs · ${esc(d.jobsSource)}</span></div>
        <div class="stat"><b>${d.profiles.length}</b><span>test resume profiles</span></div>
      </div>
      <div class="ev-grid">${profiles}</div>
      <div class="cols">
        <div class="panel"><h2>Rank 1 vs rank 2 (paper Table 6.4)</h2>
          <table class="tbl compact"><tr><th>Profile</th><th class="num">Rank 1</th><th class="num">Rank 2</th><th class="num">Gap (pts)</th></tr>${gap}</table>
          <p class="hint">A bigger gap means a more distinctive profile; a small gap (typical for full stack) means several postings share vocabulary with the resume.</p></div>
        <div class="panel"><h2>RQ2 ablation: does weighting help?</h2>
          <div class="table-scroll"><table class="tbl compact"><tr><th>Profile</th><th colspan="3">Weighted (paper)</th><th colspan="3">Unweighted</th></tr>
          <tr><th></th><th>Top-1</th><th class="num">Score</th><th class="num">Gap</th><th>Top-1</th><th class="num">Score</th><th class="num">Gap</th></tr>${ablation}</table></div>
          <p class="hint">Weighted: title ×2 + role + skills ×2. Unweighted: each field once. Weighting widens the gap between the best and second-best job here.</p></div>
      </div>
      <div class="note"><b>Caveat (as in the paper):</b> three profiles and no human-labelled ground truth can show behaviour, not accuracy. These scores differ from the paper's numbers because the bundled dataset is an illustrative re-creation; the method and configuration are identical.</div>`;
  } catch (ex) { box.innerHTML = `<div class="alert">${esc(ex.message)}</div>`; }
}
$('#ev-run').addEventListener('click', runEvaluation);
$('#ev-alias').addEventListener('change', runEvaluation);

/* ================================================================ JOB DATABASE */
async function loadJobsTable() {
  const tbl = $('#jobs-table');
  try {
    const d = await api('/api/jobs');
    $('#jobs-sub').innerHTML = `${d.count} postings loaded from <code>${esc(d.source)}</code>. Illustrative sample data in the paper's schema — not live openings. Experience in years, salary in LPA.`;
    const rowsHtml = (list) => list.map((j) => `<tr><td><b>${esc(j.title)}</b></td><td>${esc(j.company)}</td><td>${esc(j.location)}</td><td class="num">${j.experienceMin ?? ''}–${j.experienceMax ?? ''}</td><td class="num">${j.salaryMin ?? ''}–${j.salaryMax ?? ''}</td><td>${j.skills.map(esc).join(', ')}</td></tr>`).join('');
    const draw = (q = '') => {
      const s = q.trim().toLowerCase();
      const list = s ? d.jobs.filter((j) => [j.title, j.company, j.location, j.skills.join(' ')].join(' ').toLowerCase().includes(s)) : d.jobs;
      tbl.innerHTML = `<tr><th>Job title</th><th>Company</th><th>Location</th><th class="num">Exp (yrs)</th><th class="num">Salary (LPA)</th><th>Skills</th></tr>${rowsHtml(list) || '<tr><td colspan="6">No jobs match.</td></tr>'}`;
    };
    draw();
    $('#jobs-search').addEventListener('input', (e) => draw(e.target.value));
  } catch (ex) { tbl.innerHTML = `<tr><td>${esc(ex.message)}</td></tr>`; }
}

/* ================================================================ boot */
initSamples();
initLocations();
showTab(location.hash.slice(1) || 'find');
