/*
 * Offer Odds: UI wiring
 * All math lives in math.js (window.OfferMath). This file only reads inputs,
 * calls the math, and draws tables and charts.
 */
(function () {
  "use strict";
  const M = window.OfferMath;
  const STORAGE_KEY = "offerOdds.v2";
  const OLD_KEY = "offerOdds.v1";
  const FIRM_DB = window.FIRM_DB || [];

  // Probabilities are stored in percent here (what the user types) and converted for the math.
  const DEFAULTS = {
    g: { hoursPerWeek: 8, weeks: 12, hoursPerApp: 1.5, target: 80 },
    tiers: [
      { name: "Bulge Bracket", firms: 10, p1Cold: 5, p1Net: 20, pSuperday: 40, pOffer: 30, netHours: 6, minApps: 5 },
      { name: "Elite Boutique", firms: 8, p1Cold: 4, p1Net: 18, pSuperday: 35, pOffer: 30, netHours: 6, minApps: 0 },
      { name: "Middle Market", firms: 20, p1Cold: 8, p1Net: 25, pSuperday: 45, pOffer: 35, netHours: 4, minApps: 0 },
      { name: "Regional Boutique", firms: 25, p1Cold: 12, p1Net: 30, pSuperday: 50, pOffer: 40, netHours: 3, minApps: 0 },
    ],
    firms: [], // named target firms: { name, tier (tier name), difficulty 1-5, network, mustApply, note, custom }
  };
  const DIFFICULTY_LABELS = { 1: "Easier than average", 2: "A bit easier", 3: "Average for its type", 4: "Harder", 5: "Much harder" };
  const NETWORK_LEVELS = ["Low", "Medium", "High"];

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
      // v1 saves (tiers only) still load, with an empty firm list
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(OLD_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.g && Array.isArray(s.tiers) && s.tiers.length) {
          if (!Array.isArray(s.firms)) s.firms = [];
          return s;
        }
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
  // Named firms for math.js: tier name -> tier index (firms whose tier no longer exists are left out)
  function mathFirms() {
    return state.firms
      .map((f) => ({
        name: f.name,
        tierIndex: state.tiers.findIndex((t) => t.name === f.tier),
        difficulty: clamp(Math.round(num(f.difficulty, 3)), 1, 5),
        network: NETWORK_LEVELS.includes(f.network) ? f.network : "Medium",
        mustApply: !!f.mustApply,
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
          if (f.key === "name") {
            const old = state.tiers[i].name;
            state.firms.forEach((fm) => { if (fm.tier === old) fm.tier = input.value; });
          }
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
        const removed = state.tiers[i].name;
        const before = state.firms.length;
        state.firms = state.firms.filter((fm) => fm.tier !== removed);
        state.tiers.splice(i, 1);
        renderTierTable();
        renderFirmTable();
        if (before !== state.firms.length) setFirmMsg(`Removed ${before - state.firms.length} firm(s) that were in the "${removed}" tier.`);
        update(true);
      });
      tdDel.appendChild(del);
      tr.appendChild(tdDel);
      body.appendChild(tr);
    });
  }

  function renderTierSelects() {
    const tierOpts = (prefix) => state.tiers.map((t, i) => `<option value="${prefix}${i}">${esc(t.name || "Tier " + (i + 1))}</option>`).join("");
    const odds = $("odds-tier"), prevOdds = odds.value;
    odds.innerHTML = tierOpts("");
    if (prevOdds !== "" && +prevOdds < state.tiers.length) odds.value = prevOdds;

    const fun = $("funnel-tier"), prevFun = fun.value;
    let html = `<optgroup label="Tiers">${tierOpts("t:")}</optgroup>`;
    if (state.firms.length) html += `<optgroup label="Your firms">` + state.firms.map((f, j) => `<option value="f:${j}">${esc(f.name)}</option>`).join("") + `</optgroup>`;
    fun.innerHTML = html;
    if ([...fun.options].some((o) => o.value === prevFun)) fun.value = prevFun;
  }

  /* ---------- Target firms ---------- */
  function setFirmMsg(text) { $("firm-msg").textContent = text || ""; }

  function renderFirmDatalist() {
    $("firm-db").innerHTML = FIRM_DB.map((f) => `<option value="${esc(f.name)}">${esc(f.tier)} · difficulty ${f.difficulty}/5</option>`).join("");
    $("firm-search").placeholder = `Search ${FIRM_DB.length} banks, e.g. Goldman Sachs, or type any firm`;
  }

  function defaultTierName(preferred) {
    if (state.tiers.some((t) => t.name === preferred)) return preferred;
    const mm = state.tiers.find((t) => /middle/i.test(t.name));
    return (mm || state.tiers[0]).name;
  }

  // Add a firm by name: built-in profile if we know it, otherwise a custom firm at tier average
  function addFirm(rawName) {
    const name = String(rawName || "").trim();
    if (!name) return false;
    if (state.firms.some((f) => f.name.toLowerCase() === name.toLowerCase())) { setFirmMsg(`${name} is already on your list.`); return false; }
    const known = FIRM_DB.find((f) => f.name.toLowerCase() === name.toLowerCase());
    if (known) {
      const tier = defaultTierName(known.tier);
      state.firms.push({ name: known.name, tier, difficulty: known.difficulty, network: known.network, mustApply: false, note: known.note, custom: false });
      setFirmMsg(tier === known.tier ? `Added ${known.name}.` : `Added ${known.name}. Its usual tier "${known.tier}" isn't in your tier table, so it was put in "${tier}".`);
    } else {
      const tier = defaultTierName("Middle Market");
      state.firms.push({ name, tier, difficulty: 3, network: "Medium", mustApply: false, note: "Custom firm: set its tier and difficulty.", custom: true });
      setFirmMsg(`${name} isn't in the built-in list, so it was added as a custom firm at "${tier}" average odds. Adjust its tier and difficulty.`);
    }
    return true;
  }

  function renderFirmTable() {
    const table = $("firm-table");
    if (!state.firms.length) {
      table.innerHTML = `<tr><td class="firm-empty">No banks added yet. That's fine: the plan above uses average odds for each type of bank. Add banks to get advice on specific ones.</td></tr>`;
      return;
    }
    const tierOptions = (cur) => state.tiers.map((t) => `<option ${t.name === cur ? "selected" : ""}>${esc(t.name)}</option>`).join("") +
      (state.tiers.some((t) => t.name === cur) ? "" : `<option selected value="">(pick a tier)</option>`);
    let html = `<tr><th>Bank</th><th>Type of bank</th><th title="Compared with the average bank of its type">How hard to get in</th><th title="How much networking raises your odds at this bank">Does networking help?</th><th title="Make the plan include this bank no matter what">Must apply</th><th title="Chance one application ends in an offer: applying cold → networking first">Offer chance<br>cold → networked</th><th>Recommendation</th><th></th></tr>`;
    state.firms.forEach((f, j) => {
      html += `<tr data-j="${j}">
        <td><span class="firm-name">${esc(f.name)}</span>${f.custom ? `<span class="tag-custom">custom</span>` : ""}<span class="firm-note">${esc(f.note || "")}</span></td>
        <td><select data-k="tier" aria-label="Tier for ${esc(f.name)}">${tierOptions(f.tier)}</select></td>
        <td><select data-k="difficulty" aria-label="Difficulty for ${esc(f.name)}">${[1, 2, 3, 4, 5].map((d) => `<option value="${d}" ${+f.difficulty === d ? "selected" : ""}>${DIFFICULTY_LABELS[d]}</option>`).join("")}</select></td>
        <td><select data-k="network" aria-label="Networking importance for ${esc(f.name)}">${NETWORK_LEVELS.map((n) => `<option ${f.network === n ? "selected" : ""}>${n}</option>`).join("")}</select></td>
        <td style="text-align:center"><input type="checkbox" data-k="mustApply" ${f.mustApply ? "checked" : ""} aria-label="Must apply to ${esc(f.name)}" /></td>
        <td id="firm-pc-${j}" class="nowrap">--</td><td id="firm-dec-${j}">--</td>
        <td><button class="icon-btn" data-del="${j}" title="Remove bank">×</button></td>
      </tr>`;
    });
    table.innerHTML = html;
  }

  // Fill in the read-only odds and the optimizer's decision for each firm
  function renderFirmOutputs(tiers, firms, decisions) {
    firms.forEach((f, j) => {
      const pc = $("firm-pc-" + j), dec = $("firm-dec-" + j);
      if (!pc) return;
      if (f.tierIndex < 0) { pc.textContent = "--"; dec.innerHTML = `<span class="decision skip">Pick a type</span>`; return; }
      const fo = M.funnel(M.firmOdds(f, tiers[f.tierIndex]));
      pc.textContent = `${pct(fo.cold, 2)} → ${pct(fo.net, 2)}`;
      const d = decisions ? decisions[j] : null;
      dec.innerHTML = !d ? "--" : d === "net" ? `<span class="decision net">Network, then apply</span>` : d === "cold" ? `<span class="decision cold">Apply cold</span>` : `<span class="decision skip">Skip</span>`;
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
  function renderFunnel(tiers, firms) {
    const sel = $("funnel-tier").value || "t:0";
    let t, subject, adjust = "";
    if (sel.startsWith("f:") && firms[+sel.slice(2)] && firms[+sel.slice(2)].tierIndex >= 0) {
      const fm = firms[+sel.slice(2)], base = tiers[fm.tierIndex];
      t = M.firmOdds(fm, base);
      subject = `${esc(fm.name)}`;
      adjust = `${fm.name} (${base.name}, difficulty ${fm.difficulty}/5, networking matters: ${fm.network}). ` +
        `P(1st round) cold = tier ${pct(base.p1Cold)} × ${t.difficultyMult} difficulty = ${pct(t.p1Cold)}. ` +
        `P(1st round) networked = tier ${pct(base.p1Net)} × ${t.difficultyMult} × ${t.networkMult} networking = ${pct(t.p1Net)}. ` +
        `Later stages use the ${base.name} tier's numbers. These adjustments are estimates.`;
    } else {
      t = tiers[+String(sel).replace("t:", "") || 0] || tiers[0];
      subject = `${esc(t.name)} firms`;
    }
    $("funnel-adjust").textContent = adjust;
    const f = M.funnel(t);
    const labels = ["You apply", "First-round interview", "Superday (final round)", "Offer"];
    const conds = ["", "chance", "chance after a first round", "chance after a superday"];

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
      ? `At <strong>${subject}</strong>, networking makes an offer <strong>${fmt(mult, 1)}x as likely</strong> per application (${pct(f.cold, 2)} → ${pct(f.net, 2)}), but costs <strong>${fmt(t.netHours, 1)} extra hours</strong>. The Best plan tab decides where that trade is worth it.`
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
    $("odds-need-label").textContent = `Applications needed for your ${pct(g.target, 0)} goal`;
    $("odds-need").textContent = Number.isFinite(need) ? need + (need > t.firms ? ` (only ${t.firms} banks exist)` : "") : "not reachable";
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
  function renderFormulation(tiers, firms, groups, g) {
    const H = g.hoursPerWeek * g.weeks;
    const sub = (i) => `<sub>${i + 1}</sub>`;
    const named = firms.filter((f) => f.tierIndex >= 0);
    if (!named.length) {
      // Tier-only model, written out in full
      const varsList = tiers.map((t, i) => `${esc(t.name)}: c${sub(i)} = cold apps, w${sub(i)} = networked apps`).join("<br>");
      const obj = tiers.map((t, i) => { const f = M.funnel(t); return `${f.cold.toFixed(4)} c${sub(i)} + ${f.net.toFixed(4)} w${sub(i)}`; }).join(" + ");
      const hrs = tiers.map((t, i) => `${fmt(g.hoursPerApp, 1)} c${sub(i)} + ${fmt(g.hoursPerApp + t.netHours, 1)} w${sub(i)}`).join(" + ");
      const lims = tiers.map((t, i) => `c${sub(i)} + w${sub(i)} ≤ ${t.firms}` + (t.minApps > 0 ? ` and ≥ ${t.minApps}` : "") + ` (${esc(t.name)})`).join("<br>");
      $("formulation").innerHTML = `
        <span class="lbl">Decision variables (integers)</span><p>${varsList}</p>
        <span class="lbl">Objective: maximize expected offers</span><p><code>Max ${obj}</code></p>
        <span class="lbl">Hours budget (${fmt(g.hoursPerWeek, 1)} hrs/week × ${g.weeks} weeks)</span><p><code>${hrs} ≤ ${fmt(H, 1)}</code></p>
        <span class="lbl">Firms available and your minimums</span><p><code>${lims}</code></p>
        <span class="lbl">Non-negativity and integrality</span><p><code>all c, w ≥ 0 and integer</code></p>`;
      return;
    }
    // With named firms: general form plus the numbers that matter
    const rest = tiers.map((t, i) => {
      const left = groups.find((gr) => gr.kind === "tier" && gr.tierIndex === i);
      return `c<sub>t</sub> + w<sub>t</sub> ≤ ${left ? left.firms : 0} other firms (${esc(t.name)})`;
    }).join("<br>");
    const mins = tiers.map((t) => (t.minApps > 0 ? `all ${esc(t.name)} apps ≥ ${t.minApps}` : null)).filter(Boolean);
    const must = named.filter((f) => f.mustApply).map((f) => `x + y = 1 (${esc(f.name)})`);
    const nFirmVars = 2 * named.length, nTierVars = 2 * tiers.length;
    const nSolverGroups = groups.filter((gr) => gr.kind === "firm").length;
    $("formulation").innerHTML = `
      <span class="lbl">Decision variables</span>
      <p>For each tier t: c<sub>t</sub>, w<sub>t</sub> = cold / networked apps to its <em>unnamed</em> firms (integers ≥ 0).<br>
      For each of your ${named.length} named firms f: x<sub>f</sub> = 1 if you apply cold, y<sub>f</sub> = 1 if you network and apply (binary 0/1).</p>
      <span class="lbl">Objective: maximize expected offers</span>
      <p><code>Max Σ<sub>t</sub> (pCold<sub>t</sub> c<sub>t</sub> + pNet<sub>t</sub> w<sub>t</sub>) + Σ<sub>f</sub> (pCold<sub>f</sub> x<sub>f</sub> + pNet<sub>f</sub> y<sub>f</sub>)</code></p>
      <span class="lbl">Hours budget (${fmt(g.hoursPerWeek, 1)} hrs/week × ${g.weeks} weeks)</span>
      <p><code>Σ<sub>t</sub> (${fmt(g.hoursPerApp, 1)} c<sub>t</sub> + (${fmt(g.hoursPerApp, 1)} + net hrs<sub>t</sub>) w<sub>t</sub>) + Σ<sub>f</sub> (${fmt(g.hoursPerApp, 1)} x<sub>f</sub> + (${fmt(g.hoursPerApp, 1)} + net hrs<sub>f</sub>) y<sub>f</sub>) ≤ ${fmt(H, 1)}</code></p>
      <span class="lbl">One application per named firm</span>
      <p><code>x<sub>f</sub> + y<sub>f</sub> ≤ 1 for every named firm${must.length ? "<br>" + must.join("<br>") : ""}</code></p>
      <span class="lbl">Unnamed firms left in each tier</span><p><code>${rest}</code></p>
      ${mins.length ? `<span class="lbl">Your tier minimums (named + unnamed)</span><p><code>${mins.join("<br>")}</code></p>` : ""}
      <span class="lbl">Integrality</span><p><code>c, w integer ≥ 0; x, y ∈ {0, 1}</code></p>
      <p class="note">${nFirmVars} binary + ${nTierVars} integer variables. Firms with identical profiles are interchangeable, so the solver treats them as ${nSolverGroups} groups instead of ${named.length} separate firms: same optimum, much faster.</p>`;
  }

  function renderOptimizer(tiers, firms, groups, g, sol) {
    renderFormulation(tiers, firms, groups, g);
    const table = $("plan-table");
    if (!sol.feasible) {
      table.innerHTML = "<tr><td>No plan fits. Your minimum applications or must-apply banks need more hours than you have, or more banks than exist. Add hours in Step 1 or lower the minimums under Advanced.</td></tr>";
      $("plan-callout").textContent = "";
      charts.plan.data.labels = [];
      charts.plan.data.datasets[0].data = [];
      charts.plan.update();
      return;
    }
    const decisions = M.planByFirm(groups, sol.plan);
    let rows = `<tr><th>Type of bank / bank</th><th>Apply cold</th><th>Network, then apply</th><th>Total applications</th><th>Hours</th><th>Offers expected</th></tr>`;
    const line = (label, c, w, hours, e, cls, tdCls) =>
      `<tr class="${cls || ""}"><td class="${tdCls || ""}">${label}</td><td>${c}</td><td>${w}</td><td>${c + w}</td><td>${fmt(hours, 1)}</td><td>${fmt(e, 3)}</td></tr>`;
    tiers.forEach((t, i) => {
      // Tier subtotal over every group in this tier
      let c = 0, w = 0, hrs = 0, e = 0;
      const detail = [];
      groups.forEach((gr, k) => {
        if (gr.tierIndex !== i) return;
        const pl = sol.plan[k], f = M.funnel(gr);
        c += pl.cold; w += pl.net;
        hrs += pl.cold * g.hoursPerApp + pl.net * (g.hoursPerApp + gr.netHours);
        e += pl.cold * f.cold + pl.net * f.net;
      });
      const namedHere = firms.map((f, j) => ({ f, j })).filter((x) => x.f.tierIndex === i);
      if (!namedHere.length) { rows += line(esc(t.name), c, w, hrs, e); return; }
      rows += line(esc(t.name), c, w, hrs, e, "tier-row");
      namedHere.forEach(({ f, j }) => {
        const fo = M.funnel(M.firmOdds(f, t)), d = decisions[j];
        const fc = d === "cold" ? 1 : 0, fw = d === "net" ? 1 : 0;
        detail.push(line(`${esc(f.name)} <span class="decision ${d}">${d === "net" ? "Network, then apply" : d === "cold" ? "Apply cold" : "Skip"}</span>`,
          fc, fw, fc * g.hoursPerApp + fw * (g.hoursPerApp + t.netHours), fc * fo.cold + fw * fo.net, "", "indent"));
      });
      const restK = groups.findIndex((gr) => gr.kind === "tier" && gr.tierIndex === i);
      if (restK >= 0) {
        const pl = sol.plan[restK], f = M.funnel(groups[restK]);
        detail.push(line(`Other ${esc(t.name)} banks (${groups[restK].firms} available)`, pl.cold, pl.net,
          pl.cold * g.hoursPerApp + pl.net * (g.hoursPerApp + t.netHours), pl.cold * f.cold + pl.net * f.net, "", "indent"));
      }
      rows += detail.join("");
    });
    const nNet = sol.plan.reduce((a, p) => a + p.net, 0);
    rows += `<tr class="total"><td>Total</td><td>${sol.totalApps - nNet}</td><td>${nNet}</td><td>${sol.totalApps}</td><td>${fmt(sol.hoursUsed, 1)}</td><td>${fmt(sol.expected, 3)}</td></tr>`;
    table.innerHTML = rows;

    // Explain the result with the best "expected offers per hour" options (named firms individually)
    const options = [];
    tiers.forEach((t, i) => {
      const f = M.funnel(t);
      const label = firms.some((x) => x.tierIndex === i) ? `other ${t.name} banks` : `${t.name} banks`;
      options.push({ label: `cold applications to ${label.replace(" firms", " banks")}`, rate: f.cold / g.hoursPerApp });
      options.push({ label: `networking with ${label.replace(" firms", " banks")}`, rate: f.net / (g.hoursPerApp + t.netHours) });
    });
    firms.forEach((fm) => {
      if (fm.tierIndex < 0) return;
      const t = tiers[fm.tierIndex], f = M.funnel(M.firmOdds(fm, t));
      options.push({ label: `a cold application to ${fm.name}`, rate: f.cold / g.hoursPerApp });
      options.push({ label: `networking with ${fm.name}`, rate: f.net / (g.hoursPerApp + t.netHours) });
    });
    options.sort((a, b) => b.rate - a.rate);
    $("plan-callout").innerHTML = `<strong>Why this plan?</strong> Your hours go furthest on <strong>${esc(options[0].label)}</strong>, then ${esc(options[1].label)}. The plan uses those first, until it runs out of banks or hours, while respecting your minimums. Result: your chance of at least one offer is <strong>${pct(sol.pAtLeastOne)}</strong>.`;

    const kMax = Math.max(4, cutoff(sol.distribution));
    const ks = Array.from({ length: kMax + 1 }, (_, k) => k);
    charts.plan.data.labels = ks.map(String);
    charts.plan.data.datasets[0].data = ks.map((k) => sol.distribution[k] || 0);
    charts.plan.data.datasets[0].backgroundColor = ks.map((k) => (k === 0 ? GRAY : NAVY));
    charts.plan.update();
    return decisions;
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

    let html = `<tr><th>Hours per week</th><th>Total hours</th><th>Offers expected</th><th>Chance of at least 1 offer</th><th>Extra offers from this hour/week</th></tr>`;
    rows.forEach((r) => {
      html += `<tr class="${r.hoursPerWeek === base ? "base" : ""}"><td>${r.hoursPerWeek}${r.hoursPerWeek === base ? " (current)" : ""}</td><td>${fmt(r.hoursPerWeek * g.weeks, 0)}</td>
        <td>${r.feasible ? fmt(r.expected, 3) : "no plan fits"}</td><td>${r.feasible ? pct(r.pAtLeastOne) : "--"}</td>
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
      text += `One more hour a week (<strong>${base} → ${base + 1}</strong>) raises your chance of at least one offer from <strong>${pct(cur.pAtLeastOne)} to ${pct(next.pAtLeastOne)}</strong> (+${fmt(next.expected - cur.expected, 2)} offers expected). `;
    }
    text += needH !== null
      ? `To reach your <strong>${pct(g.target, 0)}</strong> goal you need at least <strong>${needH} hours per week</strong> over ${g.weeks} weeks.`
      : `Your ${pct(g.target, 0)} goal isn't reachable with the banks available, even at 60 hours per week. Add banks or raise the odds under Advanced.`;
    $("sens-callout").innerHTML = text;
    return needH;
  }

  /* ---------- KPIs ---------- */
  function renderKpis(sol, g) {
    if (!sol.feasible) {
      ["kpi-p", "kpi-e", "kpi-apps", "kpi-hours"].forEach((id) => ($(id).textContent = "--"));
      $("kpi-p-sub").textContent = "no plan fits";
      return;
    }
    $("kpi-p").textContent = pct(sol.pAtLeastOne);
    $("kpi-p-sub").textContent = sol.pAtLeastOne >= g.target ? `meets your ${pct(g.target, 0)} goal` : `below your ${pct(g.target, 0)} goal`;
    $("kpi-e").textContent = fmt(sol.expected, 2);
    const nNet = sol.plan.reduce((a, p) => a + p.net, 0);
    $("kpi-apps").textContent = sol.totalApps;
    $("kpi-apps-sub").textContent = `${nNet} networked, ${sol.totalApps - nNet} cold`;
    $("kpi-hours").textContent = fmt(sol.hoursUsed, 1);
    $("kpi-hours-sub").textContent = `of ${fmt(sol.H, 0)} available`;
  }

  /* ---------- Plain-English summary ---------- */
  function renderSummary(sol, g, needH, firms, decisions) {
    const el = $("plan-summary");
    if (!sol.feasible) {
      el.innerHTML = `<strong>No plan fits your time.</strong> Your minimum applications or must-apply banks need more hours than you have. Add hours in Step 1, or lower the minimums under Advanced.`;
      return;
    }
    const nNet = sol.plan.reduce((a, p) => a + p.net, 0), nCold = sol.totalApps - nNet;
    const banks = (n) => n + (n === 1 ? " bank" : " banks");
    const parts = [];
    if (nNet) parts.push(`network with ${banks(nNet)}`);
    if (nCold) parts.push(`apply cold to ${banks(nCold)}`);
    const what = parts.length ? parts.join(" and ") : "send no applications";
    let text = `With <strong>${fmt(g.hoursPerWeek, 0)} hrs/week for ${g.weeks} weeks</strong>, your best plan is to <strong>${what}</strong>. ` +
      `That puts your <strong>chance of at least one offer at ${pct(sol.pAtLeastOne, 0)}</strong> (about ${fmt(sol.expected, 1)} offers on average). `;
    if (sol.pAtLeastOne >= g.target) text += `That meets your ${pct(g.target, 0)} goal.`;
    else if (needH !== null) text += `That's below your ${pct(g.target, 0)} goal. You'd need about <strong>${needH} hrs/week</strong> to reach it.`;
    else text += `Your ${pct(g.target, 0)} goal isn't reachable with these banks, even at 60 hrs/week.`;
    if (decisions && firms.length) {
      const pick = (d) => firms.map((f, j) => (decisions[j] === d ? esc(f.name) : null)).filter(Boolean);
      const net = pick("net"), cold = pick("cold"), skip = pick("skip");
      const bits = [];
      if (net.length) bits.push(`network with ${net.join(", ")}`);
      if (cold.length) bits.push(`apply cold to ${cold.join(", ")}`);
      if (skip.length) bits.push(`skip ${skip.join(", ")}`);
      text += `<br><span class="summary-firms">Your banks: ${bits.join("; ")}.</span>`;
    }
    el.innerHTML = text;
  }

  /* ---------- Main update ---------- */
  function update(namesChanged) {
    if (namesChanged) renderTierSelects();
    save();
    const tiers = mathTiers();
    const firms = mathFirms();
    const g = mathGlobals();
    // Named firms on top of tiers: each firm is its own 0/1 choice, the rest of each tier stays grouped
    const groups = M.expandForSolver(tiers, firms);
    const sol = M.solvePlan(groups, g);
    renderKpis(sol, g);
    renderFunnel(tiers, firms);
    renderOdds(tiers, g);
    const decisions = renderOptimizer(tiers, firms, groups, g, sol);
    renderFirmOutputs(tiers, firms, decisions);
    const needH = renderSensitivity(groups, g);
    renderSummary(sol, g, needH, firms, decisions);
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
      const firms = state.firms; // keep your firm list; reset only the assumptions
      state = clone(DEFAULTS);
      state.firms = firms.map((f) => Object.assign(f, { tier: defaultTierName(f.tier) }));
      renderGlobals();
      renderTierTable();
      renderFirmTable();
      update(true);
    });

    // Target firms
    const doAdd = () => {
      if (addFirm($("firm-search").value)) {
        $("firm-search").value = "";
        renderFirmTable();
        update(true);
      }
    };
    $("btn-add-firm").addEventListener("click", doAdd);
    $("firm-search").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doAdd(); } });
    $("btn-add-bb").addEventListener("click", () => {
      const before = state.firms.length;
      FIRM_DB.filter((f) => f.tier === "Bulge Bracket" && !state.firms.some((x) => x.name === f.name)).forEach((f) => addFirm(f.name));
      setFirmMsg(`Added ${state.firms.length - before} bulge bracket bank(s).`);
      renderFirmTable();
      update(true);
    });
    $("btn-clear-firms").addEventListener("click", () => {
      state.firms = [];
      setFirmMsg("Cleared your firm list.");
      renderFirmTable();
      update(true);
    });
    $("firm-table").addEventListener("change", (e) => {
      const tr = e.target.closest("tr[data-j]"), k = e.target.dataset.k;
      if (!tr || !k) return;
      const f = state.firms[+tr.dataset.j];
      f[k] = k === "mustApply" ? e.target.checked : k === "difficulty" ? +e.target.value : e.target.value;
      update(false);
    });
    $("firm-table").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-del]");
      if (!btn) return;
      const [gone] = state.firms.splice(+btn.dataset.del, 1);
      setFirmMsg(`Removed ${gone.name}.`);
      renderFirmTable();
      update(true);
    });

    const openTab = (name) => {
      document.querySelectorAll(".tab").forEach((b) => { const on = b.dataset.tab === name; b.classList.toggle("active", on); b.setAttribute("aria-selected", on); });
      document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + name));
      Object.values(charts).forEach((c) => c.resize());
    };
    document.querySelectorAll(".tab").forEach((btn) => btn.addEventListener("click", () => openTab(btn.dataset.tab)));
    document.querySelectorAll("[data-goto]").forEach((a) => a.addEventListener("click", () => openTab(a.dataset.goto)));
  }

  /* ---------- Start ---------- */
  renderGlobals();
  renderTierTable();
  renderFirmDatalist();
  renderFirmTable();
  renderTierSelects();
  makeCharts();
  bindEvents();
  update(false);
})();
