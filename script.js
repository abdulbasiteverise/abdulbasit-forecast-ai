"use strict";

const STATE = {
  rows: [],
  lastResult: null,
  rowCounter: 0,
};

const DEFAULT_ROWS = [
  { fVol: 1100, aVol: 1050, fAHT: 310, aAHT: 305 },
  { fVol: 1200, aVol: 1150, fAHT: 315, aAHT: 312 },
  { fVol: 980, aVol: 1020, fAHT: 300, aAHT: 310 },
  { fVol: 1050, aVol: 1000, fAHT: 308, aAHT: 302 },
  { fVol: 1300, aVol: 1250, fAHT: 320, aAHT: 325 },
  { fVol: 1150, aVol: 1180, fAHT: 312, aAHT: 308 },
  { fVol: 1080, aVol: 1060, fAHT: 305, aAHT: 300 },
  { fVol: 1220, aVol: 1200, fAHT: 318, aAHT: 315 },
];

const $ = (id) => document.getElementById(id);
const $$ = (selector) => document.querySelectorAll(selector);

document.addEventListener("DOMContentLoaded", () => {
  initializeRows();
  renderTable();
  bindEvents();
  updatePillSelection();
  updateControlReadouts();
  runCalculations();
});

function initializeRows() {
  STATE.rows = DEFAULT_ROWS.map((row, index) => ({
    id: ++STATE.rowCounter,
    week: `W${String(index + 1).padStart(2, "0")}`,
    include: true,
    ...row,
  }));
}

function bindEvents() {
  $("addRowBtn").addEventListener("click", handleAddRow);
  $("clearDataBtn").addEventListener("click", handleClearRows);
  $("runBtn").addEventListener("click", runCalculations);
  $("themeToggle").addEventListener("click", () => document.body.classList.toggle("dark"));

  ["tomorrowVol", "tomorrowAHT", "shrinkage", "occupancy", "workHours", "availableFTE"].forEach((id) => {
    $(id).addEventListener("input", debounce(runCalculations, 150));
  });

  ["nWeeks", "volAdj", "ahtAdj"].forEach((id) => {
    $(id).addEventListener("input", () => {
      updateControlReadouts();
      debouncedRun();
    });
  });

  $$("input[name='biasMode'], input[name='sensitivity']").forEach((input) => {
    input.addEventListener("change", () => {
      updatePillSelection();
      runCalculations();
    });
  });
}

function handleAddRow() {
  const nextNumber = STATE.rows.length + 1;
  STATE.rows.push({
    id: ++STATE.rowCounter,
    week: `W${String(nextNumber).padStart(2, "0")}`,
    fVol: 0,
    aVol: 0,
    fAHT: 310,
    aAHT: 310,
    include: true,
  });
  renderTable();
  renderAhtValidation();
}

function handleClearRows() {
  STATE.rows = [];
  STATE.rowCounter = 0;
  renderTable();
  runCalculations();
}

function renderTable() {
  const body = $("dataBody");
  body.innerHTML = "";

  STATE.rows.forEach((row) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><span class="week-chip">${escapeHtml(row.week)}</span></td>
      <td><input type="number" class="cell-fVol" data-id="${row.id}" value="${row.fVol}" min="0"></td>
      <td><input type="number" class="cell-aVol" data-id="${row.id}" value="${row.aVol}" min="0"></td>
      <td><input type="number" class="cell-fAHT" data-id="${row.id}" value="${row.fAHT}" min="30" max="2000" placeholder="310"></td>
      <td><input type="number" class="cell-aAHT" data-id="${row.id}" value="${row.aAHT}" min="30" max="2000" placeholder="310"></td>
      <td><input type="checkbox" class="cell-include" data-id="${row.id}" ${row.include ? "checked" : ""}></td>
      <td><button class="icon-button" type="button" data-remove-id="${row.id}" aria-label="Remove row">✕</button></td>
    `;
    body.appendChild(tr);
  });

  const nWeeks = $("nWeeks");
  nWeeks.max = Math.max(2, STATE.rows.length || 2);
  if (+nWeeks.value > +nWeeks.max) nWeeks.value = nWeeks.max;
  updateControlReadouts();
  bindTableInputs();
  renderAhtValidation();
}

function bindTableInputs() {
  $("dataBody").querySelectorAll("input[type='number']").forEach((input) => {
    input.addEventListener("input", (event) => {
      const id = Number(event.target.dataset.id);
      const row = STATE.rows.find((entry) => entry.id === id);
      if (!row) return;
      const className = event.target.className;
      const map = {
        "cell-fVol": "fVol",
        "cell-aVol": "aVol",
        "cell-fAHT": "fAHT",
        "cell-aAHT": "aAHT",
      };
      const field = map[className];
      row[field] = Number(event.target.value) || 0;
      if (field === "fAHT" || field === "aAHT") {
        renderAhtValidation();
      }
      debouncedRun();
    });

    input.addEventListener("blur", (event) => {
      sanitizeAhtField(event.target);
    });
  });

  $("dataBody").querySelectorAll(".cell-include").forEach((input) => {
    input.addEventListener("change", (event) => {
      const row = STATE.rows.find((entry) => entry.id === Number(event.target.dataset.id));
      if (!row) return;
      row.include = event.target.checked;
      renderAhtValidation();
      runCalculations();
    });
  });

  $("dataBody").querySelectorAll("[data-remove-id]").forEach((button) => {
    button.addEventListener("click", (event) => {
      const id = Number(event.target.dataset.removeId);
      STATE.rows = STATE.rows.filter((entry) => entry.id !== id);
      renderTable();
      runCalculations();
    });
  });
}

function updatePillSelection() {
  $$(".pill").forEach((pill) => {
    const input = pill.querySelector("input");
    pill.classList.toggle("active", Boolean(input?.checked));
  });
}

function updateControlReadouts() {
  $("nWeeksVal").textContent = `${$("nWeeks").value} Weeks`;
  $("volAdjVal").textContent = formatSignedPercent(Number($("volAdj").value), 0);
  $("ahtAdjVal").textContent = formatSignedPercent(Number($("ahtAdj").value), 0);
}

const debouncedRun = debounce(runCalculations, 180);

function runCalculations() {
  const activeRows = STATE.rows.filter((row) => row.include && row.aVol > 0 && row.aAHT > 0);
  if (!activeRows.length) {
    renderEmptyState();
    renderAhtValidation();
    return;
  }

  const settings = getSettings(activeRows);
  const metrics = buildMetrics(activeRows);
  const bias = calculateBias(metrics, settings.nWeeks, settings.biasMode, settings.sensitivity);
  const confidence = calculateConfidence(metrics, bias.activeVolBias);
  const ahtHealth = analyzeAhtHealth(metrics, bias, settings.nWeeks);
  const adjustedForecast = buildAdjustedForecast(settings, bias);
  const staffing = calculateStaffing(adjustedForecast, settings);
  const scenario = buildScenario(adjustedForecast, settings, staffing);
  const business = summarizeBusinessImpact(staffing, scenario, settings.availableFTE);
  const recommendation = generateDecisionSummary({ settings, metrics, bias, confidence, staffing, scenario, business, ahtHealth });

  STATE.lastResult = {
    activeRows,
    settings,
    metrics,
    bias,
    confidence,
    ahtHealth,
    adjustedForecast,
    staffing,
    scenario,
    business,
    recommendation,
  };

  renderAhtValidation();
  renderDashboard();
}

function getSettings(activeRows) {
  return {
    nWeeks: Math.min(Number($("nWeeks").value), activeRows.length),
    biasMode: document.querySelector("input[name='biasMode']:checked")?.value || "overall",
    sensitivity: document.querySelector("input[name='sensitivity']:checked")?.value || "balanced",
    volumeScenarioPct: Number($("volAdj").value) / 100,
    ahtScenarioPct: Number($("ahtAdj").value) / 100,
    shrinkage: Number($("shrinkage").value) / 100,
    occupancy: Number($("occupancy").value) / 100,
    workHours: Number($("workHours").value),
    availableFTE: Number($("availableFTE").value),
    tomorrowVol: Number($("tomorrowVol").value) || activeRows.at(-1)?.fVol || 0,
    tomorrowAHT: Number($("tomorrowAHT").value) || activeRows.at(-1)?.fAHT || 0,
  };
}

function buildMetrics(rows) {
  const perRow = rows.map((row) => {
    const volError = row.aVol ? (row.fVol - row.aVol) / row.aVol : 0;
    const ahtError = row.aAHT ? (row.fAHT - row.aAHT) / row.aAHT : 0;
    return {
      ...row,
      volError,
      ahtError,
      absVolError: Math.abs(volError),
      absAhtError: Math.abs(ahtError),
    };
  });

  return {
    perRow,
    mapeVol: mean(perRow.map((row) => row.absVolError)) * 100,
    mapeAht: mean(perRow.map((row) => row.absAhtError)) * 100,
    volErrors: perRow.map((row) => row.volError),
    ahtErrors: perRow.map((row) => row.ahtError),
    pattern: detectPattern(rows),
  };
}

function calculateBias(metrics, nWeeks, biasMode, sensitivity) {
  const recent = metrics.perRow.slice(-nWeeks);
  const overallVolBias = mean(metrics.volErrors);
  const overallAhtBias = mean(metrics.ahtErrors);
  const recentVolBias = mean(recent.map((row) => row.volError));
  const recentAhtBias = mean(recent.map((row) => row.ahtError));
  const weightedVolBias = weightedBias(metrics.volErrors);
  const weightedAhtBias = weightedBias(metrics.ahtErrors);

  const chosen = {
    overall: { vol: overallVolBias, aht: overallAhtBias },
    recent: { vol: recentVolBias, aht: recentAhtBias },
    weighted: { vol: weightedVolBias, aht: weightedAhtBias },
  }[biasMode];

  const sensitivityMultiplier = {
    conservative: 0.65,
    balanced: 1,
    aggressive: 1.25,
  }[sensitivity];

  const activeVolBias = clamp(chosen.vol * sensitivityMultiplier, -0.45, 0.45);
  const activeAhtBias = clamp(chosen.aht * sensitivityMultiplier, -0.45, 0.45);

  const driftDetected = Math.abs(recentVolBias - overallVolBias) > 0.02 || Math.abs(recentAhtBias - overallAhtBias) > 0.02;
  const alreadyCorrected = Math.abs(metrics.perRow.at(-1)?.volError || 0) <= 0.01;
  const adjustmentNeeded = Math.abs(activeVolBias) > 0.02 || Math.abs(activeAhtBias) > 0.02;

  return {
    overallVolBias,
    overallAhtBias,
    recentVolBias,
    recentAhtBias,
    weightedVolBias,
    weightedAhtBias,
    activeVolBias,
    activeAhtBias,
    biasMode,
    sensitivity,
    sensitivityMultiplier,
    driftDetected,
    alreadyCorrected,
    adjustmentNeeded,
  };
}

function calculateConfidence(metrics, activeVolBias) {
  const variancePenalty = stdDev(metrics.volErrors) * 500;
  const mapePenalty = metrics.mapeVol * 3.4;
  const biasPenalty = Math.abs(activeVolBias) * 320;
  const rawScore = 100 - mapePenalty - biasPenalty - variancePenalty;
  const score = Math.round(clamp(rawScore, 15, 96));

  let reason = "Moderate confidence with mixed forecast stability.";
  if (score >= 80) reason = "High confidence due to low MAPE and stable bias.";
  else if (score >= 65) reason = "Good confidence with manageable error and controlled bias.";
  else if (score < 45) reason = "Low confidence due to high MAPE or unstable bias pattern.";

  return { score, reason };
}

function buildAdjustedForecast(settings, bias) {
  const adjustedVolume = divideByBias(settings.tomorrowVol, bias.activeVolBias);
  const adjustedAHT = divideByBias(settings.tomorrowAHT, bias.activeAhtBias);

  return {
    baseVolume: settings.tomorrowVol,
    baseAHT: settings.tomorrowAHT,
    adjustedVolume,
    adjustedAHT,
    selectedModeLabel: capitalize(settings.biasMode),
  };
}

function calculateStaffing(adjustedForecast, settings) {
  const originalFTE = calculateRequiredFTE(adjustedForecast.baseVolume, adjustedForecast.baseAHT, settings);
  const adjustedFTE = calculateRequiredFTE(adjustedForecast.adjustedVolume, adjustedForecast.adjustedAHT, settings);
  const deltaFTE = adjustedFTE - originalFTE;
  const slaEstimate = estimateSLA(adjustedForecast.adjustedVolume, adjustedForecast.adjustedAHT, adjustedFTE);
  const trafficIntensity = calculateTrafficIntensity(adjustedForecast.adjustedVolume, adjustedForecast.adjustedAHT, adjustedFTE);

  return {
    originalFTE,
    adjustedFTE,
    deltaFTE,
    requiredVsAvailableGap: settings.availableFTE - adjustedFTE,
    slaEstimate,
    trafficIntensity,
  };
}

function buildScenario(adjustedForecast, settings, staffing) {
  const scenarioVolume = adjustedForecast.adjustedVolume * (1 + settings.volumeScenarioPct);
  const scenarioAHT = adjustedForecast.adjustedAHT * (1 + settings.ahtScenarioPct);
  const scenarioFTE = calculateRequiredFTE(scenarioVolume, scenarioAHT, settings);
  const scenarioSLA = estimateSLA(scenarioVolume, scenarioAHT, scenarioFTE);
  const scenarioFteDelta = scenarioFTE - staffing.adjustedFTE;

  return {
    scenarioVolume,
    scenarioAHT,
    scenarioFTE,
    scenarioSLA,
    scenarioFteDelta,
    message: `With ${formatSignedPercent(settings.volumeScenarioPct * 100, 0)} volume and ${formatSignedPercent(settings.ahtScenarioPct * 100, 0)} AHT, FTE changes by ${formatSignedNumber(scenarioFteDelta)}.`,
  };
}

function summarizeBusinessImpact(staffing, scenario, availableFTE) {
  const gap = staffing.requiredVsAvailableGap;
  const capacityStatus = gap < 0 ? "Understaffed" : gap > 0 ? "Overstaffed" : "Right-sized";
  const slaStatus = getSlaStatus(staffing.slaEstimate);

  return {
    capacityStatus,
    gap,
    availableFTE,
    requiredFTE: staffing.adjustedFTE,
    scenarioFTE: scenario.scenarioFTE,
    scenarioSLA: scenario.scenarioSLA,
    slaStatus,
  };
}

function analyzeAhtHealth(metrics, bias, nWeeks) {
  const recentRows = metrics.perRow.slice(-nWeeks);
  const actualAhtSeries = recentRows.map((row) => row.aAHT);
  const latestAhtError = metrics.perRow.at(-1)?.ahtError || 0;
  const trendChange = actualAhtSeries.length > 1
    ? (actualAhtSeries.at(-1) - actualAhtSeries[0]) / actualAhtSeries[0]
    : 0;
  const volatility = mean(actualAhtSeries) ? stdDev(actualAhtSeries) / mean(actualAhtSeries) : 0;

  let driverMessage = "AHT is stable";
  if (volatility > 0.06) {
    driverMessage = "AHT is volatile";
  } else if (trendChange > 0.02 || bias.activeAhtBias > 0.02) {
    driverMessage = "AHT is increasing";
  }

  return {
    latestAhtError,
    ahtMape: metrics.mapeAht,
    activeAhtBias: bias.activeAhtBias,
    driverMessage,
    trendChange,
    volatility,
    corrected: Math.abs(latestAhtError) <= 0.01,
  };
}

function generateDecisionSummary({ settings, metrics, bias, confidence, staffing, business, ahtHealth }) {
  const shouldAdjust = bias.adjustmentNeeded || business.slaStatus.level === "risk" || business.capacityStatus === "Understaffed";
  const decision = shouldAdjust ? "Adjust" : "No Adjust";

  const reasonParts = [];
  if (Math.abs(bias.activeVolBias) > 0.02) {
    reasonParts.push(`volume bias is ${formatSignedPercent(bias.activeVolBias * 100)} in ${settings.biasMode} mode`);
  }
  if (confidence.score < 60) {
    reasonParts.push(`confidence is only ${confidence.score}%`);
  }
  if (business.slaStatus.level === "risk") {
    reasonParts.push(`SLA is projected at ${formatPercent(staffing.slaEstimate)}`);
  }
  if (!reasonParts.length) {
    reasonParts.push(`bias is stable and confidence is ${confidence.score}%`);
  }

  let action = "Maintain current forecast and staffing plan.";
  if (business.capacityStatus === "Understaffed") {
    action = `Increase staffing by ${Math.ceil(Math.abs(business.gap))} FTE or create equivalent overtime coverage.`;
  } else if (shouldAdjust && Math.abs(staffing.deltaFTE) >= 1) {
    action = `${staffing.deltaFTE > 0 ? "Increase" : "Reduce"} staffing by ${Math.ceil(Math.abs(staffing.deltaFTE))} FTE based on corrected forecast.`;
  } else if (shouldAdjust) {
    action = "Apply moderate adjustment and monitor intraday performance closely.";
  }

  const recommendationTitle = business.slaStatus.level === "risk"
    ? "Increase staffing due to SLA risk"
    : shouldAdjust
      ? "Apply moderate adjustment"
      : "Maintain current forecast";

  return {
    decision,
    recommendationTitle,
    reason: `Decision is ${decision.toLowerCase()} because ${reasonParts.join(", ")}.`,
    businessImpact: `Adjusted forecast needs ${formatOneDecimal(staffing.adjustedFTE)} FTE with SLA near ${formatPercent(staffing.slaEstimate)} and a capacity gap of ${formatSignedNumber(-business.gap)} FTE.`,
    action,
    finalForecastLabel: `Final Forecast Based On: ${capitalize(settings.biasMode)} Bias Mode`,
    finalVolume: adjustedLabel(adjustedForecastVolumeText(settings, bias)),
    confidenceNarrative: confidence.reason,
    mapeNarrative: `MAPE is ${formatPercent(metrics.mapeVol)} which indicates ${metrics.mapeVol < 6 ? "tight forecast accuracy" : metrics.mapeVol < 10 ? "moderate forecast error" : "meaningful forecast volatility"}.`,
    ahtNarrative: `${ahtHealth.driverMessage} with AHT bias ${formatSignedPercent(ahtHealth.activeAhtBias * 100)} and AHT MAPE ${formatPercent(ahtHealth.ahtMape)}.`,
  };
}

function adjustedForecastVolumeText(settings, bias) {
  return `${capitalize(settings.biasMode)} bias at ${formatSignedPercent(bias.activeVolBias * 100)}`;
}

function adjustedLabel(text) {
  return text;
}

function renderDashboard() {
  renderKpiBar();
  renderStatusBadges();
  renderOutputPanel();
  renderInsights();
  renderCalculationEngine();
  renderMetricsTable();
  $("scenarioMessage").textContent = STATE.lastResult.scenario.message;
}

function renderKpiBar() {
  const { confidence, bias, staffing, metrics, ahtHealth } = STATE.lastResult;
  setKpiCard("kpiConfidenceCard", "kv-confidence", `${confidence.score}%`, confidence.score >= 80 ? "status-good" : confidence.score >= 60 ? "status-warn" : "status-risk");
  $("kv-confidence-reason").textContent = confidence.reason;

  const biasSeverity = Math.abs(bias.activeVolBias) <= 0.02 ? "status-good" : Math.abs(bias.activeVolBias) <= 0.05 ? "status-warn" : "status-risk";
  setKpiCard("kpiBiasCard", "kv-bias", formatSignedPercent(bias.activeVolBias * 100), biasSeverity);
  $("kv-bias-detail").textContent = bias.activeVolBias > 0 ? "Over-forecasting trend" : bias.activeVolBias < 0 ? "Under-forecasting trend" : "Bias neutral";

  const fteSeverity = staffing.deltaFTE <= 0 ? "status-good" : staffing.deltaFTE < 3 ? "status-warn" : "status-risk";
  setKpiCard("kpiFteCard", "kv-fte", formatSignedNumber(staffing.deltaFTE), fteSeverity);
  $("kv-fte-detail").textContent = `${formatOneDecimal(staffing.adjustedFTE)} adjusted FTE required`;

  const slaStatus = getSlaStatus(staffing.slaEstimate);
  setKpiCard("kpiSlaCard", "kv-sla", formatPercent(staffing.slaEstimate), `status-${slaStatus.level}`);
  $("kv-sla-detail").textContent = `${slaStatus.icon} ${slaStatus.label} · TI ${formatTwoDecimals(staffing.trafficIntensity)}`;

  const mapeSeverity = metrics.mapeVol <= 6 ? "status-good" : metrics.mapeVol <= 10 ? "status-warn" : "status-risk";
  setKpiCard("kpiMapeCard", "kv-mape", formatPercent(metrics.mapeVol), mapeSeverity);
  $("kv-mape-detail").textContent = metrics.mapeVol <= 6 ? "Low model error" : metrics.mapeVol <= 10 ? "Watch model drift" : "High error to investigate";

  const ahtBiasSeverity = Math.abs(ahtHealth.activeAhtBias) <= 0.02 ? "status-good" : Math.abs(ahtHealth.activeAhtBias) <= 0.05 ? "status-warn" : "status-risk";
  setKpiCard("kpiAhtBiasCard", "kv-aht-bias", formatSignedPercent(ahtHealth.activeAhtBias * 100), ahtBiasSeverity);
  $("kv-aht-bias-detail").textContent = ahtHealth.driverMessage;

  const ahtMapeSeverity = ahtHealth.ahtMape < 5 ? "status-good" : ahtHealth.ahtMape < 8 ? "status-warn" : "status-risk";
  setKpiCard("kpiAhtMapeCard", "kv-aht-mape", formatPercent(ahtHealth.ahtMape), ahtMapeSeverity);
  $("kv-aht-mape-detail").textContent = ahtHealth.ahtMape < 5 ? "AHT forecast is stable" : "AHT needs attention";
}

function setKpiCard(cardId, valueId, value, statusClass) {
  const card = $(cardId);
  card.className = `kpi-card ${statusClass}`;
  $(valueId).textContent = value;
}

function renderStatusBadges() {
  const { bias } = STATE.lastResult;
  const container = $("statusBadges");
  const badges = [];

  if (bias.alreadyCorrected) badges.push({ label: "✅ Forecast Already Corrected", tone: "good" });
  if (bias.adjustmentNeeded) badges.push({ label: "⚠️ Adjustment Needed", tone: "warn" });
  if (bias.driftDetected) badges.push({ label: "📉 Trend Shift Detected", tone: "risk" });
  if (!badges.length) badges.push({ label: "ℹ️ Stable operating condition", tone: "info" });

  container.innerHTML = badges.map((badge) => `<span class="badge ${badge.tone}">${badge.label}</span>`).join("");
}

function renderOutputPanel() {
  const { recommendation, adjustedForecast, staffing, business, confidence, ahtHealth } = STATE.lastResult;
  $("outputGrid").innerHTML = `
    <article class="decision-hero">
      <div>
        <div class="decision-overline">What is happening?</div>
        <div class="decision-title">${recommendation.recommendationTitle}</div>
        <p class="metric-copy">${recommendation.finalForecastLabel}</p>
      </div>
      <div class="decision-grid">
        <div class="output-box status-info">
          <h3>Decision</h3>
          <div class="metric-value">${recommendation.decision}</div>
          <p class="metric-copy">${recommendation.reason}</p>
        </div>
        <div class="output-box ${statusFromSla(staffing.slaEstimate)}">
          <h3>Business Impact</h3>
          <div class="metric-value">${formatOneDecimal(staffing.adjustedFTE)} FTE</div>
          <p class="metric-copy">${recommendation.businessImpact}</p>
        </div>
      </div>
      <div class="output-box ${business.capacityStatus === "Understaffed" ? "status-risk" : business.capacityStatus === "Overstaffed" ? "status-warn" : "status-good"}">
        <h3>What should I do next?</h3>
        <div class="metric-value">${recommendation.action}</div>
        <p class="metric-copy">Confidence ${confidence.score}% · ${recommendation.confidenceNarrative}</p>
      </div>
    </article>
    <div class="output-stack">
      <article class="output-box status-info">
        <h3>Final Forecast</h3>
        <div class="metric-value">${formatWhole(adjustedForecast.adjustedVolume)} vol</div>
        <p class="metric-copy">${formatOneDecimal(adjustedForecast.adjustedAHT)} sec AHT · ${recommendation.finalVolume}</p>
        <p class="metric-footnote">${recommendation.mapeNarrative}</p>
      </article>
      <article class="capacity-card ${Math.abs(ahtHealth.activeAhtBias) > 0.02 ? "status-warn" : "status-good"}">
        <h3>AHT Intelligence</h3>
        <div class="metric-value">${recommendation.ahtNarrative}</div>
        <p class="metric-copy">Latest week AHT error: ${formatSignedPercent(ahtHealth.latestAhtError * 100)} · Adjusted AHT: ${formatOneDecimal(adjustedForecast.adjustedAHT)} sec.</p>
        <p class="metric-footnote">AHT driver message: ${ahtHealth.driverMessage}.</p>
      </article>
      <article class="capacity-card ${business.capacityStatus === "Understaffed" ? "status-risk" : business.capacityStatus === "Overstaffed" ? "status-warn" : "status-good"}">
        <h3>Capacity Gap</h3>
        <div class="metric-value">${business.capacityStatus}</div>
        <p class="metric-copy">Required FTE ${formatOneDecimal(business.requiredFTE)} vs available ${formatOneDecimal(business.availableFTE)}.</p>
        <p class="metric-footnote">FTE gap: ${formatSignedNumber(business.requiredFTE - business.availableFTE)}</p>
      </article>
      <article class="capacity-card ${statusFromSla(staffing.slaEstimate)}">
        <h3>SLA Approximation</h3>
        <div class="metric-value">${formatPercent(staffing.slaEstimate)}</div>
        <p class="metric-copy">Traffic intensity = ${formatTwoDecimals(staffing.trafficIntensity)}. ${getSlaStatus(staffing.slaEstimate).icon} ${getSlaStatus(staffing.slaEstimate).label}.</p>
        <p class="metric-footnote">Formula: max(0, 1 - traffic intensity), capped to 0%–100%.</p>
      </article>
      <article class="capacity-card ${statusFromSla(STATE.lastResult.scenario.scenarioSLA)}">
        <h3>Scenario Simulation</h3>
        <div class="metric-value">${formatOneDecimal(STATE.lastResult.scenario.scenarioFTE)} FTE</div>
        <p class="metric-copy">${STATE.lastResult.scenario.message}</p>
        <p class="metric-footnote">Scenario SLA: ${formatPercent(STATE.lastResult.scenario.scenarioSLA)}</p>
      </article>
    </div>
  `;
}

function renderInsights() {
  const { metrics, bias, staffing, business, confidence, recommendation, ahtHealth } = STATE.lastResult;
  const cards = [
    {
      icon: "📊",
      title: "Volume bias insight",
      explanation: `Selected ${bias.biasMode} mode shows ${formatSignedPercent(bias.activeVolBias * 100)} volume bias. ${Math.abs(bias.activeVolBias) <= 0.02 ? "Forecast is largely aligned with actuals." : "Bias is materially changing tomorrow's requirement."}`,
      action: Math.abs(bias.activeVolBias) <= 0.02 ? "Maintain current forecast unless intraday signal changes." : `Use the corrected volume of ${formatWhole(STATE.lastResult.adjustedForecast.adjustedVolume)} contacts.`
    },
    {
      icon: "⏱️",
      title: "AHT bias insight",
      explanation: `AHT bias is ${formatSignedPercent(bias.activeAhtBias * 100)} and AHT MAPE is ${formatPercent(ahtHealth.ahtMape)}. ${bias.activeAhtBias > 0.02 ? "AHT is being underforecasted → expect higher workload." : bias.activeAhtBias < -0.02 ? "AHT is being overforecasted → potential overstaffing." : "AHT is stable."}`,
      action: bias.activeAhtBias > 0.02 ? "Increase staffing buffer or adjust the AHT assumption upward." : bias.activeAhtBias < -0.02 ? "Validate whether planned staffing can be trimmed safely." : "No material AHT adjustment required."
    },
    {
      icon: ahtHealth.driverMessage === "AHT is volatile" ? "📉" : ahtHealth.driverMessage === "AHT is increasing" ? "📈" : "✅",
      title: "AHT driver message",
      explanation: `${ahtHealth.driverMessage}. Latest week AHT error is ${formatSignedPercent(ahtHealth.latestAhtError * 100)} across the last ${STATE.lastResult.settings.nWeeks} weeks.`,
      action: ahtHealth.driverMessage === "AHT is volatile" ? "Investigate queue mix, routing, or process changes before locking tomorrow's staffing." : ahtHealth.driverMessage === "AHT is increasing" ? "Treat AHT as an operational risk driver and adjust workload expectations." : "AHT trend is stable enough to keep the current assumption."
    },
    {
      icon: ahtHealth.ahtMape < 5 ? "🟢" : "🟡",
      title: "AHT accuracy insight",
      explanation: ahtHealth.ahtMape < 5 ? "AHT forecast is stable." : `AHT MAPE is ${formatPercent(ahtHealth.ahtMape)}, so handle-time accuracy should be monitored more closely.`,
      action: ahtHealth.ahtMape < 5 ? "Maintain the current AHT forecasting approach." : "Review recent outliers and recalibrate the AHT assumption if required."
    },
    {
      icon: ahtHealth.corrected ? "✅" : "⚠️",
      title: "Latest-week AHT check",
      explanation: ahtHealth.corrected ? "AHT forecast is already corrected." : `Latest week AHT error is ${formatSignedPercent(ahtHealth.latestAhtError * 100)}, so the latest plan still needs adjustment.`,
      action: ahtHealth.corrected ? "No immediate AHT correction is required." : "Use the adjusted AHT in tomorrow's plan."
    },
    {
      icon: business.slaStatus.icon,
      title: "SLA risk insight",
      explanation: `Estimated SLA is ${formatPercent(staffing.slaEstimate)} with traffic intensity ${formatTwoDecimals(staffing.trafficIntensity)}. ${business.slaStatus.level === "risk" ? "Current staffing is unlikely to protect service level." : business.slaStatus.level === "warn" ? "Service level is acceptable but exposed to volatility." : "Service level appears healthy."}`,
      action: business.slaStatus.level === "risk" ? recommendation.action : business.slaStatus.level === "warn" ? "Keep contingency overtime or backup coverage available." : "Maintain current staffing posture."
    },
    {
      icon: confidence.score >= 80 ? "🛡️" : confidence.score >= 60 ? "🟡" : "🔴",
      title: "Confidence insight",
      explanation: `${confidence.reason} MAPE is ${formatPercent(metrics.mapeVol)} and drift is ${bias.driftDetected ? "visible" : "not visible"}.`,
      action: confidence.score < 60 ? "Use a cautious staffing buffer and monitor first interval actuals." : "You can operationalize the recommendation with normal governance."
    },
    {
      icon: bias.driftDetected ? "📉" : "📈",
      title: "Trend pattern insight",
      explanation: `${metrics.pattern}. ${bias.driftDetected ? "Recent history is pulling away from the long-run signal." : "Trend remains reasonably stable."}`,
      action: bias.driftDetected ? "Prefer recent or weighted bias mode and investigate the business driver." : "Continue using the current bias mode."
    },
    {
      icon: "👥",
      title: "Capacity insight",
      explanation: `Required FTE is ${formatOneDecimal(business.requiredFTE)} against ${formatOneDecimal(business.availableFTE)} available, so the operation is ${business.capacityStatus.toLowerCase()}.`,
      action: business.capacityStatus === "Understaffed" ? `Close the gap of ${Math.ceil(Math.abs(business.gap))} FTE before open.` : business.capacityStatus === "Overstaffed" ? `Consider flexing out ${Math.ceil(Math.abs(business.gap))} FTE if demand stays unchanged.` : "Capacity is aligned with the adjusted workload."
    },
  ];

  $("insightsPanel").innerHTML = cards.map((card) => `
    <article class="insight-card">
      <div class="insight-icon">${card.icon}</div>
      <div>
        <h3>${card.title}</h3>
        <p>${card.explanation}</p>
        <p class="insight-action">Action: ${card.action}</p>
      </div>
    </article>
  `).join("");
}

function renderCalculationEngine() {
  const { bias, metrics, staffing, scenario, settings, ahtHealth, adjustedForecast } = STATE.lastResult;
  $("calcSummary").innerHTML = `
    <div class="summary-title">Calculation summary</div>
    <div class="calc-chip-grid">
      <article class="calc-chip ${Math.abs(ahtHealth.activeAhtBias) > 0.02 ? "status-warn" : "status-good"}">
        <div class="calc-chip-label">AHT driver</div>
        <div class="calc-chip-value">${ahtHealth.driverMessage}</div>
        <div class="calc-chip-copy">AHT bias ${formatSignedPercent(ahtHealth.activeAhtBias * 100)} · AHT MAPE ${formatPercent(ahtHealth.ahtMape)} · Latest week error ${formatSignedPercent(ahtHealth.latestAhtError * 100)}.</div>
      </article>
      <article class="calc-chip status-info">
        <div class="calc-chip-label">Selected bias</div>
        <div class="calc-chip-value">${capitalize(settings.biasMode)} / ${capitalize(settings.sensitivity)}</div>
        <div class="calc-chip-copy">Applied volume bias ${formatSignedPercent(bias.activeVolBias * 100)} and AHT bias ${formatSignedPercent(bias.activeAhtBias * 100)}.</div>
      </article>
      <article class="calc-chip ${statusFromSla(staffing.slaEstimate)}">
        <div class="calc-chip-label">SLA approximation</div>
        <div class="calc-chip-value">${formatPercent(staffing.slaEstimate)}</div>
        <div class="calc-chip-copy">Traffic intensity = (Volume × AHT) / (3600 × Agents) = ${formatTwoDecimals(staffing.trafficIntensity)}.</div>
      </article>
      <article class="calc-chip ${metrics.mapeVol <= 6 ? "status-good" : metrics.mapeVol <= 10 ? "status-warn" : "status-risk"}">
        <div class="calc-chip-label">Error profile</div>
        <div class="calc-chip-value">MAPE ${formatPercent(metrics.mapeVol)}</div>
        <div class="calc-chip-copy">Overall bias ${formatSignedPercent(bias.overallVolBias * 100)} · Recent bias ${formatSignedPercent(bias.recentVolBias * 100)} · Weighted bias ${formatSignedPercent(bias.weightedVolBias * 100)}.</div>
      </article>
      <article class="calc-chip ${ahtHealth.ahtMape < 5 ? "status-good" : "status-warn"}">
        <div class="calc-chip-label">AHT adjustment</div>
        <div class="calc-chip-value">${formatOneDecimal(adjustedForecast.adjustedAHT)} sec</div>
        <div class="calc-chip-copy">Adjusted AHT = Forecast AHT / (1 + Bias), using ${capitalize(settings.biasMode)} AHT bias.</div>
      </article>
      <article class="calc-chip ${scenario.scenarioFteDelta > 0 ? "status-risk" : scenario.scenarioFteDelta < 0 ? "status-good" : "status-info"}">
        <div class="calc-chip-label">Scenario impact</div>
        <div class="calc-chip-value">${formatSignedNumber(scenario.scenarioFteDelta)} FTE</div>
        <div class="calc-chip-copy">Scenario requires ${formatOneDecimal(scenario.scenarioFTE)} FTE with ${formatPercent(scenario.scenarioSLA)} SLA.</div>
      </article>
    </div>
  `;
}

function renderMetricsTable() {
  const { metrics } = STATE.lastResult;
  const body = $("metricsBody");
  const foot = $("metricsFoot");

  const rows = STATE.rows.map((row) => {
    if (!row.include || !row.aVol || !row.aAHT) {
      return `
        <tr>
          <td class="cell-excluded">${escapeHtml(row.week)}</td>
          <td class="cell-excluded" colspan="4">Excluded from calculations</td>
        </tr>
      `;
    }

    const metric = metrics.perRow.find((entry) => entry.id === row.id);
    return `
      <tr>
        <td>${escapeHtml(row.week)}</td>
        <td class="${getErrorClass(metric.volError)}">${formatSignedPercent(metric.volError * 100)}</td>
        <td>${formatPercent(metric.absVolError * 100)}</td>
        <td class="${getAhtErrorClass(metric.ahtError)}">${formatSignedPercent(metric.ahtError * 100)}</td>
        <td>${formatPercent(metric.absAhtError * 100)}</td>
      </tr>
    `;
  }).join("");

  body.innerHTML = rows;
  foot.innerHTML = `
    <tr>
      <td>MAPE</td>
      <td colspan="2">${formatPercent(metrics.mapeVol)}</td>
      <td colspan="2">${formatPercent(metrics.mapeAht)}</td>
    </tr>
    <tr>
      <td>Overall Bias</td>
      <td colspan="2">${formatSignedPercent(STATE.lastResult.bias.overallVolBias * 100)}</td>
      <td colspan="2">${formatSignedPercent(STATE.lastResult.bias.overallAhtBias * 100)}</td>
    </tr>
    <tr>
      <td>Recent Bias</td>
      <td colspan="2">${formatSignedPercent(STATE.lastResult.bias.recentVolBias * 100)}</td>
      <td colspan="2">${formatSignedPercent(STATE.lastResult.bias.recentAhtBias * 100)}</td>
    </tr>
    <tr>
      <td>Weighted Bias</td>
      <td colspan="2">${formatSignedPercent(STATE.lastResult.bias.weightedVolBias * 100)}</td>
      <td colspan="2">${formatSignedPercent(STATE.lastResult.bias.weightedAhtBias * 100)}</td>
    </tr>
  `;
}

function renderEmptyState() {
  STATE.lastResult = null;
  $("outputGrid").innerHTML = '<div class="empty-state">Add included rows with actual volume and AHT above zero to generate a decision.</div>';
  $("insightsPanel").innerHTML = '<div class="empty-state small">Insights will appear after calculation.</div>';
  $("calcSummary").innerHTML = '<div class="empty-state small">Run a calculation to review the adjustment logic.</div>';
  $("metricsBody").innerHTML = "";
  $("metricsFoot").innerHTML = "";
  $("statusBadges").innerHTML = '<span class="badge">Waiting for calculation</span>';
  $("scenarioMessage").textContent = 'Scenario simulation will describe staffing impact after calculation.';
  resetKpis();
  renderAhtValidation();
}

function resetKpis() {
  [
    ["kpiConfidenceCard", "kv-confidence", "—", "kv-confidence-reason", "Waiting for calculation"],
    ["kpiBiasCard", "kv-bias", "—", "kv-bias-detail", "Bias direction pending"],
    ["kpiFteCard", "kv-fte", "—", "kv-fte-detail", "Staffing delta pending"],
    ["kpiSlaCard", "kv-sla", "—", "kv-sla-detail", "Service level pending"],
    ["kpiMapeCard", "kv-mape", "—", "kv-mape-detail", "Forecast accuracy pending"],
    ["kpiAhtBiasCard", "kv-aht-bias", "—", "kv-aht-bias-detail", "AHT bias pending"],
    ["kpiAhtMapeCard", "kv-aht-mape", "—", "kv-aht-mape-detail", "AHT accuracy pending"],
  ].forEach(([cardId, valueId, value, detailId, detail]) => {
    $(cardId).className = "kpi-card";
    $(valueId).textContent = value;
    $(detailId).textContent = detail;
  });
}

function calculateRequiredFTE(volume, aht, settings) {
  const productiveHours = settings.workHours * settings.occupancy * (1 - settings.shrinkage);
  if (!productiveHours || !volume || !aht) return 0;
  const workloadHours = (volume * aht) / 3600;
  return roundToOneDecimal(workloadHours / productiveHours);
}

function calculateTrafficIntensity(volume, aht, agents) {
  if (!agents) return 0;
  return (volume * aht) / (3600 * agents);
}

function estimateSLA(volume, aht, agents) {
  const trafficIntensity = calculateTrafficIntensity(volume, aht, agents);
  return clamp((1 - trafficIntensity) * 100, 0, 100);
}

function detectPattern(rows) {
  if (rows.length < 5) return "Not enough history to determine a stable demand pattern.";
  const volumes = rows.map((row) => row.aVol);
  const third = Math.floor(volumes.length / 3);
  const first = mean(volumes.slice(0, third || 1));
  const middle = mean(volumes.slice(third || 1, third * 2 || volumes.length - 1));
  const last = mean(volumes.slice(third * 2 || 1));
  if (last > first && last > middle) return "Demand is back-loaded, indicating higher pressure toward the most recent periods.";
  if (first > middle && first > last) return "Demand is front-loaded, indicating earlier periods ran hotter than recent ones.";
  if (middle > first && middle > last) return "Demand peaks in the middle of the observed range, suggesting cyclical fluctuation.";
  return "Demand pattern is relatively stable across the observed range.";
}

function getSlaStatus(sla) {
  if (sla > 85) return { label: "Healthy", icon: "🟢", level: "good" };
  if (sla >= 70) return { label: "Watch", icon: "🟡", level: "warn" };
  return { label: "At Risk", icon: "🔴", level: "risk" };
}

function statusFromSla(sla) {
  return `status-${getSlaStatus(sla).level}`;
}

function getErrorClass(value) {
  if (value > 0.001) return "cell-pos";
  if (value < -0.001) return "cell-neg";
  return "cell-neutral";
}

function getAhtErrorClass(value) {
  if (value < -0.001) return "cell-aht-under";
  if (value > 0.001) return "cell-aht-over";
  return "cell-neutral";
}

function weightedBias(values) {
  const totalWeight = values.reduce((sum, _, index) => sum + index + 1, 0);
  if (!totalWeight) return 0;
  return values.reduce((sum, value, index) => sum + value * (index + 1), 0) / totalWeight;
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function stdDev(values) {
  if (values.length < 2) return 0;
  const avg = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / values.length);
}

function divideByBias(value, bias) {
  return roundToOneDecimal(value / (1 + bias || 1));
}

function sanitizeAhtField(input) {
  if (!input.classList.contains("cell-fAHT") && !input.classList.contains("cell-aAHT")) return;

  const id = Number(input.dataset.id);
  const row = STATE.rows.find((entry) => entry.id === id);
  if (!row) return;

  const fallbackValue = 310;
  const numeric = Number(input.value);
  const safeValue = numeric >= 30 ? numeric : fallbackValue;
  const field = input.classList.contains("cell-fAHT") ? "fAHT" : "aAHT";

  row[field] = safeValue;
  input.value = safeValue;
  renderAhtValidation();
  runCalculations();
}

function renderAhtValidation() {
  const banner = $("ahtValidationBanner");
  if (!banner) return;

  const warnings = [];
  STATE.rows.forEach((row) => {
    const input = document.querySelector(`.cell-aAHT[data-id="${row.id}"]`);
    if (!input) return;

    const missing = !row.aAHT;
    const unrealistic = row.aAHT > 0 && (row.aAHT < 30 || row.aAHT > 2000);
    input.classList.toggle("input-invalid", missing || unrealistic);

    if (missing) warnings.push(`${row.week}: Actual AHT is missing or zero.`);
    if (unrealistic) warnings.push(`${row.week}: Actual AHT looks unrealistic (${row.aAHT} sec).`);
  });

  banner.classList.toggle("visible", warnings.length > 0);
  banner.textContent = warnings.length
    ? `AHT validation warning: ${warnings.join(" ")}`
    : "AHT validation checks will appear here when needed.";
}

function debounce(fn, wait) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function roundToOneDecimal(value) {
  return Math.round(value * 10) / 10;
}

function formatPercent(value) {
  return `${formatTwoDecimals(value)}%`;
}

function formatSignedPercent(value, decimals = 2) {
  const fixed = Number(value).toFixed(decimals);
  return `${Number(value) > 0 ? "+" : ""}${fixed}%`;
}

function formatOneDecimal(value) {
  return Number(value).toFixed(1);
}

function formatTwoDecimals(value) {
  return Number(value).toFixed(2);
}

function formatWhole(value) {
  return Math.round(Number(value)).toLocaleString();
}

function formatSignedNumber(value) {
  const rounded = roundToOneDecimal(Number(value));
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)}`;
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
