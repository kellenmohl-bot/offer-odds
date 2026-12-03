/*
 * Offer Odds: UI wiring
 * All math lives in math.js (window.OfferMath). This file only reads inputs,
 * calls the math, and draws tables and charts.
 */
(function () {
  "use strict";
  const M = window.OfferMath;
  const STORAGE_KEY = "offerOdds.v1";

  // Probabilities are stored in percent here (what the user types) and converted for the math.
  const DEFAULTS = {
    g: { hoursPerWeek: 8, weeks: 12, hoursPerApp: 1.5, target: 80 },
    tiers: [
      { name: "Bulge Bracket", firms: 10, p1Cold: 5, p1Net: 20, pSuperday: 40, pOffer: 30, netHours: 6, minApps: 5 },
      { name: "Elite Boutique", firms: 8, p1Cold: 4, p1Net: 18, pSuperday: 35, pOffer: 30, netHours: 6, minApps: 0 },
      { name: "Middle Market", firms: 20, p1Cold: 8, p1Net: 25, pSuperday: 45, pOffer: 35, netHours: 4, minApps: 0 },
      { name: "Regional Boutique", firms: 25, p1Cold: 12, p1Net: 30, pSuperday: 50, pOffer: 40, netHours: 3, minApps: 0 },
    ],
  };

  const TIER_FIELDS = [
    { key: "name", type: "text" },
    { key: "firms", step: 1, min: 0, max: 500, int: true },
    { key: "p1Cold", step: 0.5, min: 0, max: 100 },
    { key: "p1Net", step: 0.5, min: 0, max: 100 },
    { key: "pSuperday", step: 1, min: 0, max: 100 },
    { key: "pOffer", step: 1, min: 0, max: 100 },
    { key: "netHours", step: 0.5, min: 0, max: 100 },
    { key: "minApps", step: 1, min: 0, max: 500, int: true },
  ];

  let state = load();

  /* ---------- Persistence (light convenience only) ---------- */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.g && Array.isArray(s.tiers) && s.tiers.length) return s;
      }
    } catch (e) { /* storage unavailable: use defaults */ }
    return clone(DEFAULTS);
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  /* ---------- Helpers ---------- */
  const $ = (id) => document.getElementById(id);
  const num = (v, d) => (Number.isFinite(+v) ? +v : d);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pct = (x, d = 1) => (x * 100).toFixed(d) + "%";
  const fmt = (x, d = 2) => x.toFixed(d);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Convert the UI state into what math.js expects (decimals, clean numbers)
  function mathTiers() {
    return state.tiers.map((t) => ({
      name: t.name || "Tier",
      firms: Math.max(0, Math.round(num(t.firms, 0))),
      p1Cold: clamp(num(t.p1Cold, 0), 0, 100) / 100,
      p1Net: clamp(num(t.p1Net, 0), 0, 100) / 100,
      pSuperday: clamp(num(t.pSuperday, 0), 0, 100) / 100,
      pOffer: clamp(num(t.pOffer, 0), 0, 100) / 100,
      netHours: Math.max(0, num(t.netHours, 0)),
      minApps: Math.max(0, Math.round(num(t.minApps, 0))),
    }));
  }
  function mathGlobals() {
    return {
      hoursPerWeek: Math.max(0, num(state.g.hoursPerWeek, 0)),
      weeks: Math.max(1, num(state.g.weeks, 1)),
      hoursPerApp: Math.max(0.01, num(state.g.hoursPerApp, 1)),
      target: clamp(num(state.g.target, 80), 1, 99) / 100,
    };
  }

  /* ---------- Inputs ---------- */
  function renderGlobals() {
    $("g-hours").value = state.g.hoursPerWeek;
    $("g-weeks").value = state.g.weeks;
    $("g-happ").value = state.g.hoursPerApp;
    $("g-target").value = state.g.target;
  }

  function renderTierTable() {
    const body = $("tier-body");
    body.innerHTML = "";
    state.tiers.forEach((t, i) => {
      const tr = document.createElement("tr");
      TIER_FIELDS.forEach((f) => {
        const td = document.createElement("td");
        const input = document.createElement("input");
        input.type = f.type === "text" ? "text" : "number";
        if (f.type !== "text") { input.step = f.step; input.min = f.min; input.max = f.max; }
        input.value = t[f.key];
        input.setAttribute("aria-label", f.key + " for tier " + (i + 1));
        input.addEventListener("input", () => {
          state.tiers[i][f.key] = f.type === "text" ? input.value : input.value === "" ? "" : +input.value;
          scheduleUpdate(f.key === "name");
        });
        td.appendChild(input);
        tr.appendChild(td);
      });
      const tdDel = document.createElement("td");
      const del = document.createElement("button");
      del.className = "icon-btn";
      del.title = "Remove tier";
      del.textContent = "×";
      del.disabled = state.tiers.length <= 1;
      del.addEventListener("click", () => {
        state.tiers.splice(i, 1);
        renderTierTable();
        update(true);
      });
      tdDel.appendChild(del);
      tr.appendChild(tdDel);
      body.appendChild(tr);
    });
  }

  function renderTierSelects() {
    ["funnel-tier", "odds-tier"].forEach((id) => {
      const sel = $(id);
      const prev = sel.value;
      sel.innerHTML = state.tiers.map((t, i) => `<option value="${i}">${esc(t.name || "Tier " + (i + 1))}</option>`).join("");
      if (prev !== "" && +prev < state.tiers.length) sel.value = prev;
    });
  }

  let timer = null;
  function scheduleUpdate(namesChanged) {
    clearTimeout(timer);
    timer = setTimeout(() => update(namesChanged), 120);
  }

  /* ---------- Charts ---------- */
  const NAVY = "#0b2545", SLATE = "#8da9c4", MAIZE = "#e0a800", GRAY = "#c3ccd8";
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.color = "#5b6676";
  Chart.defaults.plugins.legend.labels.boxWidth = 12;

  const pctTick = (d) => (v) => (v * 100).toFixed(d) + "%";
  const charts = {};

  function makeCharts() {
    charts.funnel = new Chart($("chart-funnel"), {
      type: "bar",
      data: { labels: [], datasets: [
        { label: "Cold", data: [], backgroundColor: SLATE, borderRadius: 4 },
        { label: "Networked", data: [], backgroundColor: NAVY, borderRadius: 4 },
      ] },
      options: {
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, ticks: { callback: pctTick(1) }, title: { display: true, text: "P(offer) per application" } }, x: { grid: { display: false } } },
        plugins: { tooltip: { callbacks: { label: (c) => c.dataset.label + ": " + pct(c.raw, 2) } } },
      },
    });

    charts.odds = new Chart($("chart-odds"), {
      type: "bar",
      data: { labels: [], datasets: [{ label: "P(X = k)", data: [], backgroundColor: [], borderRadius: 4 }] },
      options: {
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, ticks: { callback: pctTick(0) }, title: { display: true, text: "Probability" } }, x: { grid: { display: false }, title: { display: true, text: "Number of offers (k)" } } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => "P(X = " + c.label + ") = " + pct(c.raw, 2) } } },
      },
    });

    charts.plan = new Chart($("chart-plan"), {
      type: "bar",
      data: { labels: [], datasets: [{ label: "P(total offers = k)", data: [], backgroundColor: [], borderRadius: 4 }] },
      options: {
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, ticks: { callback: pctTick(0) }, title: { display: true, text: "Probability" } }, x: { grid: { display: false }, title: { display: true, text: "Total offers (k)" } } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => "P(offers = " + c.label + ") = " + pct(c.raw, 2) } } },
      },
    });

    charts.sens = new Chart($("chart-sens"), {
      type: "line",
      data: { labels: [], datasets: [
        { label: "Expected offers", data: [], borderColor: NAVY, backgroundColor: NAVY, yAxisID: "y", tension: 0.25, pointRadius: [] },
        { label: "P(at least one offer)", data: [], borderColor: MAIZE, backgroundColor: MAIZE, yAxisID: "y1", tension: 0.25, pointRadius: [] },
      ] },
      options: {
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        scales: {
          x: { title: { display: true, text: "Hours per week" }, grid: { display: false } },
          y: { beginAtZero: true, position: "left", title: { display: true, text: "Expected offers" } },
          y1: { min: 0, max: 1, position: "right", grid: { drawOnChartArea: false }, ticks: { callback: pctTick(0) }, title: { display: true, text: "P(at least one offer)" } },
        },
        plugins: { tooltip: { callbacks: { label: (c) => c.dataset.yAxisID === "y1" ? c.dataset.label + ": " + pct(c.raw) : c.dataset.label + ": " + fmt(c.raw, 3) } } },
      },
    });
  }

  // Where to cut off a distribution chart: once the remaining tail is negligible
  function cutoff(dist) {
    let cum = 0;
    for (let k = 0; k < dist.length; k++) {
      cum += dist[k];
      if (cum > 0.9995) return Math.max(k, 3);
    }
    return dist.length - 1;
  }

  /* ---------- 1. Funnel ---------- */
  function renderFunnel(tiers) {
    const i = +$("funnel-tier").value || 0;
    const t = tiers[i];
    const f = M.funnel(t);
    const labels = ["Apply", "First round", "Superday", "Offer"];
    const conds = ["", "P(1st round)", "P(superday | 1st round)", "P(offer | superday)"];

    function bars(stages, condVals, cls) {
      return `<div class="${cls}">` + stages.map((v, s) => `
        <div class="stage">
          <div class="stage-top"><span>${labels[s]}${s ? ` <span class="cond">${conds[s]} = ${pct(condVals[s], 0)}</span>` : ""}</span><strong>${pct(v, s === 3 ? 2 : 1)}</strong></div>
          <div class="bar"><span style="width:${(v * 100).toFixed(2)}%"></span></div>
        </div>`).join("") + "</div>";
    }
    $("funnel-cold").innerHTML = bars(f.stagesCold, [1, t.p1Cold, t.pSuperday, t.pOffer], "cold");
    $("funnel-net").innerHTML = bars(f.stagesNet, [1, t.p1Net, t.pSuperday, t.pOffer], "net");
    $("formula-cold").textContent = `P(offer) = ${pct(t.p1Cold)} × ${pct(t.pSuperday)} × ${pct(t.pOffer)} = ${pct(f.cold, 2)}`;
    $("formula-net").textContent = `P(offer) = ${pct(t.p1Net)} × ${pct(t.pSuperday)} × ${pct(t.pOffer)} = ${pct(f.net, 2)}`;

    const mult = f.cold > 0 ? f.net / f.cold : null;
    $("funnel-callout").innerHTML = mult
      ? `At <strong>${esc(t.name)}</strong> firms, networking multiplies your odds per application by <strong>${fmt(mult, 1)}x</strong>, but it costs <strong>${fmt(t.netHours, 1)} extra hours</strong> per firm. The optimizer decides whether that trade is worth it.`
      : "";

    charts.funnel.data.labels = tiers.map((x) => x.name);
    charts.funnel.data.datasets[0].data = tiers.map((x) => M.funnel(x).cold);
    charts.funnel.data.datasets[1].data = tiers.map((x) => M.funnel(x).net);
    charts.funnel.update();
  }

  /* ---------- 2. Offer odds ---------- */
  function renderOdds(tiers, g) {
    const i = +$("odds-tier").value || 0;
    const type = $("odds-type").value;
    const n = +$("odds-n").value;
    $("odds-n-label").textContent = n;
    const t = tiers[i];
    const p = M.funnel(t)[type];
    const st = M.binomStats(n, p);
    const pAny = M.probAtLeastOne(n, p);
    const need = M.appsNeeded(p, g.target);

    $("odds-p").textContent = pct(pAny);
    $("odds-e").textContent = fmt(st.mean, 2);
    $("odds-sd").textContent = fmt(st.sd, 2);
    $("odds-need-label").textContent = `Apps needed for ${pct(g.target, 0)}`;
    $("odds-need").textContent = Number.isFinite(need) ? need + (need > t.firms ? ` (only ${t.firms} firms)` : "") : "not reachable";
    $("odds-need").style.fontSize = need > t.firms ? "18px" : "";

    $("odds-formula").textContent = `P(X ≥ 1) = 1 − (1 − ${p.toFixed(4)})^${n} = ${pct(pAny)}`;
    $("odds-excel").textContent = `=1-BINOM.DIST(0, ${n}, ${p.toFixed(4)}, 1)`;

    const kMax = Math.min(n, Math.max(4, cutoff(Array.from({ length: n + 1 }, (_, k) => M.binomPMF(k, n, p)))));
    const ks = Array.from({ length: kMax + 1 }, (_, k) => k);
    charts.odds.data.labels = ks.map(String);
    charts.odds.data.datasets[0].data = ks.map((k) => M.binomPMF(k, n, p));
    charts.odds.data.datasets[0].backgroundColor = ks.map((k) => (k === 0 ? GRAY : NAVY));
    charts.odds.update();
  }

  /* ---------- 3. Optimizer ---------- */
  function renderFormulation(tiers, g) {
    const H = g.hoursPerWeek * g.weeks;
    const sub = (i) => `<sub>${i + 1}</sub>`;
    const varsList = tiers.map((t, i) => `${esc(t.name)}: c${sub(i)} = cold apps, w${sub(i)} = networked apps`).join("<br>");
    const obj = tiers.map((t, i) => { const f = M.funnel(t); return `${f.cold.toFixed(4)} c${sub(i)} + ${f.net.toFixed(4)} w${sub(i)}`; }).join(" + ");
    const hrs = tiers.map((t, i) => `${fmt(g.hoursPerApp, 1)} c${sub(i)} + ${fmt(g.hoursPerApp + t.netHours, 1)} w${sub(i)}`).join(" + ");
    const firms = tiers.map((t, i) => `c${sub(i)} + w${sub(i)} ≤ ${t.firms}` + (t.minApps > 0 ? ` and ≥ ${t.minApps}` : "") + ` (${esc(t.name)})`).join("<br>");
    $("formulation").innerHTML = `
      <span class="lbl">Decision variables (integers)</span><p>${varsList}</p>
      <span class="lbl">Objective: maximize expected offers</span><p><code>Max ${obj}</code></p>
      <span class="lbl">Hours budget (${fmt(g.hoursPerWeek, 1)} hrs/week × ${g.weeks} weeks)</span><p><code>${hrs} ≤ ${fmt(H, 1)}</code></p>
      <span class="lbl">Firms available and your minimums</span><p><code>${firms}</code></p>
      <span class="lbl">Non-negativity and integrality</span><p><code>all c, w ≥ 0 and integer</code></p>`;
  }

  function renderOptimizer(tiers, g, sol) {
    renderFormulation(tiers, g);
    const table = $("plan-table");
    if (!sol.feasible) {
      table.innerHTML = "<tr><td>No feasible plan. Your minimum applications need more hours than your budget, or exceed the firms available.</td></tr>";
      $("plan-callout").textContent = "";
      charts.plan.data.labels = [];
      charts.plan.data.datasets[0].data = [];
      charts.plan.update();
      return;
    }
    let rows = `<tr><th>Tier</th><th>Cold</th><th>Networked</th><th>Total apps</th><th>Hours</th><th>E[offers]</th></tr>`;
    tiers.forEach((t, i) => {
      const f = M.funnel(t), pl = sol.plan[i];
      const hours = pl.cold * g.hoursPerApp + pl.net * (g.hoursPerApp + t.netHours);
      const e = pl.cold * f.cold + pl.net * f.net;
      rows += `<tr><td>${esc(t.name)}</td><td>${pl.cold}</td><td>${pl.net}</td><td>${pl.cold + pl.net}</td><td>${fmt(hours, 1)}</td><td>${fmt(e, 3)}</td></tr>`;
    });
    const nNet = sol.plan.reduce((a, p) => a + p.net, 0);
    rows += `<tr class="total"><td>Total</td><td>${sol.totalApps - nNet}</td><td>${nNet}</td><td>${sol.totalApps}</td><td>${fmt(sol.hoursUsed, 1)}</td><td>${fmt(sol.expected, 3)}</td></tr>`;
    table.innerHTML = rows;

    // Explain the result with the best "expected offers per hour" option
    const options = [];
    tiers.forEach((t, i) => {
      const f = M.funnel(t);
      options.push({ label: `cold applications to ${t.name}`, rate: f.cold / g.hoursPerApp });
      options.push({ label: `networked applications to ${t.name}`, rate: f.net / (g.hoursPerApp + t.netHours) });
    });
    options.sort((a, b) => b.rate - a.rate);
    $("plan-callout").innerHTML = `The best use of an hour is <strong>${esc(options[0].label)}</strong> at ${options[0].rate.toFixed(4)} expected offers per hour, followed by ${esc(options[1].label)} (${options[1].rate.toFixed(4)}). The optimizer trades these per-hour returns off against the firm limits and your minimums to fill the hours budget. This plan gives a <strong>${pct(sol.pAtLeastOne)}</strong> chance of at least one offer.`;

    const kMax = Math.max(4, cutoff(sol.distribution));
    const ks = Array.from({ length: kMax + 1 }, (_, k) => k);
    charts.plan.data.labels = ks.map(String);
    charts.plan.data.datasets[0].data = ks.map((k) => sol.distribution[k] || 0);
    charts.plan.data.datasets[0].backgroundColor = ks.map((k) => (k === 0 ? GRAY : NAVY));
    charts.plan.update();
  }

  /* ---------- 4. Sensitivity ---------- */
  function renderSensitivity(tiers, g) {
    const base = Math.round(g.hoursPerWeek);
    const rows = M.sensitivity(tiers, g, Math.max(0, base - 4), base + 6);
    charts.sens.data.labels = rows.map((r) => r.hoursPerWeek);
    charts.sens.data.datasets[0].data = rows.map((r) => r.expected);
    charts.sens.data.datasets[1].data = rows.map((r) => r.pAtLeastOne);
    const radius = rows.map((r) => (r.hoursPerWeek === base ? 7 : 3));
    charts.sens.data.datasets[0].pointRadius = radius;
    charts.sens.data.datasets[1].pointRadius = radius;
    charts.sens.update();

    let html = `<tr><th>Hours / week</th><th>Total hours</th><th>Expected offers</th><th>P(at least one offer)</th><th>Marginal value of the last hour/week</th></tr>`;
    rows.forEach((r) => {
      html += `<tr class="${r.hoursPerWeek === base ? "base" : ""}"><td>${r.hoursPerWeek}${r.hoursPerWeek === base ? " (current)" : ""}</td><td>${fmt(r.hoursPerWeek * g.weeks, 0)}</td>
        <td>${r.feasible ? fmt(r.expected, 3) : "infeasible"}</td><td>${r.feasible ? pct(r.pAtLeastOne) : "--"}</td>
        <td>${r.marginal === null ? "--" : "+" + fmt(r.marginal, 3) + " offers"}</td></tr>`;
    });
    $("sens-table").innerHTML = html;

    // Smallest weekly hours that reaches the target
    let needH = null;
    for (let h = 0; h <= 60; h++) {
      const s = M.solvePlan(tiers, Object.assign({}, g, { hoursPerWeek: h }));
      if (s.feasible && s.pAtLeastOne >= g.target) { needH = h; break; }
    }
    const cur = rows.find((r) => r.hoursPerWeek === base);
    const next = rows.find((r) => r.hoursPerWeek === base + 1);
    let text = "";
    if (cur && next && cur.feasible && next.feasible) {
      text += `Going from <strong>${base} to ${base + 1} hours per week</strong> adds <strong>${fmt(next.expected - cur.expected, 3)} expected offers</strong> and moves P(at least one offer) from ${pct(cur.pAtLeastOne)} to ${pct(next.pAtLeastOne)}. `;
    }
    text += needH !== null
      ? `To reach your <strong>${pct(g.target, 0)}</strong> target you need at least <strong>${needH} hours per week</strong> over ${g.weeks} weeks.`
      : `Your ${pct(g.target, 0)} target is not reachable with the firms available, even at 60 hours per week. Add firms or raise your stage probabilities.`;
    $("sens-callout").innerHTML = text;
  }

  /* ---------- KPIs ---------- */
  function renderKpis(sol, g) {
    if (!sol.feasible) {
      ["kpi-p", "kpi-e", "kpi-apps", "kpi-hours"].forEach((id) => ($(id).textContent = "--"));
      $("kpi-p-sub").textContent = "no feasible plan";
      return;
    }
    $("kpi-p").textContent = pct(sol.pAtLeastOne);
    $("kpi-p-sub").textContent = sol.pAtLeastOne >= g.target ? `meets your ${pct(g.target, 0)} target` : `below your ${pct(g.target, 0)} target`;
    $("kpi-e").textContent = fmt(sol.expected, 2);
    const nNet = sol.plan.reduce((a, p) => a + p.net, 0);
    $("kpi-apps").textContent = sol.totalApps;
    $("kpi-apps-sub").textContent = `${nNet} networked, ${sol.totalApps - nNet} cold`;
    $("kpi-hours").textContent = fmt(sol.hoursUsed, 1);
    $("kpi-hours-sub").textContent = `of ${fmt(sol.H, 0)} available`;
  }

  /* ---------- Main update ---------- */
  function update(namesChanged) {
    if (namesChanged) renderTierSelects();
    save();
    const tiers = mathTiers();
    const g = mathGlobals();
    const sol = M.solvePlan(tiers, g);
    renderKpis(sol, g);
    renderFunnel(tiers);
    renderOdds(tiers, g);
    renderOptimizer(tiers, g, sol);
    renderSensitivity(tiers, g);
  }

  /* ---------- Events ---------- */
  function bindEvents() {
    [["g-hours", "hoursPerWeek"], ["g-weeks", "weeks"], ["g-happ", "hoursPerApp"], ["g-target", "target"]].forEach(([id, key]) => {
      $(id).addEventListener("input", (e) => { state.g[key] = e.target.value === "" ? "" : +e.target.value; scheduleUpdate(false); });
    });
    ["funnel-tier", "odds-tier", "odds-type"].forEach((id) => $(id).addEventListener("change", () => update(false)));
    $("odds-n").addEventListener("input", () => renderOdds(mathTiers(), mathGlobals()));

    $("btn-add").addEventListener("click", () => {
      state.tiers.push({ name: "New tier", firms: 5, p1Cold: 5, p1Net: 20, pSuperday: 40, pOffer: 30, netHours: 5, minApps: 0 });
      renderTierTable();
      update(true);
    });
    $("btn-reset").addEventListener("click", () => {
      state = clone(DEFAULTS);
      renderGlobals();
      renderTierTable();
      update(true);
    });

    document.querySelectorAll(".tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((b) => { b.classList.toggle("active", b === btn); b.setAttribute("aria-selected", b === btn); });
        document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + btn.dataset.tab));
        Object.values(charts).forEach((c) => c.resize());
      });
    });
  }

  /* ---------- Start ---------- */
  renderGlobals();
  renderTierTable();
  renderTierSelects();
  makeCharts();
  bindEvents();
  update(false);
})();
