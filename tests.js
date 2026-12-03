/*
 * Offer Odds: validation tests
 * Checks math.js against worked examples from the TO 301 slides (M3D2)
 * and checks the integer program solver against brute-force enumeration.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OfferTests = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function runTests(M) {
    const results = [];
    function check(name, actual, expected, tol) {
      const pass = Math.abs(actual - expected) <= tol;
      results.push({ name, actual, expected, tol, pass });
    }

    // M3D2 slide 6: X ~ Binomial(n = 50, p = 0.2)
    check("M3D2: P(X = 5), n=50, p=0.2", M.binomPMF(5, 50, 0.2), 0.0295, 0.0005);
    check("M3D2: P(X <= 5), n=50, p=0.2", M.binomCDF(5, 50, 0.2), 0.0480, 0.0005);
    check("M3D2: P(X < 5), n=50, p=0.2", M.binomCDF(4, 50, 0.2), 0.0185, 0.0005);
    check("M3D2: P(X > 5), n=50, p=0.2", 1 - M.binomCDF(5, 50, 0.2), 0.9520, 0.0005);
    check("M3D2: P(X >= 5), n=50, p=0.2", 1 - M.binomCDF(4, 50, 0.2), 0.9815, 0.0005);

    // M3D2 baseball example: n = 6 batters, p = 0.25
    const s = M.binomStats(6, 0.25);
    check("M3D2 baseball: E[X], n=6, p=0.25", s.mean, 1.5, 1e-9);
    check("M3D2 baseball: SD[X], n=6, p=0.25", s.sd, 1.06, 0.005);
    check("M3D2 baseball: P(X >= 3)", 1 - M.binomCDF(2, 6, 0.25), 0.17, 0.005);
    check("M3D2 baseball: P(Y >= 4), n=5, p=0.17", 1 - M.binomCDF(3, 5, 0.17), 0.004, 0.0005);

    // P(at least one) shortcut matches 1 - P(X = 0)
    check("P(X >= 1) = 1 - P(X = 0), n=20, p=0.03", M.probAtLeastOne(20, 0.03), 1 - M.binomPMF(0, 20, 0.03), 1e-12);

    // Applications needed: p = 0.05, target 0.80 -> ln(0.2)/ln(0.95) = 31.38 -> 32
    check("Apps needed for 80% at p=0.05", M.appsNeeded(0.05, 0.8), 32, 0);
    check("32 apps clears 80%", M.probAtLeastOne(32, 0.05) >= 0.8 ? 1 : 0, 1, 0);
    check("31 apps misses 80%", M.probAtLeastOne(31, 0.05) < 0.8 ? 1 : 0, 1, 0);

    // Pipeline with equal probabilities must equal the binomial
    const probs = new Array(12).fill(0.1);
    const dist = M.pipelineDistribution(probs);
    check("Pipeline = binomial: P(K = 2), n=12, p=0.1", dist[2], M.binomPMF(2, 12, 0.1), 1e-12);
    check("Pipeline = binomial: P(K >= 1)", M.pipelineAtLeastOne(probs), M.probAtLeastOne(12, 0.1), 1e-12);
    check("Pipeline distribution sums to 1", dist.reduce((a, b) => a + b, 0), 1, 1e-12);

    // Funnel: 0.2 x 0.4 x 0.3 = 0.024
    const f = M.funnel({ p1Cold: 0.05, p1Net: 0.2, pSuperday: 0.4, pOffer: 0.3 });
    check("Funnel: networked P(offer per app) = 0.2 x 0.4 x 0.3", f.net, 0.024, 1e-12);
    check("Funnel: cold P(offer per app) = 0.05 x 0.4 x 0.3", f.cold, 0.006, 1e-12);

    // Integer program vs brute force on small hand-checkable cases
    const smallCases = [
      {
        name: "IP case A (2 tiers, 10 hrs)",
        g: { hoursPerWeek: 10, weeks: 1, hoursPerApp: 1 },
        tiers: [
          { firms: 3, p1Cold: 0.1, p1Net: 0.4, pSuperday: 0.5, pOffer: 0.5, netHours: 3, minApps: 0 },
          { firms: 4, p1Cold: 0.2, p1Net: 0.5, pSuperday: 0.5, pOffer: 0.4, netHours: 2, minApps: 0 },
        ],
      },
      {
        name: "IP case B (3 tiers, 14 hrs, min apps)",
        g: { hoursPerWeek: 7, weeks: 2, hoursPerApp: 1.5 },
        tiers: [
          { firms: 3, p1Cold: 0.05, p1Net: 0.2, pSuperday: 0.4, pOffer: 0.3, netHours: 6, minApps: 1 },
          { firms: 4, p1Cold: 0.08, p1Net: 0.25, pSuperday: 0.45, pOffer: 0.35, netHours: 4, minApps: 0 },
          { firms: 5, p1Cold: 0.12, p1Net: 0.3, pSuperday: 0.5, pOffer: 0.4, netHours: 3, minApps: 0 },
        ],
      },
    ];
    smallCases.forEach((c) => {
      const solver = M.solvePlan(c.tiers, c.g);
      const brute = M.bruteForce(c.tiers, c.g);
      check(c.name + ": solver matches brute force (expected offers)", solver.expected, brute.expected, 1e-9);
      check(c.name + ": plan stays within hours", solver.hoursUsed <= solver.H + 1e-9 ? 1 : 0, 1, 0);
    });

    // Hand check of case A (budget 10 hrs):
    //   Tier 1: cold 0.1 x 0.25 = 0.025 (1 hr), networked 0.4 x 0.25 = 0.10 (4 hrs)
    //   Tier 2: cold 0.2 x 0.20 = 0.040 (1 hr), networked 0.5 x 0.20 = 0.10 (3 hrs)
    //   Best per hour: tier 2 cold (0.040/hr), then upgrading a tier 2 app to networked
    //   (+0.06 for +2 hrs = 0.030/hr). 4 tier 2 apps, 3 of them networked = 10 hrs:
    //   1 x 0.04 + 3 x 0.10 = 0.34 expected offers.
    const a = M.solvePlan(smallCases[0].tiers, smallCases[0].g);
    check("IP case A: hand-checked optimum = 0.34 expected offers", a.expected, 0.34, 1e-9);
    check("IP case A: plan = tier 2, 1 cold + 3 networked", a.plan[1].cold === 1 && a.plan[1].net === 3 && a.plan[0].cold + a.plan[0].net === 0 ? 1 : 0, 1, 0);

    return results;
  }
  return { runTests };
});
