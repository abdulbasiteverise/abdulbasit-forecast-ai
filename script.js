/* ═══════════════════════════════════════════════════════════
   ForecastIQ — WFM Decision Intelligence Platform
   All calculations run in browser. No backend required.
   Built by Abdul Basit — WFM & Forecasting Specialist
═══════════════════════════════════════════════════════════ */

"use strict";

/* ───────────────────────────────────────────────────────
   STATE
─────────────────────────────────────────────────────── */
const STATE = {
  rows: [],
  lastResult: null,
  rowCounter: 0,
};

const DEFAULT_ROWS = [
  { fVol:1100, aVol:1050, fAHT:310, aAHT:305 },
  { fVol:1200, aVol:1150, fAHT:315, aAHT:312 },
  { fVol:980,  aVol:1020, fAHT:300, aAHT:310 },
  { fVol:1050, aVol:1000, fAHT:308, aAHT:302 },
  { fVol:1300, aVol:1250, fAHT:320, aAHT:325 },
  { fVol:1150, aVol:1180, fAHT:312, aAHT:308 },
  { fVol:1080, aVol:1060, fAHT:305, aAHT:300 },
  { fVol:1220, aVol:1200, fAHT:318, aAHT:315 },
];

/* ───────────────────────────────────────────────────────
   DOM HELPERS
─────────────────────────────────────────────────────── */
const $  = id => document.getElementById(id);
const $$ = sel => document.querySelectorAll(sel);

/* ───────────────────────────────────────────────────────
   INIT
─────────────────────────────────────────────────────── */
document.addEventListener("DOMContentLoaded", () => {
  initDefaultRows();
  renderTable();
  bindControls();
  buildLearningAccordion();
  initTooltips();
  initNavHighlight();
  initThemeToggle();
  runCalculations();
});

function initDefaultRows() {
  STATE.rows = DEFAULT_ROWS.map((r, i) => ({
    id: ++STATE.rowCounter,
    week: `W${String(i+1).padStart(2,"0")}`,
    fVol: r.fVol, aVol: r.aVol,
    fAHT: r.fAHT, aAHT: r.aAHT,
    include: true,
  }));
}

/* ───────────────────────────────────────────────────────
   TABLE RENDER
─────────────────────────────────────────────────────── */
function renderTable() {
  const tbody = $("dataBody");
  tbody.innerHTML = "";

  STATE.rows.forEach(row => {
    const tr = document.createElement("tr");
    tr.id = `row-${row.id}`;
    tr.innerHTML = `
      <td><span class="week-label">${esc(row.week)}</span></td>
      <td><input type="number" class="cell-fvol" data-id="${row.id}" value="${row.fVol}" min="0" /></td>
      <td><input type="number" class="cell-avol" data-id="${row.id}" value="${row.aVol}" min="0" /></td>
      <td><input type="number" class="cell-faht" data-id="${row.id}" value="${row.fAHT}" min="0" /></td>
      <td><input type="number" class="cell-aaht" data-id="${row.id}" value="${row.aAHT}" min="0" /></td>
      <td><input type="checkbox" class="cell-inc" data-id="${row.id}" ${row.include ? "checked" : ""} /></td>
      <td><button class="btn-row-del" data-id="${row.id}" title="Remove">✕</button></td>
    `;
    tbody.appendChild(tr);
  });

  // Update slider max
  const ns = $("nWeeks");
  ns.max = Math.max(2, STATE.rows.length);
  if (+ns.value > STATE.rows.length) ns.value = STATE.rows.length;
  $("nWeeksVal").textContent = ns.value;

  bindTableEvents();
}

function bindTableEvents() {
  $("dataBody").querySelectorAll("input[type='number']").forEach(inp => {
    inp.addEventListener("change", e => {
      const id  = +e.target.dataset.id;
      const row = STATE.rows.find(r => r.id === id);
      if (!row) return;
      const map = { "cell-fvol":"fVol","cell-avol":"aVol","cell-faht":"fAHT","cell-aaht":"aAHT" };
      const cls = e.target.className.split(" ")[0];
      row[map[cls]] = +e.target.value || 0;
      debouncedRun();
    });
  });

  $("dataBody").querySelectorAll("input[type='checkbox']").forEach(cb => {
    cb.addEventListener("change", e => {
      const row = STATE.rows.find(r => r.id === +e.target.dataset.id);
      if (row) { row.include = e.target.checked; debouncedRun(); }
    });
  });

  $("dataBody").querySelectorAll(".btn-row-del").forEach(btn => {
    btn.addEventListener("click", e => {
      const id = +e.target.closest(".btn-row-del").dataset.id;
      STATE.rows = STATE.rows.filter(r => r.id !== id);
      renderTable();
      debouncedRun();
    });
  });
}

/* ───────────────────────────────────────────────────────
   CONTROL BINDINGS
─────────────────────────────────────────────────────── */
function bindControls() {
  // Add row
  $("addRowBtn").addEventListener("click", () => {
    STATE.rowCounter++;
    const n = STATE.rows.length + 1;
    STATE.rows.push({
      id: STATE.rowCounter,
      week: `W${String(n).padStart(2,"0")}`,
      fVol:0, aVol:0, fAHT:0, aAHT:0, include: true
    });
    renderTable();
  });

  // Clear all
  $("clearDataBtn").addEventListener("click", () => {
    if (confirm("Clear all data rows?")) {
      STATE.rows = [];
      STATE.rowCounter = 0;
      renderTable();
      runCalculations();
    }
  });

  // Sliders
  $("nWeeks").addEventListener("input", e => {
    $("nWeeksVal").textContent = e.target.value;
    debouncedRun();
  });

  $("volAdj").addEventListener("input", e => {
    const v = +e.target.value;
    const el = $("volAdjVal");
    el.textContent = v;
    el.className = "slider-val slider-val-bipolar" + (v > 0 ? " positive" : v < 0 ? " negative" : "");
    debouncedRun();
  });

  $("ahtAdj").addEventListener("input", e => {
    const v = +e.target.value;
    const el = $("ahtAdjVal");
    el.textContent = v;
    el.className = "slider-val slider-val-bipolar" + (v > 0 ? " positive" : v < 0 ? " negative" : "");
    debouncedRun();
  });

  // Number inputs
  ["shrinkage","occupancy","workHours","availableFTE","tomorrowVol","tomorrowAHT"].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener("change", debouncedRun);
  });

  // Radio pills
  $$("input[name='biasMode'], input[name='sensitivity']").forEach(r => {
    r.addEventListener("change", () => { syncPills(); debouncedRun(); });
  });

  // Buttons
  $("runBtn").addEventListener("click", runCalculations);
  $("generateEmailBtn").addEventListener("click", generateEmail);
  $("copyEmailBtn").addEventListener("click", copyEmail);

  syncPills();
}

function syncPills() {
  $$(".toggle-pill").forEach(pill => {
    const inp = pill.querySelector("input[type='radio']");
    if (inp) pill.classList.toggle("active", inp.checked);
  });
}

/* ───────────────────────────────────────────────────────
   DEBOUNCE
─────────────────────────────────────────────────────── */
let _dTimer = null;
function debouncedRun() {
  clearTimeout(_dTimer);
  _dTimer = setTimeout(runCalculations, 280);
}

/* ───────────────────────────────────────────────────────
   MAIN CALCULATION ENGINE
─────────────────────────────────────────────────────── */
function runCalculations() {
  const activeRows = STATE.rows.filter(r => r.include && r.aVol > 0 && r.aAHT > 0);
  if (!activeRows.length) { renderEmptyState(); return; }

  const N           = Math.min(+$("nWeeks").value, activeRows.length);
  const biasMode    = document.querySelector("input[name='biasMode']:checked")?.value || "overall";
  const sensitivity = document.querySelector("input[name='sensitivity']:checked")?.value || "balanced";
  const volAdjPct   = +$("volAdj").value / 100;
  const ahtAdjPct   = +$("ahtAdj").value / 100;
  const shrinkage   = +$("shrinkage").value / 100;
  const occupancy   = +$("occupancy").value / 100;
  const workHours   = +$("workHours").value;
  const availFTE    = +$("availableFTE").value;
  const tomorrowVol = +$("tomorrowVol").value || activeRows[activeRows.length-1]?.fVol || 0;
  const tomorrowAHT = +$("tomorrowAHT").value || activeRows[activeRows.length-1]?.fAHT || 0;

  /* Per-row metrics */
  const metrics = activeRows.map(r => {
    const volErr = r.aVol ? (r.fVol - r.aVol) / r.aVol : 0;
    const ahtErr = r.aAHT ? (r.fAHT - r.aAHT) / r.aAHT : 0;
    return { ...r, volErr, ahtErr, absVolErr: Math.abs(volErr), absAhtErr: Math.abs(ahtErr) };
  });

  const mapeVol = mean(metrics.map(m => m.absVolErr)) * 100;
  const mapeAHT = mean(metrics.map(m => m.absAhtErr)) * 100;

  const overallBiasVol = mean(metrics.map(m => m.volErr));
  const overallBiasAHT = mean(metrics.map(m => m.ahtErr));

  const recent = metrics.slice(-N);
  const recentBiasVol = mean(recent.map(m => m.volErr));
  const recentBiasAHT = mean(recent.map(m => m.ahtErr));

  const wbVol = weightedBias(metrics.map(m => m.volErr));
  const wbAHT = weightedBias(metrics.map(m => m.ahtErr));

  let activeBiasVol, activeBiasAHT;
  if (biasMode === "overall")   { activeBiasVol = overallBiasVol; activeBiasAHT = overallBiasAHT; }
  else if (biasMode === "recent"){ activeBiasVol = recentBiasVol;  activeBiasAHT = recentBiasAHT;  }
  else                           { activeBiasVol = wbVol;           activeBiasAHT = wbAHT;           }

  const sensMult = { conservative: 0.5, balanced: 1.0, aggressive: 1.0 }[sensitivity];
  const appliedBiasVol = activeBiasVol * sensMult;
  const appliedBiasAHT = activeBiasAHT * sensMult;

  const driftVol = Math.abs(recentBiasVol - overallBiasVol) > 0.02;
  const driftAHT = Math.abs(recentBiasAHT - overallBiasAHT) > 0.02;
  const lastVolErr = metrics[metrics.length-1]?.volErr || 0;
  const alreadyCorrectedVol = Math.abs(lastVolErr) <= 0.01;

  const confidence = calcConfidence(mapeVol, overallBiasVol, metrics.map(m => m.volErr));

  const adjVolOverall  = tomorrowVol / (1 + overallBiasVol);
  const adjVolRecent   = tomorrowVol / (1 + recentBiasVol);
  const adjVolWeighted = tomorrowVol / (1 + wbVol);
  const adjVolApplied  = tomorrowVol / (1 + appliedBiasVol);

  const adjAHTOverall  = tomorrowAHT / (1 + overallBiasAHT);
  const adjAHTRecent   = tomorrowAHT / (1 + recentBiasAHT);
  const adjAHTWeighted = tomorrowAHT / (1 + wbAHT);
  const adjAHTApplied  = tomorrowAHT / (1 + appliedBiasAHT);

  const scenarioVol = adjVolApplied * (1 + volAdjPct);
  const scenarioAHT = adjAHTApplied * (1 + ahtAdjPct);

  const calcFTE = (vol, aht) => {
    const workloadHrs = (vol * aht) / 3600;
    return Math.ceil((workloadHrs / (workHours * occupancy * (1 - shrinkage))) * 10) / 10;
  };

  const fteOriginal = calcFTE(tomorrowVol, tomorrowAHT);
  const fteAdjusted = calcFTE(adjVolApplied, adjAHTApplied);
  const fteScenario = calcFTE(scenarioVol, scenarioAHT);
  const fteDelta    = fteAdjusted - fteOriginal;

  const capGap    = availFTE - fteAdjusted;
  const capGapPct = availFTE ? (capGap / availFTE) * 100 : 0;
  const capStatus = capGap < -5 ? "Understaffed" : capGap > 5 ? "Overstaffed" : "Optimal";

  const slaEst = estimateSLA(adjVolApplied, adjAHTApplied, fteAdjusted, occupancy);
  const slaSim = estimateSLA(scenarioVol, scenarioAHT, fteScenario, occupancy);

  const pattern = detectPattern(activeRows);
  const verdict = smartVerdict(alreadyCorrectedVol, driftVol, activeBiasVol, sensitivity);

  STATE.lastResult = {
    metrics, mapeVol, mapeAHT,
    overallBiasVol, overallBiasAHT,
    recentBiasVol, recentBiasAHT,
    wbVol, wbAHT,
    activeBiasVol, activeBiasAHT,
    driftVol, driftAHT, alreadyCorrectedVol,
    confidence,
    tomorrowVol, tomorrowAHT,
    adjVolApplied, adjAHTApplied,
    adjVolOverall, adjVolRecent, adjVolWeighted,
    adjAHTOverall, adjAHTRecent, adjAHTWeighted,
    scenarioVol, scenarioAHT,
    fteOriginal, fteAdjusted, fteScenario, fteDelta,
    availFTE, capGap, capGapPct, capStatus,
    slaEst, slaSim,
    pattern, verdict,
    biasMode, sensitivity,
    volAdjPct, ahtAdjPct, N,
    activeRows, shrinkage, occupancy, workHours,
  };

  renderHeroKPIs();
  renderMetricsTable();
  renderOutputPanel();
  renderInsights();
  renderCapacity();
  renderSimulator();
  renderTrafficLights();
}

/* ───────────────────────────────────────────────────────
   MATH HELPERS
─────────────────────────────────────────────────────── */
function mean(arr) {
  if (!arr.length) return 0;
  return arr.reduce((s,v) => s+v, 0) / arr.length;
}
function stdDev(arr) {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s,v) => s + (v-m)**2, 0) / arr.length);
}
function weightedBias(arr) {
  if (!arr.length) return 0;
  let ws = 0, vs = 0;
  arr.forEach((v, i) => { const w = i+1; vs += v*w; ws += w; });
  return vs / ws;
}
function calcConfidence(mape, bias, errors) {
  const mapeScore  = Math.max(0, 100 - mape * 4);
  const biasScore  = Math.max(0, 100 - Math.abs(bias) * 500);
  const varScore   = Math.max(0, 100 - stdDev(errors) * 600);
  const trendScore = errors.length >= 3 ? calcTrendStability(errors) : 50;
  return Math.round(mapeScore*0.35 + biasScore*0.3 + varScore*0.2 + trendScore*0.15);
}
function calcTrendStability(arr) {
  const pos = arr.filter(v => v > 0).length;
  const consistency = Math.abs((pos / arr.length) - 0.5) * 2;
  return Math.round((1 - consistency) * 100);
}
function estimateSLA(vol, aht, fte, occ) {
  if (!fte || !vol) return 0;
  const ti = (vol * aht) / (fte * 3600);
  if (ti >= 0.98) return 10;
  return Math.round(Math.max(10, Math.min(99, (1 - ti**3) * 100)));
}
function detectPattern(rows) {
  if (rows.length < 5) return "Insufficient data for pattern detection";
  const vols = rows.map(r => r.fVol);
  const n = vols.length;
  const a = mean(vols.slice(0, Math.floor(n/3)));
  const b = mean(vols.slice(Math.floor(n/3), Math.floor(2*n/3)));
  const c = mean(vols.slice(Math.floor(2*n/3)));
  if (a > b && a > c) return "Front-loaded — higher volume at start of period";
  if (c > a && c > b) return "Back-loaded — volume builds toward end of period";
  if (b > a && b > c) return "Mid-peak — volume peaks in middle of period";
  return "Stable distribution — volume evenly spread";
}
function smartVerdict(alreadyCorrected, hasDrift, activeBias, sensitivity) {
  if (alreadyCorrected) return { label:"✅ Already Corrected",   text:"Latest forecast error is within ±1%. Minimal adjustment needed.", action:"Reduce or skip adjustment.",                               color:"green"  };
  if (hasDrift)          return { label:"📉 Trend Drift Detected", text:"Recent bias differs significantly from overall. Model may be misaligned.", action:"Prioritize recent or weighted bias mode.",              color:"yellow" };
  if (Math.abs(activeBias) > 0.05) return { label:"⚠️ Significant Bias",  text:`${pct(activeBias*100)} consistent bias detected. Correction recommended.`, action:"Apply adjustment. Consider Aggressive sensitivity.", color:"red"    };
  return { label:"📊 Stable Bias", text:"Bias is consistent and within acceptable range.", action:"Standard adjustment recommended.", color:"blue" };
}

/* ───────────────────────────────────────────────────────
   RENDER — HERO KPIs
─────────────────────────────────────────────────────── */
function renderHeroKPIs() {
  const r = STATE.lastResult;
  const confLabel = r.confidence >= 70 ? "High" : r.confidence >= 40 ? "Moderate" : "Low";
  const biasDir = r.activeBiasVol > 0 ? "Over-fcst" : r.activeBiasVol < 0 ? "Under-fcst" : "Unbiased";

  animateKPI("kv-confidence", `${r.confidence}%`);
  animateKPI("kv-bias",       pct(r.activeBiasVol * 100));
  animateKPI("kv-fte",        (r.fteDelta >= 0 ? "+" : "") + fmt1(r.fteDelta));
  animateKPI("kv-sla",        r.slaEst + "%");
  animateKPI("kv-mape",       fmt2(r.mapeVol) + "%");
}

function animateKPI(id, val) {
  const el = $(id);
  if (!el) return;
  el.classList.remove("updating");
  void el.offsetWidth;
  el.textContent = val;
  el.classList.add("updating");
  setTimeout(() => el.classList.remove("updating"), 500);
}

/* ───────────────────────────────────────────────────────
   RENDER — TRAFFIC LIGHTS
─────────────────────────────────────────────────────── */
function renderTrafficLights() {
  const r = STATE.lastResult;
  const tl = $("trafficLights");
  tl.style.display = "flex";

  const biasLevel  = tlight(Math.abs(r.activeBiasVol)*100, 2, 5);
  const slaLevel   = r.slaEst >= 80 ? "green" : r.slaEst >= 60 ? "yellow" : "red";
  const staffLevel = r.capStatus === "Understaffed" ? "red" : r.capStatus === "Overstaffed" ? "yellow" : "green";

  setTL("tl-bias",  biasLevel,  "Bias");
  setTL("tl-sla",   slaLevel,   "SLA");
  setTL("tl-staff", staffLevel, "Staff");
}
function setTL(id, level, label) {
  const el = $(id);
  el.textContent = label;
  el.className = `tl-badge tl-${level}`;
}

/* ───────────────────────────────────────────────────────
   RENDER — METRICS TABLE
─────────────────────────────────────────────────────── */
function renderMetricsTable() {
  const r = STATE.lastResult;
  const tbody = $("metricsBody");
  const tfoot = $("metricsFoot");
  tbody.innerHTML = "";
  tfoot.innerHTML = "";

  const allMetrics = STATE.rows.map(row => {
    if (!row.include || !row.aVol || !row.aAHT)
      return { row, excluded: true };
    return {
      row,
      volErr: (row.fVol - row.aVol) / row.aVol,
      ahtErr: (row.fAHT - row.aAHT) / row.aAHT,
      excluded: false,
    };
  });

  allMetrics.forEach(m => {
    const tr = document.createElement("tr");
    if (m.excluded) {
      tr.innerHTML = `<td class="cell-excluded week-label">${esc(m.row.week)}</td><td class="cell-excluded" colspan="4">excluded</td>`;
    } else {
      tr.innerHTML = `
        <td class="week-label">${esc(m.row.week)}</td>
        <td class="${errCls(m.volErr)}">${pct(m.volErr*100)}</td>
        <td>${pct(Math.abs(m.volErr)*100)}</td>
        <td class="${errCls(m.ahtErr)}">${pct(m.ahtErr*100)}</td>
        <td>${pct(Math.abs(m.ahtErr)*100)}</td>
      `;
    }
    tbody.appendChild(tr);
  });

  tfoot.innerHTML = `
    <tr><td>MAPE</td><td colspan="2" class="${errCls(r.overallBiasVol)}">${fmt2(r.mapeVol)}%</td><td colspan="2">${fmt2(r.mapeAHT)}%</td></tr>
    <tr><td>Overall Bias</td><td colspan="2" class="${errCls(r.overallBiasVol)}">${pct(r.overallBiasVol*100)}</td><td colspan="2" class="${errCls(r.overallBiasAHT)}">${pct(r.overallBiasAHT*100)}</td></tr>
    <tr><td>Recent Bias (N=${r.N})</td><td colspan="2" class="${errCls(r.recentBiasVol)}">${pct(r.recentBiasVol*100)}</td><td colspan="2" class="${errCls(r.recentBiasAHT)}">${pct(r.recentBiasAHT*100)}</td></tr>
    <tr><td>Weighted Bias</td><td colspan="2" class="${errCls(r.wbVol)}">${pct(r.wbVol*100)}</td><td colspan="2" class="${errCls(r.wbAHT)}">${pct(r.wbAHT*100)}</td></tr>
  `;
}

/* ───────────────────────────────────────────────────────
   RENDER — OUTPUT PANEL
─────────────────────────────────────────────────────── */
function renderOutputPanel() {
  const r  = STATE.lastResult;
  const og = $("outputGrid");
  og.innerHTML = "";

  /* Verdict banner */
  const banner = document.createElement("div");
  banner.className = `verdict-banner verdict-${r.verdict.color} fade-up`;
  banner.innerHTML = `
    <div class="verdict-icon">${verdictIcon(r.verdict.color)}</div>
    <div>
      <div class="verdict-text">${r.verdict.label}</div>
      <div class="verdict-sub">${r.verdict.text}</div>
      <div class="verdict-action">${r.verdict.action}</div>
    </div>
  `;
  og.appendChild(banner);

  /* Confidence card */
  const confColor = r.confidence >= 70 ? "var(--green)" : r.confidence >= 40 ? "var(--yellow)" : "var(--red)";
  const confCard = mkOC("Forecast Confidence", `${r.confidence}%`, "", "", true);
  confCard.innerHTML += `
    <div class="conf-wrap">
      <div class="conf-bar-bg"><div class="conf-bar-fill" style="width:${r.confidence}%;background:${confColor}"></div></div>
      <div class="conf-row">
        <span class="oc-sub">Based on MAPE, bias &amp; variance</span>
        <span class="pill ${r.confidence>=70?"pill-green":r.confidence>=40?"pill-yellow":"pill-red"}">${r.confidence>=70?"🟢 High":r.confidence>=40?"🟡 Moderate":"🔴 Low"}</span>
      </div>
    </div>
  `;
  og.appendChild(confCard);

  /* Volume section */
  og.appendChild(sectionLabel("Volume Adjustments"));
  og.appendChild(mkOC("Original Forecast Volume",    fmt0(r.tomorrowVol),    "contacts", ""));
  og.appendChild(mkOC("Adjusted Vol (Applied)",       fmt0(r.adjVolApplied),  "contacts", deltaTag(r.adjVolApplied, r.tomorrowVol), true));
  og.appendChild(mkOC("Adj Vol (Overall Bias)",       fmt0(r.adjVolOverall),  "contacts", deltaTag(r.adjVolOverall,  r.tomorrowVol)));
  og.appendChild(mkOC("Adj Vol (Recent Bias)",        fmt0(r.adjVolRecent),   "contacts", deltaTag(r.adjVolRecent,   r.tomorrowVol)));
  og.appendChild(mkOC("Adj Vol (Weighted Bias)",      fmt0(r.adjVolWeighted), "contacts", deltaTag(r.adjVolWeighted, r.tomorrowVol)));

  /* AHT section */
  og.appendChild(sectionLabel("AHT Adjustments"));
  og.appendChild(mkOC("Original Forecast AHT",        fmt1(r.tomorrowAHT),    "seconds", ""));
  og.appendChild(mkOC("Adjusted AHT (Applied)",        fmt1(r.adjAHTApplied),  "seconds", deltaTag(r.adjAHTApplied, r.tomorrowAHT), true));
  og.appendChild(mkOC("Adj AHT (Overall)",             fmt1(r.adjAHTOverall),  "seconds", deltaTag(r.adjAHTOverall,  r.tomorrowAHT)));
  og.appendChild(mkOC("Adj AHT (Recent)",              fmt1(r.adjAHTRecent),   "seconds", deltaTag(r.adjAHTRecent,   r.tomorrowAHT)));
  og.appendChild(mkOC("Adj AHT (Weighted)",            fmt1(r.adjAHTWeighted), "seconds", deltaTag(r.adjAHTWeighted, r.tomorrowAHT)));

  /* Staffing section */
  og.appendChild(sectionLabel("Staffing Impact"));
  og.appendChild(mkOC("FTE Required (Original)",       fmt1(r.fteOriginal),   "agents", ""));
  og.appendChild(mkOC("FTE Required (Adjusted)",       fmt1(r.fteAdjusted),   "agents", "", true));

  const fteDeltaCard = mkOC("Δ FTE Impact", (r.fteDelta>=0?"+":"")+fmt1(r.fteDelta), "agents", "");
  fteDeltaCard.querySelector(".oc-val").style.color = r.fteDelta > 0 ? "var(--red)" : r.fteDelta < 0 ? "var(--green)" : "var(--tx-muted)";
  fteDeltaCard.innerHTML += `<div>${r.fteDelta > 0 ? '<span class="pill pill-red">↑ Understaffed Risk</span>' : r.fteDelta < 0 ? '<span class="pill pill-green">↓ Can Reduce</span>' : '<span class="pill pill-blue">No Change</span>'}</div>`;
  og.appendChild(fteDeltaCard);

  /* SLA card */
  const slaCard = mkOC("Estimated SLA", r.slaEst+"%", "", "");
  const slaColor = r.slaEst >= 80 ? "var(--green)" : r.slaEst >= 60 ? "var(--yellow)" : "var(--red)";
  slaCard.querySelector(".oc-val").style.color = slaColor;
  slaCard.innerHTML += `<div><span class="pill ${r.slaEst>=80?"pill-green":r.slaEst>=60?"pill-yellow":"pill-red"}">${r.slaEst>=80?"🟢 Safe":r.slaEst>=60?"🟡 Watch":"🔴 SLA Risk"}</span></div>`;
  og.appendChild(slaCard);

  /* Scenario section */
  og.appendChild(sectionLabel("Scenario (What-If)"));
  og.appendChild(mkOC("Scenario Volume",  fmt0(r.scenarioVol),  "contacts", deltaTag(r.scenarioVol,  r.tomorrowVol)));
  og.appendChild(mkOC("Scenario AHT",    fmt1(r.scenarioAHT),  "seconds",  deltaTag(r.scenarioAHT,  r.tomorrowAHT)));
  og.appendChild(mkOC("Scenario FTE",    fmt1(r.fteScenario),  "agents",   deltaTag(r.fteScenario,  r.fteOriginal)));
  const slaSC = mkOC("Scenario SLA", r.slaSim+"%", "", "");
  slaSC.querySelector(".oc-val").style.color = r.slaSim >= 80 ? "var(--green)" : r.slaSim >= 60 ? "var(--yellow)" : "var(--red)";
  og.appendChild(slaSC);
}

function mkOC(label, val, sub, deltaHtml, highlight=false) {
  const d = document.createElement("div");
  d.className = "output-card fade-up" + (highlight ? " highlight" : "");
  d.innerHTML = `
    <div class="oc-label">${label}</div>
    <div class="oc-val">${val}</div>
    ${sub        ? `<div class="oc-sub">${sub}</div>`    : ""}
    ${deltaHtml  ? `<div>${deltaHtml}</div>`             : ""}
  `;
  return d;
}

function sectionLabel(text) {
  const d = document.createElement("div");
  d.className = "output-section-label fade-up";
  d.textContent = text;
  return d;
}

function deltaTag(adj, orig) {
  if (!orig) return "";
  const pctD = ((adj - orig) / orig) * 100;
  if (Math.abs(pctD) < 0.1) return `<span class="oc-delta delta-zero">≈ 0%</span>`;
  const cls = pctD > 0 ? "delta-pos" : "delta-neg";
  return `<span class="oc-delta ${cls}">${pctD>0?"+":""}${fmt1(pctD)}%</span>`;
}

function verdictIcon(color) {
  return { green:"✅", yellow:"⚡", red:"⚠️", blue:"📊" }[color] || "📊";
}

/* ───────────────────────────────────────────────────────
   RENDER — INSIGHTS
─────────────────────────────────────────────────────── */
function renderInsights() {
  const r = STATE.lastResult;
  const panel = $("insightsPanel");
  panel.innerHTML = "";

  buildInsights(r).forEach((ins, i) => {
    const card = document.createElement("div");
    card.className = "insight-card fade-up";
    card.style.animationDelay = `${i * 40}ms`;
    card.innerHTML = `
      <div class="insight-icon-wrap">${ins.icon}</div>
      <div class="insight-body">
        <div class="insight-title">${ins.title}</div>
        <div class="insight-text">${ins.text}</div>
        ${ins.action ? `<div class="insight-action">${ins.action}</div>` : ""}
      </div>
    `;
    panel.appendChild(card);
  });
}

function buildInsights(r) {
  const ins = [];

  const biasDir = r.activeBiasVol > 0.02 ? "Over-forecasting" : r.activeBiasVol < -0.02 ? "Under-forecasting" : "Accurate";
  const biasMag = tlight(Math.abs(r.activeBiasVol)*100, 2, 5);
  ins.push({
    icon: biasMag==="red" ? "📉" : biasMag==="yellow" ? "⚡" : "✅",
    title: `Volume Bias: ${biasDir} (${pct(r.activeBiasVol*100)})`,
    text: `${Math.abs(r.activeBiasVol) < 0.02 ? "Forecast accuracy is within acceptable range." : `The forecast is consistently ${biasDir.toLowerCase()} by ${pct(Math.abs(r.activeBiasVol)*100)}.`} MAPE: ${fmt2(r.mapeVol)}%.`,
    action: Math.abs(r.activeBiasVol) < 0.02 ? "Maintain current forecasting approach." : `Apply ${r.sensitivity} adjustment using ${r.biasMode} bias.`,
  });

  const ahtDir = r.activeBiasAHT > 0.02 ? "over-estimated" : r.activeBiasAHT < -0.02 ? "under-estimated" : "accurate";
  ins.push({
    icon: "⏱️",
    title: `AHT Bias: ${pct(r.activeBiasAHT*100)} (${ahtDir})`,
    text: `Handle time is ${ahtDir}. This directly impacts FTE: ${r.activeBiasAHT > 0 ? "agents take longer, requiring more FTE" : "agents are faster, fewer FTE needed"}.`,
    action: Math.abs(r.activeBiasAHT) > 0.03 ? `Root cause: ${r.activeBiasAHT > 0 ? "New hires, complex queries, or process gaps." : "Efficiency improvement or simpler query mix."}` : "AHT is stable. Continue monitoring.",
  });

  if (r.driftVol) {
    ins.push({
      icon: "📡",
      title: "Trend Drift Detected (Volume)",
      text: `Recent bias (${pct(r.recentBiasVol*100)}) diverges from overall bias (${pct(r.overallBiasVol*100)}) by ${pct(Math.abs(r.recentBiasVol-r.overallBiasVol)*100)}. Possible demand shift.`,
      action: "Switch to Recent or Weighted bias mode. Investigate demand drivers.",
    });
  }

  const staffRisk = r.fteDelta > 5 ? "High" : r.fteDelta > 2 ? "Moderate" : "Low";
  ins.push({
    icon: r.fteDelta > 5 ? "🚨" : r.fteDelta > 0 ? "⚠️" : "👥",
    title: `Staffing Risk: ${staffRisk} (ΔFTE ${(r.fteDelta>=0?"+":"")+fmt1(r.fteDelta)})`,
    text: `Adjusted forecast requires ${fmt1(r.fteAdjusted)} FTE vs ${fmt1(r.fteOriginal)} FTE planned. Available: ${r.availFTE}.`,
    action: r.capStatus==="Understaffed" ? `Understaffed by ${fmt1(Math.abs(r.capGap))} FTE. Consider OT or voluntary overtime.` : r.capStatus==="Overstaffed" ? `Overstaffed by ${fmt1(r.capGap)} FTE. Consider VTO or flex scheduling.` : "Staffing is optimal. No action required.",
  });

  ins.push({
    icon: r.slaEst >= 80 ? "📞" : r.slaEst >= 60 ? "⚠️" : "🔴",
    title: `Service Level: ${r.slaEst}% estimated`,
    text: `Based on ${fmt0(r.adjVolApplied)} contacts, ${fmt1(r.adjAHTApplied)}s AHT, ${fmt1(r.fteAdjusted)} FTE. ${r.slaEst < 60 ? "Critically low — immediate intervention needed." : r.slaEst < 80 ? "Monitor closely and prepare contingency." : "SLA target likely to be met."}`,
    action: r.slaEst < 80 ? `Increase FTE by ~${Math.ceil((80-r.slaEst)/5)} agents to push SLA above 80%.` : "Maintain current staffing plan.",
  });

  ins.push({
    icon: "📅",
    title: "Volume Pattern",
    text: r.pattern,
    action: r.pattern.includes("Front-loaded") ? "Schedule peak staff early. Plan end-of-period buffer reduction." : r.pattern.includes("Back-loaded") ? "Ramp up staffing toward end of period." : r.pattern.includes("Mid-peak") ? "Ensure peak staffing covers mid-period." : "Maintain consistent staffing.",
  });

  ins.push({
    icon: r.confidence >= 70 ? "🟢" : r.confidence >= 40 ? "🟡" : "🔴",
    title: `Forecast Confidence: ${r.confidence}% (${r.confidence>=70?"High":r.confidence>=40?"Moderate":"Low"})`,
    text: `Derived from MAPE (${fmt2(r.mapeVol)}%), bias consistency, and error variance. ${r.confidence < 40 ? "Low confidence — widen staffing buffers." : r.confidence < 70 ? "Moderate confidence — apply with care." : "High confidence — proceed with adjusted forecast."}`,
    action: r.confidence < 50 ? "Consider expanding data range or retraining model." : "Forecast is reliable for operational planning.",
  });

  return ins;
}

/* ───────────────────────────────────────────────────────
   RENDER — CAPACITY
─────────────────────────────────────────────────────── */
function renderCapacity() {
  const r = STATE.lastResult;
  const panel = $("capacityPanel");
  panel.innerHTML = "";

  [
    { label:"Required FTE (Adjusted)",  val: fmt1(r.fteAdjusted), color:"var(--blue)",  sub:"Based on adjusted forecast" },
    { label:"Available FTE",            val: fmt1(r.availFTE),    color:"var(--purple)", sub:"From FTE parameters" },
    { label:"FTE Gap",                  val: (r.capGap>=0?"+":"")+fmt1(r.capGap), color: r.capGap < -5 ? "var(--red)" : r.capGap > 5 ? "var(--green)" : "var(--tx-primary)", sub:`${fmt1(Math.abs(r.capGapPct))}% of available` },
    { label:"Staffing Status",          val: r.capStatus,         color: r.capStatus==="Understaffed" ? "var(--red)" : r.capStatus==="Overstaffed" ? "var(--yellow)" : "var(--green)", sub:"" },
    { label:"Est. Service Level",       val: r.slaEst+"%",        color: r.slaEst>=80?"var(--green)":r.slaEst>=60?"var(--yellow)":"var(--red)", sub: r.slaEst>=80?"🟢 Safe":r.slaEst>=60?"🟡 Watch":"🔴 At Risk" },
    { label:"Workload (hrs)",           val: fmt1((r.adjVolApplied*r.adjAHTApplied)/3600), color:"var(--tx-primary)", sub:"Total agent-hours required" },
  ].forEach(c => {
    const div = document.createElement("div");
    div.className = "cap-card fade-up";
    div.innerHTML = `
      <div class="cap-label">${c.label}</div>
      <div class="cap-val" style="color:${c.color}">${c.val}</div>
      ${c.sub ? `<div class="cap-sub">${c.sub}</div>` : ""}
    `;
    panel.appendChild(div);
  });
}

/* ───────────────────────────────────────────────────────
   RENDER — SIMULATOR
─────────────────────────────────────────────────────── */
function renderSimulator() {
  const r  = STATE.lastResult;
  const sc = $("simCards");
  sc.innerHTML = "";

  const scenarios = [
    { name:"Base (Adjusted)",       vol: r.adjVolApplied,       aht: r.adjAHTApplied       },
    { name:"Vol +10%",              vol: r.adjVolApplied * 1.1, aht: r.adjAHTApplied       },
    { name:"Vol +20%",              vol: r.adjVolApplied * 1.2, aht: r.adjAHTApplied       },
    { name:"AHT +10%",             vol: r.adjVolApplied,       aht: r.adjAHTApplied * 1.1 },
    { name:"AHT +20%",             vol: r.adjVolApplied,       aht: r.adjAHTApplied * 1.2 },
    { name:"Vol +10% & AHT +10%",  vol: r.adjVolApplied * 1.1, aht: r.adjAHTApplied * 1.1 },
  ];

  scenarios.forEach((s, i) => {
    const fte = Math.ceil(((s.vol * s.aht) / 3600) / (r.workHours * r.occupancy * (1-r.shrinkage)) * 10) / 10;
    const sla = estimateSLA(s.vol, s.aht, fte, r.occupancy);
    const slaColor = sla >= 80 ? "var(--green)" : sla >= 60 ? "var(--yellow)" : "var(--red)";

    const div = document.createElement("div");
    div.className = "sim-card fade-up";
    div.style.animationDelay = `${i*40}ms`;
    div.innerHTML = `
      <div class="sim-scenario">${s.name}</div>
      <div class="sim-row"><span class="sim-key">Volume</span><span class="sim-val">${fmt0(s.vol)}</span></div>
      <div class="sim-row"><span class="sim-key">AHT (sec)</span><span class="sim-val">${fmt1(s.aht)}</span></div>
      <div class="sim-row"><span class="sim-key">FTE Required</span><span class="sim-val" style="color:var(--blue)">${fmt1(fte)}</span></div>
      <div class="sim-row"><span class="sim-key">Est. SLA</span><span class="sim-val" style="color:${slaColor}">${sla}%</span></div>
    `;
    sc.appendChild(div);
  });
}

/* ───────────────────────────────────────────────────────
   EMPTY STATE
─────────────────────────────────────────────────────── */
function renderEmptyState() {
  $("outputGrid").innerHTML = `<div class="empty-state"><svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg><p>No valid data rows. Add weeks with actual volume and AHT &gt; 0.</p></div>`;
  $("insightsPanel").innerHTML = `<div class="empty-state-sm">Add data to generate insights.</div>`;
  $("capacityPanel").innerHTML = `<div class="empty-state-sm">Add data first.</div>`;
  $("simCards").innerHTML      = `<div class="empty-state-sm">Add data first.</div>`;
  ["kv-confidence","kv-bias","kv-fte","kv-sla","kv-mape"].forEach(id => {
    const el = $(id);
    if (el) el.textContent = "—";
  });
  $("trafficLights").style.display = "none";
}

/* ───────────────────────────────────────────────────────
   EMAIL GENERATOR
─────────────────────────────────────────────────────── */
function generateEmail() {
  const r = STATE.lastResult;
  if (!r) { alert("Please run calculations first."); return; }

  const to   = $("emailTo").value   || "ops-leadership@company.com";
  const from = $("emailFrom").value || "wfm@company.com";
  const date = new Date().toLocaleDateString("en-GB", { weekday:"long", year:"numeric", month:"long", day:"numeric" });
  const biasDir = r.activeBiasVol > 0 ? "over-forecasting" : r.activeBiasVol < 0 ? "under-forecasting" : "accurate";
  const capMsg  = r.capStatus==="Understaffed" ? `⚠️ Understaffed by ${fmt1(Math.abs(r.capGap))} FTE.` : r.capStatus==="Overstaffed" ? `ℹ️ ${fmt1(r.capGap)} FTE surplus.` : "✅ Staffing is optimal.";

  const txt = `To: ${to}
From: ${from}
Date: ${date}
Subject: WFM Forecast Intelligence Report — ${date}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
FORECAST INTELLIGENCE BRIEF | Operations Leadership
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

1. SITUATION
───────────────
Tomorrow's original forecast: ${fmt0(r.tomorrowVol)} contacts / AHT ${fmt1(r.tomorrowAHT)}s.
After ${STATE.rows.filter(x=>x.include).length} weeks of actuals through the bias engine (${r.biasMode} mode, ${r.sensitivity} sensitivity):
Adjusted recommendation → ${fmt0(r.adjVolApplied)} contacts at ${fmt1(r.adjAHTApplied)}s AHT.

2. KEY INSIGHT
───────────────
Model is consistently ${biasDir} by ${pct(Math.abs(r.activeBiasVol)*100)} (Volume MAPE: ${fmt2(r.mapeVol)}%).
Forecast Confidence Score: ${r.confidence}% — ${r.confidence>=70?"HIGH":r.confidence>=40?"MODERATE":"LOW"}.
${r.driftVol ? `\n⚡ ALERT: Trend drift detected. Recent bias (${pct(r.recentBiasVol*100)}) diverges from overall (${pct(r.overallBiasVol*100)}).\n` : ""}
${r.verdict.label} — ${r.verdict.text}

3. RISK ASSESSMENT
───────────────────
Service Level (Adjusted): ${r.slaEst}% — ${r.slaEst>=80?"🟢 SAFE":r.slaEst>=60?"🟡 WATCH":"🔴 AT RISK"}
${r.slaEst < 80 ? "⚠️ SLA below target. Immediate staffing review required." : "SLA target expected to be met."}
Volume Pattern: ${r.pattern}

4. RECOMMENDATION
──────────────────
• Adjusted forecast: ${fmt0(r.adjVolApplied)} contacts / ${fmt1(r.adjAHTApplied)}s AHT
• Method: ${r.biasMode} bias | Sensitivity: ${r.sensitivity}
• ${r.verdict.action}
${r.driftVol ? "• Prioritise recent/weighted bias — trend drift detected.\n" : ""}
5. BUSINESS IMPACT
───────────────────
FTE Required (Original Plan):    ${fmt1(r.fteOriginal)} agents
FTE Required (Adjusted Forecast): ${fmt1(r.fteAdjusted)} agents
Δ FTE Impact:                    ${(r.fteDelta>=0?"+":"")+fmt1(r.fteDelta)} agents

${capMsg}
${r.capStatus==="Understaffed" ? `Recommended: Authorise OT / flex coverage for ${Math.ceil(Math.abs(r.capGap))} agents.` : ""}
Estimated SLA: ${r.slaEst}% | Scenario SLA (Vol+10%): ${r.slaSim}%

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Built by Abdul Basit — WFM & Forecasting Specialist
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;

  const out = $("emailOutput");
  out.textContent = txt;
  out.style.display = "block";
  $("copyEmailBtn").style.display = "inline-flex";
  out.scrollIntoView({ behavior:"smooth", block:"nearest" });
}

function copyEmail() {
  const text = $("emailOutput").textContent;
  navigator.clipboard.writeText(text).then(() => {
    const btn = $("copyEmailBtn");
    const orig = btn.textContent;
    btn.textContent = "✓ Copied!";
    setTimeout(() => btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg> Copy to Clipboard`, 2000);
  }).catch(() => {
    // fallback
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
  });
}

/* ───────────────────────────────────────────────────────
   LEARNING ACCORDION
─────────────────────────────────────────────────────── */
const LEARN_ITEMS = [
  {
    title:"MAPE — Mean Absolute Percentage Error",
    what:"MAPE measures the average magnitude of forecast errors as a percentage of actuals, without regard to direction.",
    why:"It gives a clear, intuitive sense of forecast accuracy. 0% is perfect; anything above 20% signals recalibration.",
    how:"Formula: (1/n) × Σ |Forecast − Actual| / Actual × 100. Lower is better. Aim for <10% in stable environments.",
  },
  {
    title:"Bias — Systematic Over/Under Forecasting",
    what:"Bias is the mean of signed errors (Forecast − Actual) / Actual. Positive = over-forecast; negative = under-forecast.",
    why:"Undetected bias leads to chronic overstaffing (cost) or understaffing (SLA failure). Even small consistent bias compounds.",
    how:"If bias is consistently +5%, divide tomorrow's forecast by 1.05 to get the corrected volume.",
  },
  {
    title:"Recent vs Overall Bias",
    what:"Overall bias averages all history. Recent bias focuses on the last N weeks.",
    why:"If recent bias diverges from overall, demand patterns have shifted. Using only overall would give outdated adjustments.",
    how:"When recent ≠ overall by >2%, use Recent or Weighted bias mode. Set N using the slider.",
  },
  {
    title:"Weighted Bias",
    what:"Applies linearly increasing weights so recent weeks contribute more than older ones.",
    why:"Real demand is not stationary. Weighted bias responds faster to regime changes than simple averages.",
    how:"Week 1 gets weight 1, week 2 gets weight 2, etc. Most recent week has the highest influence.",
  },
  {
    title:"Forecast Confidence Score",
    what:"A composite 0–100 score built from MAPE level, bias magnitude, variance of errors, and trend stability.",
    why:"A single number telling leadership how much to trust the forecast. Replaces gut feel with math.",
    how:"≥70 = High (proceed). 40–70 = Moderate (apply with caution). <40 = Low (widen buffers, escalate).",
  },
  {
    title:"FTE Calculation",
    what:"Required FTE = Workload (hrs) ÷ (Working Hours × Occupancy × (1 − Shrinkage)).",
    why:"FTE without shrinkage/occupancy corrections will always understaff you.",
    how:"Example: 1200 contacts × 300s AHT = 100 hrs. At 8hr, 85% occ, 25% shrinkage: 100/(8×0.85×0.75) ≈ 19.6 → 20 FTE.",
  },
  {
    title:"Service Level Estimation",
    what:"An approximation of contacts answered within target, based on traffic intensity.",
    why:"SLA is the ultimate CX KPI. Under-resourcing by 2 FTE can crash SLA by 10–20%.",
    how:"Traffic intensity = (Vol × AHT) / (FTE × 3600). Keep below 0.8 for >80% SLA.",
  },
  {
    title:"Trend Drift",
    what:"Drift occurs when recent bias differs from overall bias by more than 2 percentage points.",
    why:"Drift signals historical patterns are no longer representative — demand has structurally shifted.",
    how:"When drift detected, switch to Recent or Weighted mode. Investigate call driver data.",
  },
];

function buildLearningAccordion() {
  const acc = $("learningAccordion");
  acc.innerHTML = "";
  LEARN_ITEMS.forEach((item, i) => {
    const div = document.createElement("div");
    div.className = "accordion-item";
    div.innerHTML = `
      <div class="accordion-header" data-idx="${i}">
        ${item.title}
        <span class="accordion-arrow">▼</span>
      </div>
      <div class="accordion-body">
        <div class="learn-section"><strong>📌 What it is</strong>${item.what}</div>
        <div class="learn-section"><strong>💡 Why it matters</strong>${item.why}</div>
        <div class="learn-section"><strong>🔢 How to use</strong>${item.how}</div>
      </div>
    `;
    acc.appendChild(div);
  });

  acc.addEventListener("click", e => {
    const header = e.target.closest(".accordion-header");
    if (!header) return;
    const body   = header.nextElementSibling;
    const isOpen = body.classList.contains("open");
    acc.querySelectorAll(".accordion-body").forEach(b => b.classList.remove("open"));
    acc.querySelectorAll(".accordion-header").forEach(h => h.classList.remove("open"));
    if (!isOpen) { body.classList.add("open"); header.classList.add("open"); }
  });
}

/* ───────────────────────────────────────────────────────
   TOOLTIPS
─────────────────────────────────────────────────────── */
function initTooltips() {
  const tip = $("tooltipEl");
  $$(".info-btn[data-tip]").forEach(btn => {
    btn.addEventListener("mouseenter", e => {
      tip.textContent = btn.dataset.tip;
      tip.style.display = "block";
      moveTooltip(e, tip);
    });
    btn.addEventListener("mousemove", e => moveTooltip(e, tip));
    btn.addEventListener("mouseleave",  () => { tip.style.display = "none"; });
  });
}
function moveTooltip(e, tip) {
  const x = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 12);
  const y = e.clientY + 18 + tip.offsetHeight > window.innerHeight
    ? e.clientY - tip.offsetHeight - 8
    : e.clientY + 18;
  tip.style.left = x + "px";
  tip.style.top  = y + "px";
}

/* ───────────────────────────────────────────────────────
   NAV HIGHLIGHT
─────────────────────────────────────────────────────── */
function initNavHighlight() {
  const links = $$(".nav-tab");
  const sects = ["inputs","controls","outputs","insights","simulator","email"];
  window.addEventListener("scroll", () => {
    let cur = "";
    sects.forEach(id => {
      const el = $(id);
      if (el && el.getBoundingClientRect().top < 120) cur = id;
    });
    links.forEach(l => l.classList.toggle("active", l.dataset.section === cur));
  }, { passive: true });
}

/* ───────────────────────────────────────────────────────
   THEME TOGGLE
─────────────────────────────────────────────────────── */
function initThemeToggle() {
  const btn  = $("themeToggle");
  const icon = $("themeIcon");

  // Check saved preference
  if (localStorage.getItem("fiq-theme") === "dark") {
    document.body.classList.add("dark");
    updateThemeIcon(true);
  }

  btn.addEventListener("click", () => {
    const isDark = document.body.classList.toggle("dark");
    localStorage.setItem("fiq-theme", isDark ? "dark" : "light");
    updateThemeIcon(isDark);
  });
}
function updateThemeIcon(isDark) {
  const icon = $("themeIcon");
  icon.innerHTML = isDark
    ? `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill="none" stroke="currentColor" stroke-width="2"/>`
    : `<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>`;
}

/* ───────────────────────────────────────────────────────
   UTILITIES
─────────────────────────────────────────────────────── */
function fmt0(n)  { return Math.round(+n || 0).toLocaleString(); }
function fmt1(n)  { return ((+n) || 0).toFixed(1); }
function fmt2(n)  { return ((+n) || 0).toFixed(2); }
function pct(n)   { const v = (+n)||0; return (v>=0?"+":"")+v.toFixed(2)+"%"; }
function esc(s)   { return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

function errCls(v) {
  if (v === null || v === undefined) return "cell-neutral";
  return v > 0.005 ? "cell-pos" : v < -0.005 ? "cell-neg" : "cell-neutral";
}
function tlight(val, warn, danger) {
  return val >= danger ? "red" : val >= warn ? "yellow" : "green";
}
