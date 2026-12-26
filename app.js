const STORAGE_KEY = 'nist_mobile_current_v1';
const HISTORY_KEY = 'nist_mobile_history_v1';
const WEBHOOK_KEY = 'nist_mobile_webhook_v1';
const DEFAULT_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbwMXk8_jH2RZToO-rcylgjGXgzA4cuhfVhFF3L2QUWZT1tzS7HKTJomQMkRhEdY_Po/exec';

const META_FIELDS = [
  'lastName', 'firstName', 'org', 'make', 'model',
  'facility', 'date', 'team', 'proctor',
  'bucket', 'spacing', 'visibility', 'view', 'windAvg', 'windGust'
];

const I18N = {
  en: {
    appTitle: 'NIST Drone Score Sheet',
    langBtn: '繁中',
    newBtn: '+ New',
    menuBtn: 'Save / Sheet',
    acuityBtn: '+ Acuity',
    metaSummary: 'Pilot & Environment Details',
    lastName: 'Pilot Last Name',
    firstName: 'Pilot First Name',
    org: 'Pilot Organization',
    make: 'Drone Make',
    model: 'Drone Model',
    facility: 'Facility Location',
    date: 'Date',
    team: 'Team #',
    proctor: 'Proctor Name',
    bucket: 'Bucket Diam.',
    spacing: 'Lane Spacing (S)',
    visibility: 'Visibility',
    view: 'Pilot View',
    windAvg: 'Wind Avg (MPH)',
    windGust: 'Wind Gusts (MPH)',
    alignment: 'Alignment',
    acuity: 'Acuity',
    acuityGaps: 'Acuity Gaps (1 pt each)',
    start: 'Start',
    pause: 'Pause',
    reset: 'Reset',
    pass: 'PASS',
    fail: 'FAIL',
    modalTitle: 'Saved Flights & Google Sheet',
    savedHistory: 'SAVED HISTORY (THIS PHONE)',
    saveSheet: 'Save Flight to Google Sheet',
    savePhone: 'Save to Phone History',
    exportCsv: 'Export CSV',
    exportJson: 'Export JSON',
    printPdf: 'Print / Save PDF'
  },
  zh: {
    appTitle: 'NIST 無人機評分表',
    langBtn: 'EN',
    newBtn: '+ 新增',
    menuBtn: '儲存 / 試算表',
    acuityBtn: '+ 視力辨識',
    metaSummary: '飛手與環境資料',
    lastName: '飛手姓氏',
    firstName: '飛手名字',
    org: '所屬機構 / 團隊',
    make: '無人機品牌',
    model: '無人機型號',
    facility: '場地位置',
    date: '日期',
    team: '隊伍編號',
    proctor: '監考官姓名',
    bucket: '桶直徑',
    spacing: '航道間距 (S)',
    visibility: '能見度',
    view: '飛手視角',
    windAvg: '平均風速 (MPH)',
    windGust: '陣風風速 (MPH)',
    alignment: '對準度 (Alignment)',
    acuity: '視力辨識 (Acuity)',
    acuityGaps: '缺口方向辨識 (每項 1 分)',
    start: '開始',
    pause: '暫停',
    reset: '重設',
    pass: '及格 PASS',
    fail: '不及格 FAIL',
    modalTitle: '已儲存飛行與 Google 試算表',
    savedHistory: '本機儲存紀錄',
    saveSheet: '儲存飛行至 Google 試算表',
    savePhone: '儲存至本機紀錄',
    exportCsv: '匯出 CSV',
    exportJson: '匯出 JSON',
    printPdf: '列印 / 儲存 PDF'
  }
};

let state = loadState();
let timerInterval = null;

function defaultState() {
  return {
    lang: 'en',
    levelId: 'level1',
    activeTestIdx: 0,
    forceAcuity: false,
    meta: {
      date: new Date().toISOString().slice(0, 10),
      bucket: '8 IN (20 CM)',
      spacing: '10 FT (3 M)',
      visibility: 'LIGHTED 300+ LUX',
      view: 'LINE OF SIGHT'
    },
    scores: {},
    timers: {},
    results: {}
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

function t(key) {
  return (I18N[state.lang] && I18N[state.lang][key]) || I18N.en[key] || key;
}

function getSheet() {
  return NIST_SHEETS[state.levelId] || NIST_SHEETS.level1;
}

function getTest() {
  const sheet = getSheet();
  if (state.activeTestIdx >= sheet.tests.length) state.activeTestIdx = 0;
  return sheet.tests[state.activeTestIdx];
}

function isAcuityEnabled() {
  return getSheet().hasAcuity || state.forceAcuity;
}

function init() {
  const levelSelect = document.getElementById('level-select');
  levelSelect.value = state.levelId;
  levelSelect.addEventListener('change', (e) => {
    stopTimer();
    state.levelId = e.target.value;
    state.activeTestIdx = 0;
    saveState();
    render();
  });

  document.getElementById('btn-lang').addEventListener('click', () => {
    state.lang = state.lang === 'en' ? 'zh' : 'en';
    saveState();
    render();
  });

  document.getElementById('btn-acuity-toggle').addEventListener('click', () => {
    state.forceAcuity = !state.forceAcuity;
    saveState();
    render();
  });

  document.getElementById('meta-toggle').addEventListener('click', () => {
    const body = document.getElementById('meta-body');
    const arrow = document.getElementById('meta-arrow');
    const isHidden = body.classList.toggle('hidden');
    arrow.textContent = isHidden ? '▼' : '▲';
  });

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

  const webhookEl = document.getElementById('f-webhook');
  webhookEl.value = localStorage.getItem(WEBHOOK_KEY) || DEFAULT_WEBHOOK_URL;
  webhookEl.addEventListener('input', (e) => {
    localStorage.setItem(WEBHOOK_KEY, e.target.value.trim());
  });

  document.getElementById('btn-timer-toggle').addEventListener('click', toggleTimer);
  document.getElementById('btn-timer-reset').addEventListener('click', resetTimer);
  document.getElementById('btn-pass').addEventListener('click', () => setResult('PASS'));
  document.getElementById('btn-fail').addEventListener('click', () => setResult('FAIL'));

  document.getElementById('btn-new').addEventListener('click', () => {
    const msg = state.lang === 'zh'
      ? '確定要開新評分表？目前未儲存的資料將會清除。'
      : 'Start a fresh score sheet? Current unsaved changes will be cleared.';
    if (confirm(msg)) {
      stopTimer();
      const keepProctor = state.meta.proctor || '';
      const keepFacility = state.meta.facility || '';
      const keepLang = state.lang;
      state = defaultState();
      state.lang = keepLang;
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

  document.getElementById('btn-menu').addEventListener('click', () => {
    renderHistory();
    document.getElementById('sync-status').textContent = '';
    document.getElementById('modal').classList.remove('hidden');
  });
  document.getElementById('btn-close-modal').addEventListener('click', () => {
    document.getElementById('modal').classList.add('hidden');
  });
  document.getElementById('btn-save-sheet').addEventListener('click', saveToGoogleSheet);
  document.getElementById('btn-save-snapshot').addEventListener('click', saveToHistory);
  document.getElementById('btn-export-csv').addEventListener('click', exportCSV);
  document.getElementById('btn-export-json').addEventListener('click', exportJSON);
  document.getElementById('btn-print').addEventListener('click', () => {
    document.getElementById('modal').classList.add('hidden');
    window.print();
  });

  render();
}

function applyTranslations() {
  document.getElementById('app-title').textContent = t('appTitle');
  document.getElementById('btn-lang').textContent = t('langBtn');
  document.getElementById('btn-new').textContent = t('newBtn');
  document.getElementById('btn-menu').textContent = t('menuBtn');
  document.getElementById('btn-acuity-toggle').textContent = t('acuityBtn');
  document.getElementById('btn-timer-reset').textContent = t('reset');
  document.getElementById('btn-pass').textContent = t('pass');
  document.getElementById('btn-fail').textContent = t('fail');
  document.getElementById('btn-save-sheet').textContent = t('saveSheet');
  document.getElementById('btn-save-snapshot').textContent = t('savePhone');
  document.getElementById('btn-export-csv').textContent = t('exportCsv');
  document.getElementById('btn-export-json').textContent = t('exportJson');
  document.getElementById('btn-print').textContent = t('printPdf');

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });
}

function updateMetaSummary() {
  const name = [state.meta.firstName, state.meta.lastName].filter(Boolean).join(' ');
  const drone = [state.meta.make, state.meta.model].filter(Boolean).join(' ');
  const parts = [name || t('metaSummary'), drone].filter(Boolean);
  document.getElementById('meta-summary').textContent = parts.join(' • ');
}

function render() {
  applyTranslations();
  updateMetaSummary();
  const acBtn = document.getElementById('btn-acuity-toggle');
  acBtn.classList.toggle('active', isAcuityEnabled());
  renderTabs();
  renderTestBanner();
  renderRows();
  updateTotals();
}

function renderTabs() {
  const sheet = getSheet();
  const container = document.getElementById('test-tabs');
  container.innerHTML = '';
  sheet.tests.forEach((tItem, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tab-btn ${idx === state.activeTestIdx ? 'active' : ''}`;
    btn.textContent = tItem.name;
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
  const showAcuity = isAcuityEnabled();
  const defaultGaps = ['T', 'TR', 'R', 'BR', 'B', 'BL', 'L', 'TL'];

  test.rows.forEach((row) => {
    const rowData = testScores[row.step] || {};
    const card = document.createElement('div');
    card.className = 'row-card';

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

    const alignLabel = document.createElement('div');
    alignLabel.className = 'score-section-label';
    alignLabel.textContent = t('alignment');
    card.appendChild(alignLabel);

    const btnGroup = document.createElement('div');
    btnGroup.className = 'btn-group';

    if (sheet.id === 'level1') {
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

    if (showAcuity) {
      const gapsList = row.gaps || defaultGaps;
      const acWrap = document.createElement('div');
      acWrap.className = 'acuity-wrap';
      const acLabel = document.createElement('div');
      acLabel.className = 'score-section-label';
      acLabel.textContent = t('acuityGaps');
      acWrap.appendChild(acLabel);

      const gapGroup = document.createElement('div');
      gapGroup.className = 'btn-group';
      const selGaps = Array.isArray(rowData.gaps) ? rowData.gaps : [];

      gapsList.forEach((g, idx) => {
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
    if (Array.isArray(r.gaps)) {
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
  if (isAcuityEnabled()) {
    acPill.classList.remove('hidden');
    const maxAc = test.maxAcuity || test.rows.length * 5;
    document.getElementById('total-acuity').textContent = `${acuity} / ${maxAc}`;
  } else {
    acPill.classList.add('hidden');
  }

  const res = state.results[test.id];
  document.getElementById('btn-pass').classList.toggle('active', res === 'PASS');
  document.getElementById('btn-fail').classList.toggle('active', res === 'FAIL');
}

function setResult(val) {
  stopTimer();
  const test = getTest();
  state.results[test.id] = state.results[test.id] === val ? null : val;
  saveState();
  updateTotals();
}

function updateTimerDisplay() {
  const test = getTest();
  const secs = state.timers[test.id] || 0;
  const m = String(Math.floor(secs / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  document.getElementById('timer-display').textContent = `${m}:${s}`;
  const btn = document.getElementById('btn-timer-toggle');
  btn.textContent = timerInterval ? t('pause') : t('start');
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

async function saveToGoogleSheet() {
  const statusEl = document.getElementById('sync-status');
  const webhook = (localStorage.getItem(WEBHOOK_KEY) || DEFAULT_WEBHOOK_URL).trim();
  const sheet = getSheet();
  const test = getTest();
  const { align, acuity } = calcTestTotals(sheet, test);
  const pilot = [state.meta.firstName, state.meta.lastName].filter(Boolean).join(' ') || 'Unnamed Pilot';
  const drone = [state.meta.make, state.meta.model].filter(Boolean).join(' ');

  const payload = {
    timestamp: new Date().toISOString(),
    level: sheet.title,
    test: test.name,
    pilot,
    org: state.meta.org || '',
    drone,
    facility: state.meta.facility || '',
    date: state.meta.date || '',
    team: state.meta.team || '',
    proctor: state.meta.proctor || '',
    timeSeconds: state.timers[test.id] || 0,
    align,
    maxAlign: test.maxAlign,
    acuity: isAcuityEnabled() ? acuity : '',
    maxAcuity: isAcuityEnabled() ? (test.maxAcuity || test.rows.length * 5) : '',
    result: state.results[test.id] || ''
  };

  saveToHistory();

  if (!webhook) {
    statusEl.textContent = state.lang === 'zh'
      ? '已儲存至本機！若要自動同步至 Google 試算表，請貼上 Apps Script Webhook 網址或使用「匯出 CSV」。'
      : 'Saved to phone! To auto-sync to Google Sheet, paste your Apps Script Webhook URL above or use Export CSV.';
    return;
  }

  statusEl.textContent = state.lang === 'zh' ? '正在傳送至 Google 試算表...' : 'Sending to Google Sheet...';
  try {
    await fetch(webhook, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    statusEl.textContent = state.lang === 'zh' ? '✓ 已傳送至 Google 試算表！' : '✓ Sent to Google Sheet!';
  } catch (err) {
    statusEl.textContent = 'Sync failed: ' + err.message;
  }
}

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
  sheet.tests.forEach((tItem) => {
    const { align, acuity } = calcTestTotals(sheet, tItem);
    const secs = state.timers[tItem.id] || 0;
    const res = state.results[tItem.id] || '';
    const drone = [state.meta.make, state.meta.model].filter(Boolean).join(' ');
    lines.push([
      `"${sheet.title}"`,
      `"${tItem.name}"`,
      `"${pilot}"`,
      `"${state.meta.org || ''}"`,
      `"${drone}"`,
      secs,
      align,
      tItem.maxAlign,
      isAcuityEnabled() ? acuity : '',
      isAcuityEnabled() ? (tItem.maxAcuity || tItem.rows.length * 5) : '',
      res
    ].join(','));
  });
  const slug = (state.meta.lastName || 'pilot').toLowerCase().replace(/\s+/g, '_');
  downloadFile(`nist_${state.levelId}_${slug}.csv`, lines.join('\n'), 'text/csv');
}

document.addEventListener('DOMContentLoaded', init);
