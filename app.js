const STORAGE_KEY = 'nist_mobile_current_v1';
const HISTORY_KEY = 'nist_mobile_history_v1';

const META_FIELDS = [
  'lastName', 'firstName', 'org', 'make', 'model',
  'facility', 'date', 'team', 'proctor',
  'bucket', 'spacing', 'visibility', 'view', 'windAvg', 'windGust'
];

let state = loadState();
let timerInterval = null;

function defaultState() {
  return {
    levelId: 'level1',
    activeTestIdx: 0,
    meta: {
      date: new Date().toISOString().slice(0, 10),
      bucket: '8 IN (20 CM)',
      spacing: '10 FT (3 M)',
      visibility: 'LIGHTED 300+ LUX',
      view: 'LINE OF SIGHT'
    },
    // scores[testId][step] = { align: number | boolean[], gaps: boolean[] }
    scores: {},
    timers: {}, // timers[testId] = seconds
    results: {} // results[testId] = 'PASS' | 'FAIL' | null
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...defaultState(), ...JSON.parse(raw) };
  } catch (e) {}
  return defaultState();
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {}
}

function getSheet() {
  return NIST_SHEETS[state.levelId] || NIST_SHEETS.level1;
}

function getTest() {
  const sheet = getSheet();
  if (state.activeTestIdx >= sheet.tests.length) state.activeTestIdx = 0;
  return sheet.tests[state.activeTestIdx];
}

function init() {
  // Bind level selector
  const levelSelect = document.getElementById('level-select');
  levelSelect.value = state.levelId;
  levelSelect.addEventListener('change', (e) => {
    stopTimer();
    state.levelId = e.target.value;
    state.activeTestIdx = 0;
    saveState();
    render();
  });

  // Bind metadata toggle
  document.getElementById('meta-toggle').addEventListener('click', () => {
    const body = document.getElementById('meta-body');
    const arrow = document.getElementById('meta-arrow');
    const isHidden = body.classList.toggle('hidden');
    arrow.textContent = isHidden ? '▼' : '▲';
  });

  // Bind metadata inputs
  META_FIELDS.forEach((field) => {
    const el = document.getElementById(`f-${field}`);
    if (!el) return;
    if (state.meta[field] !== undefined) el.value = state.meta[field];
    el.addEventListener('input', (e) => {
      state.meta[field] = e.target.value;
      updateMetaSummary();
      saveState();
    });
  });

  // Timer controls
  document.getElementById('btn-timer-toggle').addEventListener('click', toggleTimer);
  document.getElementById('btn-timer-reset').addEventListener('click', resetTimer);

  // Pass / Fail buttons
  document.getElementById('btn-pass').addEventListener('click', () => setResult('PASS'));
  document.getElementById('btn-fail').addEventListener('click', () => setResult('FAIL'));

  // New Sheet
  document.getElementById('btn-new').addEventListener('click', () => {
    if (confirm('Start a fresh score sheet? Current unsaved changes will be cleared.')) {
      stopTimer();
      const keepProctor = state.meta.proctor || '';
      const keepFacility = state.meta.facility || '';
      state = defaultState();
      state.meta.proctor = keepProctor;
      state.meta.facility = keepFacility;
      saveState();
      META_FIELDS.forEach((f) => {
        const el = document.getElementById(`f-${f}`);
        if (el) el.value = state.meta[f] || '';
      });
      document.getElementById('level-select').value = state.levelId;
      render();
    }
  });

  // Modal controls
  document.getElementById('btn-menu').addEventListener('click', () => {
    renderHistory();
    document.getElementById('modal').classList.remove('hidden');
  });
  document.getElementById('btn-close-modal').addEventListener('click', () => {
    document.getElementById('modal').classList.add('hidden');
  });
  document.getElementById('btn-save-snapshot').addEventListener('click', saveToHistory);
  document.getElementById('btn-export-csv').addEventListener('click', exportCSV);
  document.getElementById('btn-export-json').addEventListener('click', exportJSON);
  document.getElementById('btn-print').addEventListener('click', () => {
    document.getElementById('modal').classList.add('hidden');
    window.print();
  });

  render();
}

function updateMetaSummary() {
  const name = [state.meta.firstName, state.meta.lastName].filter(Boolean).join(' ');
  const drone = [state.meta.make, state.meta.model].filter(Boolean).join(' ');
  const parts = [name || 'Pilot Details', drone].filter(Boolean);
  document.getElementById('meta-summary').textContent = parts.join(' • ');
}

function render() {
  updateMetaSummary();
  renderTabs();
  renderTestBanner();
  renderRows();
  updateTotals();
}

function renderTabs() {
  const sheet = getSheet();
  const container = document.getElementById('test-tabs');
  container.innerHTML = '';
  sheet.tests.forEach((t, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tab-btn ${idx === state.activeTestIdx ? 'active' : ''}`;
    btn.textContent = t.name;
    btn.addEventListener('click', () => {
      stopTimer();
      state.activeTestIdx = idx;
      saveState();
      render();
    });
    container.appendChild(btn);
  });
}

function renderTestBanner() {
  const test = getTest();
  document.getElementById('test-title').textContent = test.name;
  document.getElementById('test-note').textContent = test.note;
  updateTimerDisplay();
}

function renderRows() {
  const sheet = getSheet();
  const test = getTest();
  const container = document.getElementById('rows-container');
  container.innerHTML = '';

  const testScores = state.scores[test.id] || {};

  test.rows.forEach((row) => {
    const rowData = testScores[row.step] || {};
    const card = document.createElement('div');
    card.className = 'row-card';

    // Top header
    const top = document.createElement('div');
    top.className = 'row-top';
    top.innerHTML = `
      <div>
        <div class="row-step">STEP ${row.step}</div>
        <div class="row-label">${row.label}</div>
      </div>
      <div class="bucket-badge">${row.bucket}</div>
    `;
    card.appendChild(top);

    // Alignment section
    const alignLabel = document.createElement('div');
    alignLabel.className = 'score-section-label';
    alignLabel.textContent = 'Alignment';
    card.appendChild(alignLabel);

    const btnGroup = document.createElement('div');
    btnGroup.className = 'btn-group';

    if (sheet.id === 'level1') {
      // Level 1 has 1pt per bucket (either 1 or 2 buckets per step)
      const selectedArr = Array.isArray(rowData.align) ? rowData.align : [];
      row.points.forEach((pt, i) => {
        const lbl = row.labels ? row.labels[i] : row.bucket;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `score-btn ${selectedArr[i] ? 'selected-5' : ''}`;
        btn.textContent = `${lbl} (+${pt})`;
        btn.addEventListener('click', () => {
          const cur = getRowScore(test.id, row.step);
          const arr = Array.isArray(cur.align) ? [...cur.align] : [];
          arr[i] = !arr[i];
          cur.align = arr;
          saveState();
          renderRows();
          updateTotals();
        });
        btnGroup.appendChild(btn);
      });
    } else {
      // Level 2 & 3: 5 pts (Unbroken), 1 pt (Broken), 0 pts (Miss)
      [5, 1, 0].forEach((val) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isSel = rowData.align === val;
        btn.className = `score-btn ${isSel ? `selected-${val}` : ''}`;
        btn.textContent = val === 5 ? '5 pts' : val === 1 ? '1 pt' : '0';
        btn.addEventListener('click', () => {
          const cur = getRowScore(test.id, row.step);
          cur.align = cur.align === val ? undefined : val;
          saveState();
          renderRows();
          updateTotals();
        });
        btnGroup.appendChild(btn);
      });
    }
    card.appendChild(btnGroup);

    // Acuity section (Level 3 only)
    if (sheet.hasAcuity && row.gaps) {
      const acWrap = document.createElement('div');
      acWrap.className = 'acuity-wrap';
      const acLabel = document.createElement('div');
      acLabel.className = 'score-section-label';
      acLabel.textContent = 'Acuity Gaps (1 pt each)';
      acWrap.appendChild(acLabel);

      const gapGroup = document.createElement('div');
      gapGroup.className = 'btn-group';
      const selGaps = Array.isArray(rowData.gaps) ? rowData.gaps : [];

      row.gaps.forEach((g, idx) => {
        const gBtn = document.createElement('button');
        gBtn.type = 'button';
        gBtn.className = `gap-btn ${selGaps[idx] ? 'selected' : ''}`;
        gBtn.textContent = g;
        gBtn.addEventListener('click', () => {
          const cur = getRowScore(test.id, row.step);
          const arr = Array.isArray(cur.gaps) ? [...cur.gaps] : [];
          arr[idx] = !arr[idx];
          cur.gaps = arr;
          saveState();
          renderRows();
          updateTotals();
        });
        gapGroup.appendChild(gBtn);
      });
      acWrap.appendChild(gapGroup);
      card.appendChild(acWrap);
    }

    container.appendChild(card);
  });
}

function getRowScore(testId, step) {
  if (!state.scores[testId]) state.scores[testId] = {};
  if (!state.scores[testId][step]) state.scores[testId][step] = {};
  return state.scores[testId][step];
}

function calcTestTotals(sheet, test) {
  const testScores = state.scores[test.id] || {};
  let align = 0;
  let acuity = 0;
  test.rows.forEach((row) => {
    const r = testScores[row.step];
    if (!r) return;
    if (sheet.id === 'level1') {
      if (Array.isArray(r.align)) {
        r.align.forEach((checked, i) => {
          if (checked) align += row.points[i] || 0;
        });
      }
    } else {
      if (typeof r.align === 'number') align += r.align;
    }
    if (sheet.hasAcuity && Array.isArray(r.gaps)) {
      r.gaps.forEach((checked) => {
        if (checked) acuity += 1;
      });
    }
  });
  return { align, acuity };
}

function updateTotals() {
  const sheet = getSheet();
  const test = getTest();
  const { align, acuity } = calcTestTotals(sheet, test);

  document.getElementById('total-align').textContent = `${align} / ${test.maxAlign}`;
  const acPill = document.getElementById('acuity-pill');
  if (sheet.hasAcuity) {
    acPill.classList.remove('hidden');
    document.getElementById('total-acuity').textContent = `${acuity} / ${test.maxAcuity}`;
  } else {
    acPill.classList.add('hidden');
  }

  const res = state.results[test.id];
  document.getElementById('btn-pass').classList.toggle('active', res === 'PASS');
  document.getElementById('btn-fail').classList.toggle('active', res === 'FAIL');
}

function setResult(val) {
  const test = getTest();
  state.results[test.id] = state.results[test.id] === val ? null : val;
  saveState();
  updateTotals();
}

// Timer functions
function updateTimerDisplay() {
  const test = getTest();
  const secs = state.timers[test.id] || 0;
  const m = String(Math.floor(secs / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  document.getElementById('timer-display').textContent = `${m}:${s}`;
  const btn = document.getElementById('btn-timer-toggle');
  btn.textContent = timerInterval ? 'Pause' : 'Start';
  btn.className = `btn-sm ${timerInterval ? 'btn-stop' : 'btn-start'}`;
}

function toggleTimer() {
  if (timerInterval) {
    stopTimer();
  } else {
    const test = getTest();
    timerInterval = setInterval(() => {
      state.timers[test.id] = (state.timers[test.id] || 0) + 1;
      saveState();
      updateTimerDisplay();
    }, 1000);
    updateTimerDisplay();
  }
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
    updateTimerDisplay();
  }
}

function resetTimer() {
  stopTimer();
  const test = getTest();
  state.timers[test.id] = 0;
  saveState();
  updateTimerDisplay();
}

// History & Export
function saveToHistory() {
  const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
  const snapshot = {
    id: Date.now(),
    savedAt: new Date().toLocaleString(),
    data: JSON.parse(JSON.stringify(state))
  };
  history.unshift(snapshot);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 50)));
  renderHistory();
}

function renderHistory() {
  const list = document.getElementById('saved-list');
  const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
  if (!history.length) {
    list.innerHTML = '<p style="font-size:13px;color:var(--muted);">No saved sheets yet.</p>';
    return;
  }
  list.innerHTML = '';
  history.forEach((item) => {
    const sheet = NIST_SHEETS[item.data.levelId] || NIST_SHEETS.level1;
    const pilot = [item.data.meta.firstName, item.data.meta.lastName].filter(Boolean).join(' ') || 'Unnamed Pilot';
    const div = document.createElement('div');
    div.className = 'saved-item';
    div.innerHTML = `
      <div class="saved-item-info">
        <strong>${pilot} — ${sheet.title}</strong>
        <span>${item.savedAt}</span>
      </div>
      <button class="btn-sm btn-start" type="button">Load</button>
    `;
    div.querySelector('button').addEventListener('click', () => {
      stopTimer();
      state = item.data;
      saveState();
      META_FIELDS.forEach((f) => {
        const el = document.getElementById(`f-${f}`);
        if (el) el.value = state.meta[f] || '';
      });
      document.getElementById('level-select').value = state.levelId;
      document.getElementById('modal').classList.add('hidden');
      render();
    });
    list.appendChild(div);
  });
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportJSON() {
  const pilot = (state.meta.lastName || 'pilot').toLowerCase().replace(/\s+/g, '_');
  downloadFile(`nist_${state.levelId}_${pilot}.json`, JSON.stringify(state, null, 2), 'application/json');
}

function exportCSV() {
  const sheet = getSheet();
  const pilot = [state.meta.firstName, state.meta.lastName].filter(Boolean).join(' ');
  const lines = [
    ['Level', 'Test', 'Pilot', 'Org', 'Drone', 'Time(s)', 'Alignment', 'MaxAlign', 'Acuity', 'MaxAcuity', 'Result'].join(',')
  ];
  sheet.tests.forEach((t) => {
    const { align, acuity } = calcTestTotals(sheet, t);
    const secs = state.timers[t.id] || 0;
    const res = state.results[t.id] || '';
    const drone = [state.meta.make, state.meta.model].filter(Boolean).join(' ');
    lines.push([
      `"${sheet.title}"`,
      `"${t.name}"`,
      `"${pilot}"`,
      `"${state.meta.org || ''}"`,
      `"${drone}"`,
      secs,
      align,
      t.maxAlign,
      sheet.hasAcuity ? acuity : '',
      sheet.hasAcuity ? t.maxAcuity : '',
      res
    ].join(','));
  });
  const slug = (state.meta.lastName || 'pilot').toLowerCase().replace(/\s+/g, '_');
  downloadFile(`nist_${state.levelId}_${slug}.csv`, lines.join('\n'), 'text/csv');
}

document.addEventListener('DOMContentLoaded', init);
