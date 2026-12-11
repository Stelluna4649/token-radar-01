// Token Radar's model, carried in the page (model radar-6).
//
// This file is the model's core — the screen, the comparables fit, the launch-odds fit and
// the board's assembly — in plain JavaScript, so the dashboard itself runs it. app.js calls
// buildBoard() at load on the snapshot data.js carries, and the integrity strip checks the
// refit against the board main.ts wrote. lib/model.ts holds the same model for the program
// that writes board.json; the strip fails loudly if the two ever drift.
//
// What does NOT run here, by design: the validation scans — the cross-validations, the term
// ablation that chose the odds terms, the residual bootstrap behind each row's bands. Those
// are measurements over the fitted model, run once in Node and printed from data.js as the
// measured numbers they are; the page says so beside them. The fits themselves — every
// coefficient the board's numbers come from — are recomputed here, from the snapshot, at load.
// Farm plan step texts are content, not model: they ship in board.json. The verdicts that
// gate them — fitted odds against the plan's gas and minutes — are derived here (farmVerdict).
// A plain script, not a module, so the offline page runs anywhere with no build step:
// it leaves its entry points on window.RADAR_MODEL.
window.RADAR_MODEL = (function () {
  'use strict';

  var DAY_MS = 86400000;
  /** The odds blend's weight on the age-cohort curve; the logistic carries the rest. */
  var BAND_WEIGHT = 0.15;
  /** How many age bands the cohort curve pools. */
  var BAND_COUNT = 8;
  /** Shrinkage for a category's or a share's launch rate: (launched + k x base) / (n + k). */
  var ODDS_CAT_SHRINK = 8;
  /** The odds model's ridge strength, on standardized features. */
  var ODDS_RIDGE = 1;
  /** Launch odds at or above this make a plan worth running actively; at or above
   * MARGINAL_MIN_ODDS, worth holding passively; below it, a wait. */
  var FARM_MIN_ODDS = 0.3;
  var MARGINAL_MIN_ODDS = 0.15;

  /** A finite number, else the fallback. */
  function finite(value, fallback) { return typeof value === 'number' && Number.isFinite(value) ? value : fallback; }
  function round4(n) { return Math.round(n * 1e4) / 1e4; }
  /** The median of a non-empty list. */
  function median(values) {
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  /** A whole day count from listedAt to asOf, clamped at zero; null when either date is absent or bad. */
  function ageDays(asOf, listedAt) {
    if (listedAt === null) return null;
    var a = Date.parse(asOf + 'T00:00:00Z');
    var b = Date.parse(listedAt + 'T00:00:00Z');
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return Math.max(0, Math.floor((a - b) / DAY_MS));
  }
  // ---- The screen -----------------------------------------------------------

  /** A name ending in a release marker is a pool of another protocol. */
  var VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
  /** Categories that are a product of another protocol's token, or an exchange itself. */
  var DERIVATIVE_CATEGORIES = ['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX'];
  /** Names beginning with an exchange's name: its own product, not a launch candidate. */
  var EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

  /** Whether a protocol records no token at all (a non-positive cap is no cap). */
  function isPreToken(p) { return (p.mcap_usd === null || p.mcap_usd <= 0) && p.gecko_id === null && p.symbol === null; }
  /** Whether a protocol is a wrapped, staked or bridged product of a token that already trades. */
  function isDerivativeProduct(p) {
    if (p.category !== null && DERIVATIVE_CATEGORIES.indexOf(p.category) >= 0) return true;
    var words = p.name.toLowerCase().split(/[^a-z]+/);
    if (words.indexOf('wrapped') >= 0 || words.indexOf('staked') >= 0 || words.indexOf('staking') >= 0) return true;
    return EXCHANGE_PREFIXES.some(function (x) { return p.name === x || p.name.indexOf(x + ' ') === 0; });
  }
  /** Whether the board may rank a protocol: pre-token, not a derivative, not versioned. */
  function isRankable(p) { return isPreToken(p) && !isDerivativeProduct(p) && !VERSIONED.test(p.name); }
  /** Whether a traded protocol belongs in the comparables: not itself a derivative product. */
  function isCleanComp(p) { return p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !isDerivativeProduct(p); }

  // ---- The value model: a comparables line on the snapshot's own figures -----
  //
  // The value follows from the three figures the snapshot itself carries: TVL (the size
  // curve), seven-day growth (a clamped multiplier) and how long the protocol has run with
  // no token (the maturity multiplier). A category offset — each category's median gap to
  // the line, shrunk toward zero — corrects the line; it is a correction, not the driver.
  // No protocol's name appears in this file: screen, fit and odds read only the record.

  /** Fit the comparables line to a set of traded protocols, with each category's shrunk offset. */
  function fitCompsOn(traded, model) {
    var xs = traded.map(function (p) { return Math.log(p.tvl_usd); });
    var ys = traded.map(function (p) { return Math.log(p.mcap_usd); });
    var mx = xs.reduce(function (s, v) { return s + v; }, 0) / xs.length;
    var my = ys.reduce(function (s, v) { return s + v; }, 0) / ys.length;
    var cov = 0;
    var varx = 0;
    for (var i = 0; i < xs.length; i++) { cov += (xs[i] - mx) * (ys[i] - my); varx += (xs[i] - mx) * (xs[i] - mx); }
    var slope = cov / varx;
    var intercept = my - slope * mx;
    var residuals = new Map();
    traded.forEach(function (p, j) {
      if (p.category === null) return;
      var list = residuals.get(p.category);
      if (list === undefined) { list = []; residuals.set(p.category, list); }
      list.push(ys[j] - (intercept + slope * xs[j]));
    });
    var category_offset = new Map();
    var category_comps = new Map();
    residuals.forEach(function (list, category) {
      category_comps.set(category, list.length);
      category_offset.set(category, median(list) * (list.length / (list.length + model.shrink_k)));
    });
    return { slope: slope, intercept: intercept, category_offset: category_offset, category_comps: category_comps };
  }
  function mapGet(map, key) { var v = map.get(key); return v === undefined ? 0 : v; }

  /** The fitted base, both multipliers and the implied value one protocol gets. */
  function impliedValue(protocol, asOf, fit, model) {
    var age = ageDays(asOf, protocol.listed_at);
    var offset = protocol.category === null ? 0 : mapGet(fit.category_offset, protocol.category);
    var comps = protocol.category === null ? 0 : mapGet(fit.category_comps, protocol.category);
    var base = Math.exp(fit.intercept + fit.slope * Math.log(Math.max(1, protocol.tvl_usd)) + offset);
    var growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(protocol.change_7d, 0)));
    var growthMult = 1 + (growthPct / 100) * model.growth_weight;
    var ageForModel = age === null ? model.unknown_age_days : age;
    var maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var implied = Math.max(1, Math.round(base * growthMult * maturityMult));
    return { implied: implied, base: base, offset: offset, comps: comps, growthPct: growthPct, growthMult: growthMult, maturityMult: maturityMult, age: age };
  }

  // ---- The launch-odds model ------------------------------------------------
  //
  // A logistic regression of "has launched" on a protocol's own record and its relations,
  // blended with the nonparametric age-cohort curve below. The terms are the ones the
  // two-test ablation kept (printed from data.js); the fit itself runs here on every load.
  // Family and chain facts are computed from the other protocols only: no case prices itself.

  /** A protocol's brand: its name's first word, lowercased. */
  function brandKey(p) {
    var words = p.name.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
    return words.length > 0 ? words[0] : '';
  }
  // Brand keys are recomputed inside the family scans; this memo is a pure cache over
  // immutable names — no arithmetic changes, only how long the refit takes.
  var brandMemo = new Map();
  function brandOf(p) {
    var k = brandMemo.get(p.slug);
    if (k === undefined) { k = brandKey(p); brandMemo.set(p.slug, k); }
    return k;
  }
  /** A category's launch propensity over a set of cases, shrunk toward the base rate;
   * `exclude` leaves one case out, so a case never prices its own category. */  function categoryPropensity(cases, category, exclude) {
    var total = 0, totalLaunched = 0, n = 0, launched = 0;
    for (var i = 0; i < cases.length; i++) {
      var c = cases[i];
      total += 1; totalLaunched += c.launched;
      if (c === exclude) continue;
      if (c.p.category === category) { n += 1; launched += c.launched; }
    }
    var base = totalLaunched / total;
    if (n === 0) return base;
    return (launched + ODDS_CAT_SHRINK * base) / (n + ODDS_CAT_SHRINK);
  }
  /** A case's family record over a pool, itself excluded: whether any sibling records a
   * token, what share of the family does, and how many sibling products the brand runs. */
  function familyStats(c, pool) {
    var key = brandOf(c.p);
    var others = 0, launched = 0;
    for (var i = 0; i < pool.length; i++) {
      var o = pool[i];
      if (o === c || o.p.slug === c.p.slug) continue;
      if (brandOf(o.p) === key) { others += 1; launched += o.launched; }
    }
    return { any: others > 0 && launched > 0 ? 1 : 0, share: others > 0 ? launched / others : 0, n: Math.min(others, 8) };
  }
  /** The launched share of a pool subset, shrunk toward the pool's base rate, case left out. */
  function shrunkShare(pool, member, exclude) {
    var total = 0, totalLaunched = 0, n = 0, launched = 0;
    for (var i = 0; i < pool.length; i++) {
      var o = pool[i];
      total += 1; totalLaunched += o.launched;
      if (o === exclude) continue;
      if (member(o)) { n += 1; launched += o.launched; }
    }
    var base = totalLaunched / total;
    if (n === 0) return base;
    return (launched + ODDS_CAT_SHRINK * base) / (n + ODDS_CAT_SHRINK);
  }
  function baseRateOf(cases) { return cases.reduce(function (s, o) { return s + o.launched; }, 0) / cases.length; }
  /** A case's feature values for the shipped term set, keyed by term name. (The Node model
   * also computes the two candidates the ablation dropped — ln(TVL) and any-chain share;
   * the shipped fit never reads them, so they are not computed here.) */
  function oddsFeatures(c, cases, exclude) {
    var la = Math.log(c.age + 1);
    var fam = familyStats(c, cases);
    var firstChain = c.p.chains[0];
    return {
      ln_age: la,
      ln_age2: la * la,
      cat: categoryPropensity(cases, c.p.category, exclude),
      chains: Math.min(c.p.chains.length, 12),
      chg: Math.min(50, Math.max(-30, finite(c.p.change_7d, 0))),
      sib_any: fam.any,
      sib_share: fam.share,
      fam_n: fam.n,
      chain_share: firstChain === undefined ? baseRateOf(cases) : shrunkShare(cases, function (o) { return o.p.chains[0] === firstChain; }, exclude)
    };
  }
  /** Solve a small dense linear system by Gauss-Jordan elimination with partial pivoting. */
  function solveLinear(a, b) {
    var n = b.length;
    var m = a.map(function (row, i) { return row.concat([b[i]]); });
    for (var col = 0; col < n; col++) {
      var piv = col;
      for (var r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
      var tmp = m[col]; m[col] = m[piv]; m[piv] = tmp;
      var d = m[col][col];
      for (var r2 = 0; r2 < n; r2++) {
        if (r2 === col) continue;
        var f = m[r2][col] / d;
        if (f === 0) continue;
        for (var k = col; k <= n; k++) m[r2][k] -= f * m[col][k];
      }
    }
    return m.map(function (row, i) { return row[n] / row[i]; });
  }
  function sigmoid(z) { return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z)))); }
  /** Fit a logistic regression by IRLS (Newton steps on the ridge-penalized likelihood). */
  function fitLogistic(rows, terms) {
    var d = terms.length;
    var mean = [], sd = [];
    for (var j = 0; j < d; j++) {
      var mu = rows.reduce(function (s, r) { return s + r.x[j]; }, 0) / rows.length;
      var varr = rows.reduce(function (s, r) { return s + (r.x[j] - mu) * (r.x[j] - mu); }, 0) / rows.length;
      mean.push(mu);
      sd.push(Math.sqrt(varr) || 1);
    }
    var z = rows.map(function (r) { return r.x.map(function (v, j) { return (v - mean[j]) / sd[j]; }); });
    var beta = new Array(d + 1).fill(0);
    for (var iter = 0; iter < 60; iter++) {
      var h = [], g = new Array(d + 1).fill(0);
      for (var a = 0; a <= d; a++) h.push(new Array(d + 1).fill(0));
      for (var i = 0; i < rows.length; i++) {
        var v = [1].concat(z[i]);
        var s = 0;
        for (var jj = 0; jj <= d; jj++) s += beta[jj] * v[jj];
        var p = sigmoid(s);
        var wgt = p * (1 - p) + 1e-9;
        var e = p - rows[i].y;
        for (var a2 = 0; a2 <= d; a2++) {
          g[a2] += v[a2] * e;
          for (var b2 = 0; b2 <= d; b2++) h[a2][b2] += v[a2] * v[b2] * wgt;
        }
      }
      for (var j2 = 1; j2 <= d; j2++) { h[j2][j2] += ODDS_RIDGE; g[j2] += ODDS_RIDGE * beta[j2]; }
      var step = solveLinear(h, g);
      beta = beta.map(function (val, j3) { return val - step[j3]; });
      if (Math.max.apply(null, step.map(function (val) { return Math.abs(val); })) < 1e-10) break;
    }
    return { terms: terms, weights: beta.slice(1), intercept: beta[0], mean: mean, sd: sd };
  }
  /** A fitted logistic's probability for one raw feature vector, in the fit's term order. */
  function logisticPredict(fit, x) {
    var s = fit.intercept;
    for (var j = 0; j < fit.terms.length; j++) s += fit.weights[j] * ((x[j] - fit.mean[j]) / fit.sd[j]);
    return sigmoid(s);
  }
  /** The age-cohort curve over a set of cases: launched share by age band, pooled monotone. */
  function bandLaunchedBy(train) {
    var sorted = train.slice().sort(function (a, b) { return a.age - b.age || (a.p.slug < b.p.slug ? -1 : 1); });
    var edges = [];
    for (var i = 1; i < BAND_COUNT; i++) edges.push(sorted[Math.floor((i / BAND_COUNT) * sorted.length)].age);
    function bandOf(age) { var b = 0; while (b < edges.length && age > edges[b]) b++; return b; }
    var sums = new Array(BAND_COUNT).fill(0), ns = new Array(BAND_COUNT).fill(0), centreSum = new Array(BAND_COUNT).fill(0);
    train.forEach(function (c) { var b = bandOf(c.age); sums[b] += c.launched; ns[b] += 1; centreSum[b] += c.age; });
    // Pool adjacent violators: merge neighbouring bands until the shares never fall with age.
    var stack = [];
    sums.forEach(function (sum, idx) {
      var cur = { v: sum / Math.max(1, ns[idx]), w: Math.max(1, ns[idx]), to: idx };
      while (stack.length > 0 && stack[stack.length - 1].v > cur.v) {
        var prev = stack.pop();
        cur = { v: (prev.v * prev.w + cur.v * cur.w) / (prev.w + cur.w), w: prev.w + cur.w, to: cur.to };
      }
      stack.push(cur);
    });
    var mono = new Array(BAND_COUNT).fill(0), from = 0;
    stack.forEach(function (block) { for (var k = from; k <= block.to; k++) mono[k] = block.v; from = block.to + 1; });
    var centres = centreSum.map(function (s, idx) { return s / Math.max(1, ns[idx]); });
    return function (age) {
      if (age <= centres[0]) return mono[0];
      for (var i2 = 1; i2 < BAND_COUNT; i2++) {
        if (age <= centres[i2]) {
          var t = (age - centres[i2 - 1]) / Math.max(1, centres[i2] - centres[i2 - 1]);
          return mono[i2 - 1] + t * (mono[i2] - mono[i2 - 1]);
        }
      }
      return mono[BAND_COUNT - 1];
    };
  }
  /** The shipped odds fit: the logistic on the kept terms, blended with the cohort curve.
   * Read as a cumulative curve F(age), the next-12-months odds are the conditional
   * (F(age + 365) - F(age)) / (1 - F(age)), under the steady-state assumption the dashboard
   * states beside the numbers. */
  function fitOdds(protocols, asOf, keptTerms) {
    var cases = [];
    protocols.forEach(function (p) {
      var a = ageDays(asOf, p.listed_at);
      if (a === null) return;
      cases.push({ p: p, age: a, launched: isPreToken(p) ? 0 : 1 });
    });
    var bySlug = new Map();
    cases.forEach(function (c) { bySlug.set(c.p.slug, c); });
    var fit = fitLogistic(cases.map(function (c) {
      var f = oddsFeatures(c, cases, c);
      return { x: keptTerms.map(function (t) { return f[t]; }), y: c.launched };
    }), keptTerms);
    var bandAll = bandLaunchedBy(cases);
    function launchedBy(p, age) {
      var self = bySlug.get(p.slug);
      var pseudo = { p: p, age: age, launched: self ? self.launched : 0 };
      var f = oddsFeatures(pseudo, cases, self);
      var logi = logisticPredict(fit, keptTerms.map(function (t) { return f[t]; }));
      return (1 - BAND_WEIGHT) * logi + BAND_WEIGHT * bandAll(age);
    }
    function odds12(p, age) {
      var f1 = launchedBy(p, age);
      var f2 = launchedBy(p, age + 365);
      var cond = (Math.max(f2, f1) - f1) / Math.max(1e-9, 1 - f1);
      return Math.round(Math.max(0.001, Math.min(0.97, cond)) * 1000) / 1000;
    }
    return { n: cases.length, launchedBy: launchedBy, odds12: odds12 };
  }

  // ---- Farm verdicts ----------------------------------------------------------
  //
  // A row's verdict and its plan's price tag, derived from its own record (TVL, age) and
  // its fitted odds by the same rules main.ts writes into board.json — never from a list
  // of names. The plan's cash cost is its gas, never the capital, which stays in the position.
  /** How much capital one farm position needs, from the protocol's own TVL. */
  function capitalFor(p) {
    if (p.tvl_usd >= 5000000000) return 250;
    if (p.tvl_usd >= 1000000000) return 150;
    if (p.tvl_usd >= 100000000) return 100;
    return 50;
  }
  /** How long to hold, from the protocol's age: younger gets a longer window. */
  function holdDaysFor(age) {
    if (age === null) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  /** A row's farm verdict: the odds against the plan's gas cost and weekly minutes. */
  function farmVerdict(p, age, odds) {
    var capital = capitalFor(p);
    var hold = holdDaysFor(age);
    var weeks = Math.ceil(hold / 7);
    var cash = 3 + (capital >= 150 ? 8 : 4) + 2 * weeks;
    var pct = Math.round(odds * 100);
    if (odds >= FARM_MIN_ODDS) return { verdict: 'FARM', cash_cost_usd: cash, minutes_per_week: 10, reason: pct + '% launch odds over the next 12 months against $' + cash + ' of gas over the ' + hold + '-day hold: worth running the weekly actions.' };
    if (odds >= MARGINAL_MIN_ODDS) return { verdict: 'MARGINAL', cash_cost_usd: cash, minutes_per_week: 10, reason: pct + '% launch odds over the next 12 months: keep the $' + capital + ' position open, but do not add actions beyond the weekly minimum.' };
    return { verdict: 'WAIT', cash_cost_usd: cash, minutes_per_week: 10, reason: 'Only ' + pct + '% launch odds over the next 12 months: not worth $' + cash + ' of gas yet; re-check quarterly and farm it if the odds move.' };
  }

  // ---- The board --------------------------------------------------------------

  /** The whole board, refitted from the snapshot: the screen (the watchlist carried in by
   * an explicit pass), both fits, the expected-value ranking, and every row's verdict.
   * Bands are not recomputed here — they replay the fit's residuals in a bootstrap that
   * runs in Node; data.js carries them, as it carries the farm plans' step texts. */
  function buildBoard(protocols, watchlist, asOf, model, keptTerms) {
    var fit = fitCompsOn(protocols.filter(isCleanComp), model);
    var odds = fitOdds(protocols, asOf, keptTerms);
    var chosen = new Map();
    protocols.forEach(function (p) { if (isRankable(p)) chosen.set(p.slug, p); });
    var index = new Map();
    protocols.forEach(function (p) { index.set(p.slug, p); });
    watchlist.forEach(function (slug) { var p = index.get(slug); if (p !== undefined) chosen.set(slug, p); });
    var scored = [];
    chosen.forEach(function (p) {
      var v = impliedValue(p, asOf, fit, model);
      var ageForOdds = v.age === null ? model.unknown_age_days : v.age;
      var launchOdds = odds.odds12(p, ageForOdds);
      // The board ranks by expected value: what the launch would be worth, weighted by the
      // chance it happens in the next 12 months; the unweighted value rides along.
      var expected = Math.max(1, Math.round(v.implied * launchOdds));
      scored.push({ p: p, v: v, launchOdds: launchOdds, expected: expected });
    });
    scored.sort(function (a, b) { return b.expected - a.expected || b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0); });
    return scored.map(function (s, i) {
      var ageForOdds = s.v.age === null ? model.unknown_age_days : s.v.age;
      var fv = farmVerdict(s.p, s.v.age, s.launchOdds);
      return {
        rank: i + 1, slug: s.p.slug, name: s.p.name, category: s.p.category, chains: s.p.chains,
        tvl_usd: s.p.tvl_usd, change_7d: s.p.change_7d, listed_at: s.p.listed_at, age_days: s.v.age,
        implied_value_usd: s.expected, value_if_launches_usd: s.v.implied, expected_value_usd: s.expected,
        comps_base_usd: Math.round(s.v.base), category_offset: round4(s.v.offset), category_comps: s.v.comps,
        effective_multiple: round4(s.v.implied / Math.max(1, s.p.tvl_usd)),
        growth_multiplier: round4(s.v.growthMult), maturity_multiplier: round4(s.v.maturityMult),
        launch_odds_12m: s.launchOdds, launched_by_prob: Math.round(odds.launchedBy(s.p, ageForOdds) * 1000) / 1000,
        verdict: fv.verdict, verdict_reason: fv.reason, farm_cash_cost_usd: fv.cash_cost_usd, farm_minutes_per_week: fv.minutes_per_week,
        chain_native: s.p.chains.length === 1 && brandKey(s.p) === s.p.chains[0].toLowerCase()
      };
    });
  }

  return { buildBoard: buildBoard, capitalFor: capitalFor, holdDaysFor: holdDaysFor };
})();

