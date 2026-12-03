/*
 * Offer Odds: math engine
 * Pure functions only (no DOM). Works in the browser (window.OfferMath)
 * and in Node (module.exports) so the same code is tested in both places.
 *
 * TO 301 concepts:
 *   funnel()            -> conditional probability (M2D2)
 *   binom*()            -> binomial distribution (M3D1, M3D2)
 *   pipeline*()         -> independence + sum of independent Bernoulli trials (M2D3)
 *   solvePlan()         -> integer programming (M1D4)
 *   sensitivity()       -> what-if analysis by re-solving (M1D3, M1D4 "Solver Table")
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

  /* ---------- Integer program ---------- */
  /*
   * Decision variables (integer, >= 0), for each tier i:
   *   c_i = cold applications, w_i = networked applications
   * Maximize   sum_i ( c_i * pCold_i + w_i * pNet_i )                 (expected offers)
   * Subject to sum_i ( c_i * hApp + w_i * (hApp + hNet_i) ) <= H         (hours budget)
   *            c_i + w_i <= firms_i                                     (firms available)
   *            c_i + w_i >= minApps_i                                   (your minimums)
   */
  function buildModel(tiers, g) {
    const H = g.hoursPerWeek * g.weeks;
    const model = {
      optimize: "expected",
      opType: "max",
      constraints: { hours: { max: H } },
      variables: {},
      ints: {},
    };
    tiers.forEach((t, i) => {
      const f = funnel(t);
      const firmKey = "firms_" + i;
      model.constraints[firmKey] = { max: t.firms };
      if (t.minApps > 0) model.constraints[firmKey].min = t.minApps;
      model.variables["c_" + i] = { expected: f.cold, hours: g.hoursPerApp, [firmKey]: 1 };
      model.variables["w_" + i] = { expected: f.net, hours: g.hoursPerApp + t.netHours, [firmKey]: 1 };
      model.ints["c_" + i] = 1;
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
    let best = null;
    function rec(i, plan) {
      if (i === tiers.length) {
        const s = summarizePlan(plan, tiers, g, H);
        if (s.hoursUsed <= H + 1e-9 && (!best || s.expected > best.expected + 1e-12)) best = s;
        return;
      }
      const t = tiers[i];
      for (let c = 0; c <= t.firms; c++) {
        for (let w = 0; c + w <= t.firms; w++) {
          if (c + w < (t.minApps || 0)) continue;
          rec(i + 1, plan.concat([{ cold: c, net: w }]));
        }
      }
    }
    rec(0, []);
    return best || { feasible: false, H };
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
    funnel, pipelineAtLeastOne, pipelineDistribution, planToProbs,
    buildModel, solvePlan, summarizePlan, bruteForce, sensitivity,
  };
});
