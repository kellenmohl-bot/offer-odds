/*
 * Offer Odds: math engine
 * Pure functions only (no DOM). Works in the browser (window.OfferMath)
 * and in Node (module.exports) so the same code is tested in both places.
 *
 * Concepts:
 *   funnel()            -> conditional probability
 *   binom*()            -> binomial distribution
 *   pipeline*()         -> independence + sum of independent Bernoulli trials
 *   solvePlan()         -> integer programming
 *   sensitivity()       -> what-if analysis by re-solving
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("javascript-lp-solver"));
  } else {
    root.OfferMath = factory(root.solver);
  }
})(typeof self !== "undefined" ? self : this, function (lpSolver) {
  "use strict";

  /* ---------- Binomial distribution ---------- */

  // ln(n!) computed by summing logs; exact enough for n in the thousands.
  const lnFactCache = [0];
  function lnFact(n) {
    for (let i = lnFactCache.length; i <= n; i++) {
      lnFactCache[i] = lnFactCache[i - 1] + Math.log(i);
    }
    return lnFactCache[n];
  }

  function lnChoose(n, k) {
    return lnFact(n) - lnFact(k) - lnFact(n - k);
  }

  // P(X = k), same as Excel BINOM.DIST(k, n, p, 0)
  function binomPMF(k, n, p) {
    if (k < 0 || k > n || !Number.isInteger(k)) return 0;
    if (p === 0) return k === 0 ? 1 : 0;
    if (p === 1) return k === n ? 1 : 0;
    return Math.exp(lnChoose(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p));
  }

  // P(X <= k), same as Excel BINOM.DIST(k, n, p, 1)
  function binomCDF(k, n, p) {
    if (k < 0) return 0;
    if (k >= n) return 1;
    let s = 0;
    for (let i = 0; i <= k; i++) s += binomPMF(i, n, p);
    return Math.min(1, s);
  }

  function binomStats(n, p) {
    return { mean: n * p, sd: Math.sqrt(n * p * (1 - p)) };
  }

  // P(X >= 1) = 1 - P(X = 0) = 1 - (1 - p)^n
  function probAtLeastOne(n, p) {
    return 1 - Math.pow(1 - p, n);
  }

  // Smallest n with 1 - (1 - p)^n >= target  ->  n = ceil( ln(1 - target) / ln(1 - p) )
  function appsNeeded(p, target) {
    if (p <= 0) return Infinity;
    if (p >= 1) return 1;
    if (target <= 0) return 0;
    if (target >= 1) return Infinity;
    // small epsilon guards against floating point landing a hair above an integer
    return Math.ceil(Math.log(1 - target) / Math.log(1 - p) - 1e-9);
  }

  /* ---------- Recruiting funnel (conditional probability) ---------- */

  // P(offer per application) = P(1st round) x P(superday | 1st round) x P(offer | superday)
  function funnel(tier) {
    const later = tier.pSuperday * tier.pOffer;
    return {
      cold: tier.p1Cold * later,
      net: tier.p1Net * later,
      stagesCold: [1, tier.p1Cold, tier.p1Cold * tier.pSuperday, tier.p1Cold * later],
      stagesNet: [1, tier.p1Net, tier.p1Net * tier.pSuperday, tier.p1Net * later],
    };
  }

  /* ---------- Full pipeline (independent, unequal probabilities) ---------- */

  // P(at least one success) across independent trials with probabilities probs[]
  function pipelineAtLeastOne(probs) {
    let pNone = 1;
    for (const p of probs) pNone *= 1 - p;
    return 1 - pNone;
  }

  // Exact distribution of the total number of offers, built one application at a time.
  // dist[k] = P(total offers = k). With all probs equal this is exactly the binomial.
  function pipelineDistribution(probs) {
    let dist = [1];
    for (const p of probs) {
      const next = new Array(dist.length + 1).fill(0);
      for (let k = 0; k < dist.length; k++) {
        next[k] += dist[k] * (1 - p);
        next[k + 1] += dist[k] * p;
      }
      dist = next;
    }
    return dist;
  }

  // Turn a plan (cold / networked counts per tier) into the list of per-application probabilities
  function planToProbs(plan, tiers) {
    const probs = [];
    tiers.forEach((t, i) => {
      const f = funnel(t);
      for (let j = 0; j < plan[i].cold; j++) probs.push(f.cold);
      for (let j = 0; j < plan[i].net; j++) probs.push(f.net);
    });
    return probs;
  }

  /* ---------- Specific firms (on top of tiers) ---------- */
  /*
   * A named firm starts from its tier's odds and is adjusted by its profile:
   *   difficulty 1..5 scales P(1st round)          (3 = tier average)
   *   networking Low/Medium/High scales the networked P(1st round) further
   * Later stages and networking hours come from the tier.
   */
  const DIFFICULTY_MULT = { 1: 1.5, 2: 1.25, 3: 1, 4: 0.75, 5: 0.5 };
  const NETWORK_MULT = { Low: 0.85, Medium: 1, High: 1.15 };

  /*
   * Networking you've ALREADY done with a bank (illustrative estimates).
   * The base plan assumes you will network a typical amount. Logging calls you've had
   * adjusts that bank's P(1st round): more and better calls help, bad calls hurt.
   * The effect is scaled by how much networking matters at that bank.
   *   multiplier = 1 + weight[bank networking importance] x effect[calls][quality]
   * Design rules: more calls of the same quality help more; good > average;
   * 1-3 GOOD calls beat 4+ AVERAGE calls; bad calls lower your odds.
   */
  const CALL_EFFECT = {
    "0": { bad: 0, average: 0, good: 0 },
    "1-3": { bad: -0.15, average: 0.1, good: 0.3 },
    "4+": { bad: -0.25, average: 0.2, good: 0.45 },
  };
  const NETWORK_WEIGHT = { Low: 0.5, Medium: 1, High: 1.5 };

  // history = { calls: "0" | "1-3" | "4+", quality: "bad" | "average" | "good" }
  function networkingMultiplier(network, history) {
    if (!history || !CALL_EFFECT[history.calls]) return 1;
    const e = CALL_EFFECT[history.calls][history.quality || "average"];
    const w = NETWORK_WEIGHT[network] === undefined ? 1 : NETWORK_WEIGHT[network];
    return Math.max(0.5, 1 + w * (e || 0));
  }

  function firmOdds(firm, tier) {
    const dm = DIFFICULTY_MULT[firm.difficulty] || 1;
    const nm = NETWORK_MULT[firm.network] || 1;
    const p1Cold = Math.min(0.95, tier.p1Cold * dm);
    const hm = networkingMultiplier(firm.network, firm.history);
    const p1Net = Math.min(0.95, Math.max(p1Cold, tier.p1Net * dm * nm) * hm);
    return {
      name: firm.name,
      p1Cold,
      p1Net,
      pSuperday: tier.pSuperday,
      pOffer: tier.pOffer,
      netHours: tier.netHours,
      difficultyMult: dm,
      networkMult: nm,
      historyMult: hm,
    };
  }

  /*
   * Turn tiers + named firms into the groups the integer program works on.
   *   Named firms with the same tier, difficulty, networking and must-apply setting are
   *   interchangeable, so they share one group whose capacity is how many there are
   *   (c + w <= count, and = count if they are must-apply). This gives exactly the same
   *   optimum as one 0/1 pair per firm, but avoids a huge symmetric branch-and-bound search.
   *   The rest of each tier is one group of unnamed firms at the tier's average odds.
   * Every group remembers its tier so tier minimums count named and unnamed firms together.
   * With no named firms this returns the tiers unchanged (same results as tier-only mode).
   */
  function expandForSolver(tiers, firms, opts) {
    const o = opts || {};
    const groups = [];
    tiers.forEach((t, i) => {
      const minApps = o.ignoreTierMins ? 0 : t.minApps || 0;
      const named = (firms || []).map((f, j) => ({ f, j })).filter((x) => x.f.tierIndex === i);
      const byProfile = new Map();
      named.forEach(({ f, j }) => {
        const h = f.history && f.history.calls && f.history.calls !== "0" ? f.history.calls + ":" + (f.history.quality || "average") : "none";
        const key = [f.difficulty, f.network, !!f.mustApply, h].join("|");
        if (!byProfile.has(key)) {
          byProfile.set(key, Object.assign(firmOdds(f, t), {
            firms: 0, minFirms: 0, tierIndex: i, minApps, kind: "firm",
            firmIndices: [], mustApply: !!f.mustApply, networkOnly: !!o.networkOnly,
          }));
        }
        const gr = byProfile.get(key);
        gr.firms += 1;
        if (gr.mustApply) gr.minFirms += 1;
        gr.firmIndices.push(j);
        gr.name = gr.firmIndices.length === 1 ? f.name : gr.firmIndices.length + " firms like " + gr.name.replace(/^\d+ firms like /, "");
      });
      byProfile.forEach((gr) => groups.push(gr));
      if (o.namedOnly) return; // universe = the named banks only (no unnamed remainder)
      groups.push(Object.assign({}, t, {
        name: named.length ? "Other " + t.name + " firms" : t.name,
        firms: Math.max(0, t.firms - named.length),
        tierIndex: i, minApps, kind: "tier", networkOnly: !!o.networkOnly,
      }));
    });
    return groups;
  }

  // Map a solved plan back to each named firm: "net", "cold" or "skip".
  // Firms inside one group are identical, so the first w get networked, the next c cold.
  function planByFirm(groups, plan) {
    const out = {};
    groups.forEach((gr, i) => {
      if (gr.kind !== "firm") return;
      let w = plan[i].net, c = plan[i].cold;
      gr.firmIndices.forEach((j) => {
        if (w > 0) { out[j] = "net"; w--; } else if (c > 0) { out[j] = "cold"; c--; } else out[j] = "skip";
      });
    });
    return out;
  }

  // Tier minimums: groups that share a tierIndex share one "at least minApps" constraint.
  function tierMinimums(groups) {
    const mins = {};
    groups.forEach((t, i) => {
      const k = t.tierIndex === undefined ? i : t.tierIndex;
      mins[k] = Math.max(mins[k] || 0, t.minApps || 0);
    });
    return mins;
  }

  /* ---------- Integer program ---------- */
  /*
   * Decision variables (integer, >= 0), for each group i (a tier, or one named firm):
   *   c_i = cold applications, w_i = networked applications
   * Maximize   sum_i ( c_i * pCold_i + w_i * pNet_i )                 (expected offers)
   * Subject to sum_i ( c_i * hApp + w_i * (hApp + hNet_i) ) <= H         (hours budget)
   *            c_i + w_i <= firms_i      (firms available; = 1 for a named firm, so c, w are binary)
   *            c_i + w_i >= 1 per firm   (named firms you marked "must apply")
   *            sum over a tier (c + w) >= minApps_tier                  (your minimums)
   */
  function buildModel(tiers, g) {
    const H = g.hoursPerWeek * g.weeks;
    const model = {
      optimize: "expected",
      opType: "max",
      timeout: 3000, // safety cap (ms) on branch and bound; normal models solve in a few ms
      constraints: { hours: { max: H } },
      variables: {},
      ints: {},
    };
    const mins = tierMinimums(tiers);
    Object.keys(mins).forEach((k) => { if (mins[k] > 0) model.constraints["tier_" + k] = { min: mins[k] }; });
    tiers.forEach((t, i) => {
      const f = funnel(t);
      const firmKey = "firms_" + i;
      const tierKey = "tier_" + (t.tierIndex === undefined ? i : t.tierIndex);
      model.constraints[firmKey] = { max: t.firms };
      const minFirms = t.minFirms !== undefined ? t.minFirms : t.mustApply ? 1 : 0;
      if (minFirms > 0) model.constraints[firmKey].min = minFirms;
      if (!t.networkOnly) {
        // Cold applications only exist when the group allows them (network-only mode has none)
        model.variables["c_" + i] = { expected: f.cold, hours: g.hoursPerApp, [firmKey]: 1, [tierKey]: 1 };
        model.ints["c_" + i] = 1;
      }
      model.variables["w_" + i] = { expected: f.net, hours: g.hoursPerApp + t.netHours, [firmKey]: 1, [tierKey]: 1 };
      model.ints["w_" + i] = 1;
    });
    return { model, H };
  }

  function solvePlan(tiers, g) {
    const { model, H } = buildModel(tiers, g);
    const r = lpSolver.Solve(model);
    if (!r.feasible) {
      return { feasible: false, H };
    }
    const plan = tiers.map((t, i) => ({
      cold: Math.round(r["c_" + i] || 0),
      net: Math.round(r["w_" + i] || 0),
    }));
    return summarizePlan(plan, tiers, g, H);
  }

  function summarizePlan(plan, tiers, g, H) {
    let hours = 0, expected = 0;
    tiers.forEach((t, i) => {
      const f = funnel(t);
      hours += plan[i].cold * g.hoursPerApp + plan[i].net * (g.hoursPerApp + t.netHours);
      expected += plan[i].cold * f.cold + plan[i].net * f.net;
    });
    const probs = planToProbs(plan, tiers);
    return {
      feasible: true,
      plan,
      hoursUsed: hours,
      H,
      expected,
      pAtLeastOne: pipelineAtLeastOne(probs),
      distribution: pipelineDistribution(probs),
      totalApps: probs.length,
    };
  }

  // Brute force over every integer plan. Only for tiny test cases (used to verify the solver).
  function bruteForce(tiers, g) {
    const H = g.hoursPerWeek * g.weeks;
    const mins = tierMinimums(tiers);
    let best = null;
    function rec(i, plan) {
      if (i === tiers.length) {
        const counts = {};
        plan.forEach((p, j) => {
          const k = tiers[j].tierIndex === undefined ? j : tiers[j].tierIndex;
          counts[k] = (counts[k] || 0) + p.cold + p.net;
        });
        if (Object.keys(mins).some((k) => (counts[k] || 0) < mins[k])) return;
        const s = summarizePlan(plan, tiers, g, H);
        if (s.hoursUsed <= H + 1e-9 && (!best || s.expected > best.expected + 1e-12)) best = s;
        return;
      }
      const t = tiers[i];
      for (let c = 0; c <= (t.networkOnly ? 0 : t.firms); c++) {
        for (let w = 0; c + w <= t.firms; w++) {
          const minFirms = t.minFirms !== undefined ? t.minFirms : t.mustApply ? 1 : 0;
          if (c + w < minFirms) continue;
          rec(i + 1, plan.concat([{ cold: c, net: w }]));
        }
      }
    }
    rec(0, []);
    return best || { feasible: false, H };
  }

  /* ---------- Profile-based prediction (network for every job) ---------- */
  /*
   * A short "about you" quiz becomes one multiplier on P(1st round): average applicant = 1.0x.
   * Later stages are unchanged. PROFILE_FACTORS are the ASSUMED effects used only to
   * generate the simulated data; the app uses the effects FITTED by regression below.
   */
  const PROFILE_FACTORS = {
    school: { target: 1.3, semiTarget: 1.0, nonTarget: 0.65 },
    gpa: { "3.8+": 1.2, "3.5-3.79": 1.0, "3.2-3.49": 0.8, "<3.2": 0.55 },
    year: { junior: 1.0, sophomore: 0.85, senior: 0.9 },
    experience: { ibPe: 1.35, finance: 1.15, club: 1.0, none: 0.85 },
  };
  const AVERAGE_PROFILE = { school: "semiTarget", gpa: "3.5-3.79", year: "junior", experience: "club" };
  const PROFILE_MIN = 0.3, PROFILE_MAX = 2.5;

  /* ---------- Prediction model: simulated data + multiple regression ---------- */
  /*
   * SIMULATED DATA. No public dataset links student profiles to IB interview rates, so we
   * simulate past candidates: each one networks + applies to some banks and lands some
   * first-round interviews. The simulation uses ASSUMED effects (PROFILE_FACTORS above) plus
   * random candidate-to-candidate noise. We then FIT a multiple regression to that data and
   * the app uses the FITTED effects. With real outcome data, only the data step would change.
   *
   * Model (log-linear multiple regression with dummy variables):
   *   ln(first-round rate) = b0 + b_school + b_gpa + b_year + b_experience + error
   *   => P(1st round) = base x exp(b_school) x exp(b_gpa) x exp(b_year) x exp(b_experience)
   * so exp(b) is each answer's multiplier versus the average applicant.
   */
  const SIM_WEIGHTS = {
    school: { target: 0.3, semiTarget: 0.4, nonTarget: 0.3 },
    gpa: { "3.8+": 0.25, "3.5-3.79": 0.35, "3.2-3.49": 0.25, "<3.2": 0.15 },
    year: { junior: 0.6, sophomore: 0.25, senior: 0.15 },
    experience: { ibPe: 0.15, finance: 0.25, club: 0.35, none: 0.25 },
  };
  const SIM_BASE_RATE = 0.22; // assumed networked first-round rate for the average applicant
  const SIM_NOISE_SD = 0.25;  // unobserved candidate quality (lognormal)

  // Small seeded random number generator so the simulated data are identical on every load.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function simulateCandidates(n, seed) {
    const rand = mulberry32(seed === undefined ? 2026 : seed);
    const pick = (weights) => {
      let u = rand(), last;
      for (const k in weights) { last = k; u -= weights[k]; if (u < 0) return k; }
      return last;
    };
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    const rows = [];
    for (let i = 0; i < (n || 1500); i++) {
      const c = { id: i + 1 };
      let m = 1;
      Object.keys(SIM_WEIGHTS).forEach((k) => { c[k] = pick(SIM_WEIGHTS[k]); m *= PROFILE_FACTORS[k][c[k]]; });
      const p = Math.min(0.95, SIM_BASE_RATE * m * Math.exp(SIM_NOISE_SD * gauss()));
      c.applications = 15 + Math.floor(rand() * 21); // 15..35 networked applications
      c.firstRounds = 0;
      for (let j = 0; j < c.applications; j++) if (rand() < p) c.firstRounds++;
      rows.push(c);
    }
    return rows;
  }

  // Ordinary least squares via the normal equations (X'X) b = X'y.
  function olsFit(X, y) {
    const n = X.length, k = X[0].length;
    const A = Array.from({ length: k }, () => new Array(k).fill(0)), r = new Array(k).fill(0);
    for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) {
      r[a] += X[i][a] * y[i];
      for (let b = 0; b < k; b++) A[a][b] += X[i][a] * X[i][b];
    }
    // Invert X'X with Gauss-Jordan (k is small), then b = (X'X)^-1 X'y
    const inv = A.map((row, i) => row.concat(Array.from({ length: k }, (_, j) => (i === j ? 1 : 0))));
    for (let c = 0; c < k; c++) {
      let piv = c;
      for (let i = c + 1; i < k; i++) if (Math.abs(inv[i][c]) > Math.abs(inv[piv][c])) piv = i;
      [inv[c], inv[piv]] = [inv[piv], inv[c]];
      const d = inv[c][c];
      for (let j = 0; j < 2 * k; j++) inv[c][j] /= d;
      for (let i = 0; i < k; i++) if (i !== c) {
        const f = inv[i][c];
        for (let j = 0; j < 2 * k; j++) inv[i][j] -= f * inv[c][j];
      }
    }
    const XtXinv = inv.map((row) => row.slice(k));
    const coef = XtXinv.map((row) => row.reduce((s, v, j) => s + v * r[j], 0));
    const yHat = X.map((row) => row.reduce((s, v, j) => s + v * coef[j], 0));
    const mean = y.reduce((a, b) => a + b, 0) / n;
    const sse = y.reduce((s, v, i) => s + (v - yHat[i]) ** 2, 0);
    const sst = y.reduce((s, v) => s + (v - mean) ** 2, 0);
    const s2 = sse / (n - k);
    const se = XtXinv.map((row, j) => Math.sqrt(s2 * row[j]));
    return { coef, se, r2: 1 - sse / sst, n, k, sse };
  }

  // Fit the profile model: dummy variables vs. the average applicant (the baseline category).
  function fitProfileModel(rows) {
    const terms = [];
    Object.keys(PROFILE_FACTORS).forEach((k) => Object.keys(PROFILE_FACTORS[k]).forEach((v) => {
      if (v !== AVERAGE_PROFILE[k]) terms.push([k, v]);
    }));
    const X = rows.map((c) => [1].concat(terms.map(([k, v]) => (c[k] === v ? 1 : 0))));
    // +0.5 / +1 smoothing so a candidate with zero first rounds still has a finite log rate
    const y = rows.map((c) => Math.log((c.firstRounds + 0.5) / (c.applications + 1)));
    const fit = olsFit(X, y);
    const factors = {};
    Object.keys(PROFILE_FACTORS).forEach((k) => {
      factors[k] = {};
      Object.keys(PROFILE_FACTORS[k]).forEach((v) => { factors[k][v] = 1; });
    });
    const table = [{ term: "Intercept (average applicant)", coef: fit.coef[0], se: fit.se[0], t: fit.coef[0] / fit.se[0], multiplier: Math.exp(fit.coef[0]) }];
    terms.forEach(([k, v], j) => {
      const b = fit.coef[j + 1];
      factors[k][v] = Math.exp(b);
      table.push({ variable: k, level: v, term: k + " = " + v, coef: b, se: fit.se[j + 1], t: b / fit.se[j + 1], multiplier: Math.exp(b), assumed: PROFILE_FACTORS[k][v] });
    });
    return { factors, baseRate: Math.exp(fit.coef[0]), table, r2: fit.r2, n: fit.n, k: fit.k };
  }

  const SIMULATED_DATA = simulateCandidates(1500, 2026);
  const FITTED_MODEL = fitProfileModel(SIMULATED_DATA);

  function candidatesToCSV(rows) {
    const cols = ["id", "school", "gpa", "year", "experience", "applications", "firstRounds"];
    return cols.join(",") + "\n" + rows.map((r) => cols.map((c) => r[c]).join(",")).join("\n") + "\n";
  }

  // Profile multiplier from the FITTED regression (pass factors to use another set).
  function profileMultiplier(profile, factorSet) {
    const F = factorSet || FITTED_MODEL.factors;
    const p = Object.assign({}, AVERAGE_PROFILE, profile || {});
    const factors = {};
    let m = 1;
    Object.keys(F).forEach((k) => {
      const v = F[k][p[k]];
      factors[k] = v === undefined ? 1 : v;
      m *= factors[k];
    });
    return { multiplier: Math.min(PROFILE_MAX, Math.max(PROFILE_MIN, m)), raw: m, factors };
  }

  // Scale every tier's P(1st round) by the profile multiplier (capped at 95%).
  function predictTiers(tiers, m) {
    return tiers.map((t) => Object.assign({}, t, {
      p1Cold: Math.min(0.95, t.p1Cold * m),
      p1Net: Math.min(0.95, t.p1Net * m),
    }));
  }

  // Default tier odds (decimals) and fixed settings used by the prediction.
  const DEFAULT_TIERS = [
    { name: "Bulge Bracket", firms: 10, p1Cold: 0.05, p1Net: 0.20, pSuperday: 0.40, pOffer: 0.30, netHours: 6, minApps: 0 },
    { name: "Elite Boutique", firms: 8, p1Cold: 0.04, p1Net: 0.18, pSuperday: 0.35, pOffer: 0.30, netHours: 6, minApps: 0 },
    { name: "Middle Market", firms: 20, p1Cold: 0.08, p1Net: 0.25, pSuperday: 0.45, pOffer: 0.35, netHours: 4, minApps: 0 },
    { name: "Regional Boutique", firms: 25, p1Cold: 0.12, p1Net: 0.30, pSuperday: 0.50, pOffer: 0.40, netHours: 3, minApps: 0 },
  ];
  const DEFAULT_SETTINGS = { weeks: 12, hoursPerApp: 1.5, target: 0.8 };

  /*
   * The whole prediction in one call.
   *   banks:   the bank list (e.g. the 63 built-in profiles: name, tier, difficulty, network)
   *   profile: quiz answers; hoursPerWeek: the only time input
   *   opts:    { pinned: [names], removed: [names], tiers, settings }
   * Every chosen bank is networked (no cold applications). The integer program picks
   * which banks to network with (0/1 per bank) to maximize expected offers within the hours.
   */
  function predictPlan(banks, profile, hoursPerWeek, opts) {
    const o = opts || {};
    const settings = Object.assign({}, DEFAULT_SETTINGS, o.settings || {});
    const pm = profileMultiplier(profile);
    const tiers = predictTiers(o.tiers || DEFAULT_TIERS, pm.multiplier);
    const pinned = new Set(o.pinned || []), removed = new Set(o.removed || []);
    const history = o.history || {}; // { bankName: { calls, quality } }
    const firms = banks
      .filter((b) => !removed.has(b.name))
      .map((b) => Object.assign({}, b, { tierIndex: tiers.findIndex((t) => t.name === b.tier), mustApply: pinned.has(b.name), history: history[b.name] || null }))
      .filter((b) => b.tierIndex >= 0);
    const g = { hoursPerWeek, weeks: settings.weeks, hoursPerApp: settings.hoursPerApp };
    const groups = expandForSolver(tiers, firms, { networkOnly: true, namedOnly: true, ignoreTierMins: true });
    const sol = solvePlan(groups, g);
    const decisions = sol.feasible ? planByFirm(groups, sol.plan) : {};
    const ranked = firms.map((f, j) => {
      const t = tiers[f.tierIndex], odds = firmOdds(f, t), pOfferNet = funnel(odds).net;
      const hours = g.hoursPerApp + t.netHours;
      return { name: f.name, tier: f.tier, difficulty: f.difficulty, network: f.network, note: f.note,
        pinned: f.mustApply, chosen: decisions[j] === "net", pOffer: pOfferNet, p1Round: odds.p1Net,
        history: f.history, historyMult: odds.historyMult,
        hours, offersPerHour: pOfferNet / hours };
    }).sort((a, b) => b.offersPerHour - a.offersPerHour);
    return { profile: pm, tiers, groups, firms, g, sol, decisions, ranked,
      target: settings.target };
  }

  // Smallest weekly hours (0..maxH) whose plan reaches the target chance of at least one offer.
  function hoursNeeded(banks, profile, target, opts, maxH) {
    for (let h = 0; h <= (maxH || 60); h++) {
      const r = predictPlan(banks, profile, h, opts);
      if (r.sol.feasible && r.sol.pAtLeastOne >= target) return h;
    }
    return null;
  }

  /* ---------- Bank size ordering and search ---------- */
  // Bigger / more prestigious banks first: tier order, then harder banks first, then name.
  const TIER_ORDER = ["Bulge Bracket", "Elite Boutique", "Middle Market", "Regional Boutique"];
  const tierRank = (t) => { const i = TIER_ORDER.indexOf(t); return i < 0 ? TIER_ORDER.length : i; };
  function compareBySize(a, b) {
    return tierRank(a.tier) - tierRank(b.tier) || (b.difficulty || 0) - (a.difficulty || 0) || String(a.name).localeCompare(String(b.name));
  }

  // Common short names students type.
  const BANK_ALIASES = {
    "Goldman Sachs": ["gs", "goldman"],
    "Morgan Stanley": ["ms"],
    "J.P. Morgan": ["jpm", "jp morgan", "jpmorgan", "chase"],
    "Bank of America": ["bofa", "baml", "boa", "merrill", "merrill lynch"],
    "Citi": ["citigroup", "citibank"],
    "Deutsche Bank": ["db"],
    "Wells Fargo": ["wf", "wells"],
    "Centerview Partners": ["cvp"],
    "PJT Partners": ["pjt"],
    "Evercore": ["evr"],
    "Perella Weinberg Partners": ["pwp", "perella"],
    "Moelis & Company": ["moelis"],
    "Houlihan Lokey": ["hl", "houlihan"],
    "RBC Capital Markets": ["rbc"],
    "BMO Capital Markets": ["bmo"],
    "Robert W. Baird": ["baird"],
    "Harris Williams": ["hw"],
    "KeyBanc Capital Markets": ["keybanc"],
    "Truist Securities": ["suntrust"],
    "Citizens JMP": ["jmp"],
    "Brown Gibbons Lang": ["bgl"],
    "D.A. Davidson": ["da davidson", "davidson"],
    "Duff & Phelps (Kroll)": ["kroll", "duff"],
    "TD Securities": ["td", "td cowen", "cowen"],
  };
  const norm = (x) => String(x || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  const compact = (x) => norm(x).replace(/ /g, "");

  // Filter banks by a typed query and sort bigger banks first.
  // Matches the name (punctuation ignored, so "jp morgan" finds J.P. Morgan), common short names
  // (GS, JPM, BofA...), and, for 3+ characters, the tier or note. Exact name / short-name hits come first.
  function searchBanks(banks, query) {
    const q = norm(query), qc = compact(query);
    const list = (banks || []).slice();
    if (!q) return list.sort(compareBySize);
    const scored = [];
    list.forEach((b) => {
      const name = norm(b.name), aliases = (BANK_ALIASES[b.name] || []).map(norm);
      const exact = name === q || compact(b.name) === qc || aliases.includes(q);
      const hit = exact || name.includes(q) || compact(b.name).includes(qc) ||
        aliases.some((a) => a.startsWith(q)) ||
        (q.length >= 3 && (norm(b.tier).includes(q) || norm(b.note).split(" ").some((w) => w.startsWith(q))));
      if (hit) scored.push({ b, exact });
    });
    return scored.sort((x, y) => (y.exact - x.exact) || compareBySize(x.b, y.b)).map((x) => x.b);
  }

  /* ---------- Your selected banks ---------- */
  // Odds for the banks the student has actually chosen (pinned), from predictPlan(...).ranked.
  // status: "empty" = no banks chosen (no odds to show), "over" = the chosen banks need more
  // hours than the student has, "ok" otherwise.
  function evaluateSelection(ranked, names, hoursAvailable) {
    const want = new Set(names || []);
    const banks = (ranked || []).filter((b) => want.has(b.name));
    const hoursNeeded = banks.reduce((s, b) => s + b.hours, 0);
    const pNone = banks.reduce((s, b) => s * (1 - b.pOffer), 1);
    const expected = banks.reduce((s, b) => s + b.pOffer, 0);
    const status = banks.length === 0 ? "empty" : hoursNeeded > hoursAvailable + 1e-9 ? "over" : "ok";
    return { status, count: banks.length, pAtLeastOne: banks.length ? 1 - pNone : 0, expected, hoursNeeded, hoursAvailable,
      hoursShort: Math.max(0, hoursNeeded - hoursAvailable) };
  }

  /* ---------- Sensitivity (re-solve, like Solver Table) ---------- */

  function sensitivity(tiers, g, from, to) {
    const rows = [];
    for (let h = Math.max(0, from); h <= to; h++) {
      const s = solvePlan(tiers, Object.assign({}, g, { hoursPerWeek: h }));
      rows.push({
        hoursPerWeek: h,
        feasible: s.feasible,
        expected: s.feasible ? s.expected : null,
        pAtLeastOne: s.feasible ? s.pAtLeastOne : null,
      });
    }
    for (let i = 0; i < rows.length; i++) {
      rows[i].marginal =
        i > 0 && rows[i].feasible && rows[i - 1].feasible ? rows[i].expected - rows[i - 1].expected : null;
    }
    return rows;
  }

  return {
    binomPMF, binomCDF, binomStats, probAtLeastOne, appsNeeded,
    funnel, firmOdds, expandForSolver, planByFirm, DIFFICULTY_MULT, NETWORK_MULT,
    CALL_EFFECT, NETWORK_WEIGHT, networkingMultiplier,
    TIER_ORDER, BANK_ALIASES, compareBySize, searchBanks, evaluateSelection,
    pipelineAtLeastOne, pipelineDistribution, planToProbs,
    buildModel, solvePlan, summarizePlan, bruteForce, sensitivity,
    PROFILE_FACTORS, AVERAGE_PROFILE, profileMultiplier, predictTiers,
    mulberry32, simulateCandidates, olsFit, fitProfileModel, candidatesToCSV,
    SIMULATED_DATA, FITTED_MODEL,
    DEFAULT_TIERS, DEFAULT_SETTINGS, predictPlan, hoursNeeded,
  };
});
