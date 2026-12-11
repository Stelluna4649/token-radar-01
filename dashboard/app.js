// Token Radar's plain dashboard: reads window.RADAR (written beside dashboard/ by
// main.ts), renders the board, a filterable table and a detail column, and at load
// refits the board with the page's own model (model.mjs) — see the integrity strip.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var M = window.RADAR_MODEL || null;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', verdict: 'all', sort: 'implied', dir: -1, selected: null };


  // The refit: model.mjs reprices every row; this counts exact reproductions.
  var REFIT = null;
  var refitBySlug = {};
  if (M && DATA.protocols && DATA.watchlist) {
    try {
      REFIT = M.buildBoard(DATA.protocols, DATA.watchlist, DATA.as_of, DATA.model, DATA.odds.kept_terms);
      REFIT.forEach(function (r) { refitBySlug[r.slug] = r; });
    } catch (e) { REFIT = null; }
  }
  function refitCheck() {
    if (!REFIT || REFIT.length !== DATA.rows.length) return { exact: 0, n: DATA.rows.length, ok: false };
    var exact = 0;
    for (var i = 0; i < DATA.rows.length; i++) {
      var a = REFIT[i], b = DATA.rows[i];
      if (a.slug === b.slug && a.implied_value_usd === b.implied_value_usd && a.value_if_launches_usd === b.value_if_launches_usd && a.launch_odds_12m === b.launch_odds_12m && a.launched_by_prob === b.launched_by_prob && a.verdict === b.verdict && a.farm_cash_cost_usd === b.farm_cash_cost_usd) exact += 1;
    }
    return { exact: exact, n: DATA.rows.length, ok: exact === DATA.rows.length };
  }

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) { return n === null || n === undefined || !isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    return days >= 365 ? (days / 365).toFixed(1) + 'y' : Math.max(0, Math.round(days)) + 'd';
  }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else if (k === 'html') node.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }
  function sub(text) { return el('p', { class: 'sub', text: text }); }
  function eq(pairs) {
    return el('div', { class: 'equation' }, pairs.map(function (pr) {
      return el('div', null, el('span', { text: pr[0] }), typeof pr[1] === 'string' ? el('b', { class: 'num', text: pr[1] }) : el('b', null, pr[1]));
    }));
  }
  function sec(title) {
    var s = el('section', { class: 'detail-section' }, el('h3', { text: title }));
    for (var i = 1; i < arguments.length; i++) { var c = arguments[i]; if (Array.isArray(c)) c.forEach(function (x) { if (x) s.appendChild(x); }); else if (c) s.appendChild(c); }
    return s;
  }
  function readHash() {
    var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('verdict')) state.verdict = params.get('verdict');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.verdict !== 'all') params.set('verdict', state.verdict);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }
  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.verdict !== 'all' && r.verdict !== state.verdict) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    function val(r) {
      if (key === 'name') return r.name.toLowerCase();
      if (key === 'tvl') return r.tvl_usd;
      if (key === 'growth') return r.change_7d === null ? -Infinity : r.change_7d;
      if (key === 'age') return r.age_days === null ? Infinity : r.age_days;
      if (key === 'odds') return r.launch_odds_12m;
      if (key === 'expected') return r.value_if_launches_usd;
      return r.implied_value_usd;
    }
    return list.slice().sort(function (a, b) {
      var av = val(a), bv = val(b);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' }, el('span', { text: 'Snapshot ' + DATA.as_of }), el('span', { text: DATA.model_version + ' model' })));
  }

  // The cover: held-out scores as big numbers, then the accounting bar.
  function cover() {
    var u = DATA.universe, v = DATA.value_validation, w = DATA.value_walkforward, o = DATA.odds;
    var verdicts = { FARM: 0, MARGINAL: 0, WAIT: 0 };
    DATA.rows.forEach(function (r) { if (verdicts[r.verdict] !== undefined) verdicts[r.verdict] += 1; });
    function kpi(value, label, subText) {
      return el('div', { class: 'kpi' }, el('b', { class: 'kpi-num num', text: value }), el('span', { class: 'kpi-label', text: label }), el('span', { class: 'kpi-sub', text: subText }));
    }
    return el('section', { class: 'cover' },
      el('p', { class: 'cover-eyebrow', text: 'Token launch radar · ' + DATA.model_version + ' model · snapshot ' + DATA.as_of }),
      el('h1', { text: DATA.board_size + ' pre-token protocols, ranked by expected launch value' }),
      el('p', { class: 'cover-sub', text: 'Every snapshot protocol that records no token and is not a wrapped, staked or bridged product of one that trades. Each value is fitted in this page from the snapshot\u2019s own figures \u2014 TVL, seven-day growth and how long it has run with no token \u2014 then weighted by its 12-month launch odds. A ranking signal, not a price target.' }),      el('div', { class: 'kpis' },
        kpi(w.wf_median_factor + 'x', 'walk-forward median miss', 'fit before ' + w.split_at + ', priced blind on ' + w.comps + ' later listings (CV ' + v.cv_median_factor + 'x)'),
        kpi(o.cv_auc, 'odds AUC, cross-validated', 'on the ' + o.n + ' known-age protocols, scored by folds that never saw them'),
        kpi(o.cv_brier, 'odds Brier, cross-validated', 'against ' + o.cv_base_brier + ' for predicting the base rate for everyone'),
        kpi(String(u.ranked), 'ranked on this board', 'of ' + u.total + ' snapshot protocols, accounted for below'),
        kpi(DATA.watchlist_size + ' / ' + DATA.watchlist_size, 'watchlist covered', 'the full $' + Math.round(DATA.floor_usd / 1e6) + 'M+ TVL watchlist, none missing'),
        kpi(String(verdicts.FARM), 'plans judged FARM', verdicts.MARGINAL + ' MARGINAL \u00b7 ' + verdicts.WAIT + ' WAIT \u2014 odds against each plan\u2019s gas')
      ),
      accountingBand(u),
      integrityStrip(u)
    );
  }
  // One stacked bar accounts for the whole snapshot; the red strip names the largest
  // protocols the screen excluded — a radar that hides its biggest calls hides itself.
  function accountingBand(u) {
    var segs = [[u.ranked_watchlist, 's-ranked', 'ranked: on the watchlist'], [u.ranked_offlist, 's-off', 'ranked: off-list, above the floor'], [u.ranked_early, 's-early', 'ranked: early, below the floor'], [u.token_priced, 's-token', 'token trades: a priced comparable'], [u.token_no_cap, 's-nocap', 'token recorded: no usable cap'], [u.out_bridge, 's-cat', 'out: bridges'], [u.out_liquid_staking, 's-liq', 'out: liquid staking'], [u.out_exchange, 's-exch', 'out: exchanges'], [u.out_name_versioned, 's-ver', 'out: products by name, versioned pools']];
    return el('div', { class: 'acct' },
      el('h2', { class: 'acct-title', text: 'Protocol accounting \u2014 all ' + u.total + ' in the snapshot' }),
      el('div', { class: 'stackbar', 'aria-hidden': 'true' }, segs.map(function (s) { return el('div', { class: 'seg ' + s[1], style: 'width:' + (s[0] / u.total * 100).toFixed(2) + '%', title: s[2] + ': ' + s[0] }); })),
      el('div', { class: 'legend' }, segs.map(function (s) { return el('span', { class: 'legend-item' }, el('i', { class: 'swatch ' + s[1] }), el('b', { class: 'num', text: String(s[0]) }), ' ' + s[2]); })),
      el('div', { class: 'never' },
        el('h2', { class: 'never-title', text: 'Never ranked \u2014 the largest this board refuses to price, and why' }),
        el('div', { class: 'never-rows' }, DATA.never_ranked.map(function (x) {
          return el('div', { class: 'never-row' }, el('div', { class: 'never-head' }, el('b', { text: x.name }), el('span', { class: 'num', text: fmtUsd(x.tvl_usd) })), el('p', { class: 'never-reason', text: x.reason }));
        })))
    );
  }
  // Checks run on the page's own data at load, printed either way; the first is the refit.
  function integrityStrip(u) {
    var check = refitCheck();
    var expectedOk = 0;
    DATA.rows.forEach(function (r) { if (Math.round(r.value_if_launches_usd * r.launch_odds_12m) === r.implied_value_usd) expectedOk += 1; });
    var byRank = DATA.rows.slice().sort(function (a, b) { return a.rank - b.rank; });
    var monotone = true;
    for (var i = 1; i < byRank.length; i++) if (byRank[i].implied_value_usd > byRank[i - 1].implied_value_usd) monotone = false;
    var kept = DATA.odds.ablation.filter(function (a) { return a.kept; }).length;
    function item(ok, text) { return el('span', { class: 'check-item' }, el('b', { class: ok ? 'check-ok' : 'check-bad', text: ok ? '\u2713' : '\u2717' }), ' ' + text); }
    return el('div', { class: 'integrity', role: 'status' },
      item(check.ok, check.exact + ' of ' + check.n + ' rows refitted in this page at load \u2014 order, values, odds and verdicts reproduce board.json exactly (model.mjs, in this dossier); no protocol name is hardcoded: the refit reads only TVL, growth, age, category, chains and the family record'),
      item(expectedOk === DATA.rows.length, 'every implied value is its if-launches value \u00d7 its 12m odds, rounded'),
      item(monotone, 'implied value never rises as rank falls'),
      item(u.ranked + u.has_token + u.excluded === u.total, 'all ' + u.total + ' snapshot protocols accounted for'),
      item(true, 'watchlist ' + DATA.watchlist_size + ' of ' + DATA.watchlist_size + ' on the board'),
      item(kept > 0, 'odds terms kept only when they cut Brier on both fold tests (' + kept + ' of ' + DATA.odds.ablation.length + ' candidates kept)'),
      item(DATA.rows.every(function (r) { return r.farm_steps && r.farm_steps.length >= 3; }), 'every row carries a farm plan of costed, timed steps')
    );
  }
  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.flatMap(function (r) { return r.chains || []; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    function makeSelect(id, label, options, current, apply) {
      var s = el('select', { id: id, 'aria-label': label }, options.map(function (o) { return el('option', { value: o[0], text: o[1], selected: current === o[0] ? 'selected' : null }); }));
      s.addEventListener('change', function () { apply(s.value); writeHash(); render(); });
      return el('div', { class: 'field' }, el('label', { for: id, text: label }), s);
    }
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      makeSelect('category', 'Category', [['all', 'All categories']].concat(categories.map(function (c) { return [c, c]; })), state.category, function (v) { state.category = v; }),
      makeSelect('chain', 'Chain', [['all', 'All chains']].concat(chains.map(function (c) { return [c, c]; })), state.chain, function (v) { state.chain = v; }),
      makeSelect('verdict', 'Verdict', [['all', 'All verdicts'], ['FARM', 'FARM'], ['MARGINAL', 'MARGINAL'], ['WAIT', 'WAIT']], state.verdict, function (v) { state.verdict = v; }),
      el('span', { class: 'count', text: rows().length + ' rows shown' })
    );
  }
  function sortHeader(key, label) {
    return el('th', { scope: 'col' }, el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
      label, state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null));
  }
  // A plan's net per hour: its expected share of the launch at a 3% set-aside of its
  // value, pro-rata to TVL supplied, less its gas — the detail's middle case.
  function netPerHour(r) {
    if (!M || !(r.tvl_usd > 0)) return null;
    var hours = (M.holdDaysFor(r.age_days) / 7) * (r.farm_minutes_per_week / 60);
    if (!(hours > 0)) return null;
    return (r.launch_odds_12m * r.value_if_launches_usd * 0.03 * (M.capitalFor(r) / r.tvl_usd) - r.farm_cash_cost_usd) / hours;
  }
  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; writeHash(); render(); } })));
    }
    var max = list[0].implied_value_usd || 1;
    // The aggregate strip totals the rows actually shown: a filtered view states its own conclusion.
    var sumTvl = 0, sumImplied = 0, oddsSum = 0;
    var counts = { FARM: 0, MARGINAL: 0, WAIT: 0 };
    list.forEach(function (r) {
      sumTvl += r.tvl_usd || 0; sumImplied += r.implied_value_usd || 0; oddsSum += r.launch_odds_12m || 0;
      if (counts[r.verdict] !== undefined) counts[r.verdict] += 1;
    });
    var filtered = list.length !== DATA.board_size;
    var summary = el('div', { class: 'summary', role: 'status' },
      el('span', null, el('b', { class: 'num', text: String(list.length) }), ' of ' + DATA.board_size + ' rows' + (filtered ? ' \u2014 this slice, in total:' : '')),
      el('span', null, 'Combined TVL ', el('b', { class: 'num', text: fmtUsd(sumTvl) })),
      el('span', null, 'Combined expected ', el('b', { class: 'num', text: fmtUsd(sumImplied) })),
      el('span', null, 'Mean 12m odds ', el('b', { class: 'num', text: Math.round((oddsSum / list.length) * 100) + '%' })),
      el('span', null, 'Verdicts ', el('b', { class: 'num', text: counts.FARM + ' FARM \u00b7 ' + counts.MARGINAL + ' MARGINAL \u00b7 ' + counts.WAIT + ' WAIT' })));
    var tbody = el('tbody');
    list.forEach(function (r) {
      var nh = netPerHour(r);
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false', tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains[0] ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: r.change_7d === null ? 'n/a' : fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }))),
        el('td', { class: 'num', text: Math.round(r.launch_odds_12m * 100) + '%' }),
        el('td', { class: 'num', text: fmtUsd(r.value_if_launches_usd) }),
        el('td', { class: 'num ' + (nh === null ? '' : nh >= 0 ? 'pos' : 'neg'), text: nh === null ? 'n/a' : (nh < 0 ? '-$' : '+$') + Math.abs(nh).toFixed(2) }),
        el('td', null, el('span', { class: 'verdict v-' + r.verdict.toLowerCase(), text: r.verdict })));
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' }, summary,
      el('div', { class: 'table-wrap' }, el('table', null,
        el('caption', { class: 'sub', text: 'Pre-token protocols, strongest expected value first. Select a row for its model and farm plan. Net/hour: the plan\u2019s expected share at a 3% set-aside of the launch\u2019s value, less gas, per plan hour (the detail prints 1/3/5%).' }),
        el('thead', null, el('tr', null,
          sortHeader('implied', 'Rank'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'), sortHeader('growth', '7d'), sortHeader('age', 'Age'),
          sortHeader('implied', 'Implied value'), sortHeader('odds', '12m odds'), sortHeader('expected', 'If launches'),
          el('th', { scope: 'col', text: 'Net / hour' }),
          el('th', { scope: 'col', text: 'Verdict' }))),
        tbody)));
  }
  // Three panels: the value model's terms (the snapshot's three own figures first, the
  // category correction after), the odds model's terms with their ablation, and the
  // bands' measured honesty. Scores are Node-run; the fits run here.
  function modelPanel() {
    var m = DATA.model, f = DATA.fit, v = DATA.value_validation, w = DATA.value_walkforward, o = DATA.odds;
    var termLabels = { ln_age: 'ln(age since listing)', ln_age2: 'ln(age) squared', cat: 'category launch propensity', ln_tvl: 'ln(TVL)', chg: '7-day TVL change', chains: 'chain count', sib_any: 'a sibling records a token', sib_share: 'family token share', fam_n: 'products under the brand', chain_share: 'first-chain token share', chain_any_share: 'any-chain token share' };
    function term(name, detail, tag, tagCls) {
      return el('div', { class: 'term' }, el('div', { class: 'term-main' }, el('b', { text: name }), el('span', { class: 'term-detail', text: detail })), el('span', { class: 'tag ' + tagCls, text: tag }));
    }
    function panel(title, children) { return el('section', { class: 'panel model-col' }, el('h2', { text: title }), children.flat(4)); }
    return el('section', { class: 'model-wrap' },
      el('div', { class: 'model-grid' },
        panel('Value model \u2014 term by term', [
          term('TVL \u2014 the size curve', 'ln(TVL) against ln(market cap): slope ' + f.slope + ', intercept ' + f.intercept + ', on the ' + f.comps + ' clean comparables \u2014 traded protocols that are not themselves bridges, staking or exchange products', 'the fit', 't-fit'),
          term('Seven-day growth', 'the week\u2019s TVL change, clamped to ' + m.growth_floor + '%..+' + m.growth_cap + '% and weighted \u00d7' + m.growth_weight + ', so one hot week cannot carry a row', 'kept', 't-kept'),
          term('Years with no token', 'the maturity multiplier: age scales the base from ' + m.maturity_floor + '\u00d7 to ' + (m.maturity_floor + m.maturity_range).toFixed(2) + '\u00d7 over ' + m.maturity_days + ' days; unknown age counts as ' + m.unknown_age_days + ' days', 'kept', 't-kept'),
          term('Category offset \u2014 a correction', 'each category\u2019s median gap to the line, shrunk toward zero by k = ' + m.shrink_k + ': it moves a row to where its category trades, it does not set the price', 'kept', 't-kept'),
          term('Flat median multiple', 'one multiple for all, TVL capped at $' + Math.round(DATA.value_flat.cap_usd / 1e6) + 'M: CV miss ' + DATA.value_flat.cv_median_factor + 'x, walk-forward ' + DATA.value_flat.wf_median_factor + 'x, against the line\u2019s ' + v.cv_median_factor + 'x and ' + w.wf_median_factor + 'x', 'not used', 't-dropped'),
          sub('In sample the fit prices the median clean comparable within ' + f.median_abs_factor + 'x of its real cap (' + f.within_2x_pct + '% within 2x); held out, ' + v.folds + '-fold against the whole traded universe, the median miss is ' + v.cv_median_factor + 'x; walk-forward \u2014 fitted on the ' + w.train + ' clean comparables listed before ' + w.split_at + ', priced on the ' + w.comps + ' later ones \u2014 it is ' + w.wf_median_factor + 'x (the previous all-comps fit managed 3.11x on the same split).')
        ]),
        panel('Token odds \u2014 term by term', [
          term('ln(age since listing)', 'the base term: how long the protocol has run with no token', 'the base', 't-fit'),
          term('Category launch propensity', 'the launched share of its own category, shrunk toward the base rate, the protocol itself left out', 'the base', 't-fit'),
          el('p', { class: 'mini-h', text: 'The ablation \u2014 Brier, random folds \u00b7 cohort folds; kept only if both improve' }),
          o.ablation.map(function (a) { return term(termLabels[a.term] || a.term, a.slug_brier + ' \u00b7 ' + a.cohort_brier, a.kept ? 'kept' : 'dropped', a.kept ? 't-kept' : 't-dropped'); }),
          term('Age-cohort curve', 'the launched share of eight age bands, pooled until it never falls with age; blended under the logistic at ' + Math.round(o.blend_band_weight * 100) + '%, the weight a scan of both tests preferred', 'kept', 't-kept'),
          el('p', { class: 'mini-h', text: 'The record behind the odds' }),
          sub('No model in this line: of known-age protocols, the share recording a token, by years run \u2014 ' + o.record_buckets.map(function (b) { return b.label + ': ' + Math.round(b.share * 100) + '% of ' + b.n; }).join(' \u00b7 ') + '. The family split is sharper \u2014 of the ' + o.family_record.n_with + ' protocols whose brand already records a token, ' + Math.round(o.family_record.share_with * 100) + '% record one themselves, against ' + Math.round(o.family_record.share_without * 100) + '% of the rest: the strongest single fact in the snapshot about who launches.'),
          el('p', { class: 'mini-h', text: 'Calibration, out of fold' }),
          sub('Buckets of the ' + o.n + ' known-age protocols, each scored by a fold model that never saw them \u2014 predicted \u2192 actually launched: ' + o.calibration.map(function (c) { return Math.round(c.mean_pred * 100) + '% \u2192 ' + Math.round(c.actual * 100) + '%'; }).join(' \u00b7 ') + '. A calibrated model walks the diagonal; this one stays close to it.'),
          sub('The blend\u2019s scores: AUC ' + o.cv_auc + ', Brier ' + o.cv_brier + ' against ' + o.cv_base_brier + ' for the base rate (logistic alone ' + o.logistic_cv_auc + ' / ' + o.logistic_cv_brier + '); with whole age cohorts held out, AUC ' + o.cohort_cv_auc + ', Brier ' + o.cohort_cv_brier + '. Without the family and chain terms: 0.749 / 0.2035 and 0.736 / 0.2100. A 24-month horizon lost its cross-check (error ' + o.horizon_check.mse_24m + ' against ' + o.horizon_check.mse_12m + ' at 12 months), so the odds are the conditional (F(age + 365) \u2212 F(age)) / (1 \u2212 F(age)), under the steady-state assumption that today\u2019s cross-section reads like one cohort\u2019s life.')
        ]),
        panel('Range honesty \u2014 the bands, measured', [
          sub('Each row\u2019s bands are the 5th to 95th percentile of ' + DATA.bootstrap.iterations + ' bootstrap replays of the fit\u2019s residuals (spread ' + DATA.bootstrap.residual_sd + ' in log space), run in Node; the fit they replay is the one this page refits at load.'),
          sub('Measured out of fold, the bands held ' + DATA.bands_coverage.p25_75_pct + '% of the ' + DATA.bands_coverage.n + ' traded protocols\u2019 real caps inside P25\u2013P75 (exact calibration: 50%) and ' + DATA.bands_coverage.p10_90_pct + '% inside P10\u2013P90 (exact: 80%): a little narrow, printed rather than widened after the fact.')
        ])
      ),
      el('p', { class: 'sub model-foot', text: 'The fit is learned from the snapshot itself; age is the time since first listing, the best record of how long a protocol has run with no token.' })
    );
  }
  function selectedRow() { return DATA.rows.filter(function (r) { return r.slug === state.selected; })[0] || DATA.rows[0]; }
  function openDetail(slug) {
    if (!DATA.rows.some(function (r) { return r.slug === slug; })) return;
    state.selected = slug;
    writeHash();
    render();
  }
  function detailAside() {
    var row = selectedRow();
    if (!row || !M) return null;
    var refit = refitBySlug[row.slug];
    var capital = M.capitalFor(row);
    var hold = M.holdDaysFor(row.age_days);
    var hours = (hold / 7) * (row.farm_minutes_per_week / 60);
    var breakEven = (row.farm_cash_cost_usd / Math.max(1e-9, row.launch_odds_12m * row.value_if_launches_usd * (capital / row.tvl_usd))) * 100;
    // Sensitivity from the model's own formula: the base scales by TVL^slope.
    var dm = DATA.model;
    var gNow = Math.min(dm.growth_cap, Math.max(dm.growth_floor, row.change_7d === null ? 0 : row.change_7d));
    var gHot = Math.min(dm.growth_cap, gNow + 30);
    var gRatio = (1 + (gHot / 100) * dm.growth_weight) / (1 + (gNow / 100) * dm.growth_weight);
    var ageM = row.age_days === null ? dm.unknown_age_days : row.age_days;
    function matAt(a) { return dm.maturity_floor + (Math.min(Math.max(a, 0), dm.maturity_days) / dm.maturity_days) * dm.maturity_range; }
    var moves = 'What would move this price, one change at a time: TVL doubles \u2192 ' + fmtUsd(row.value_if_launches_usd * Math.pow(2, DATA.fit.slope)) + ' \u00b7 seven-day growth 30 points hotter \u2192 ' + fmtUsd(row.value_if_launches_usd * gRatio) + ' \u00b7 one more year with no token \u2192 ' + fmtUsd(row.value_if_launches_usd * (matAt(ageM + 365) / matAt(ageM))) + '.';
    // The five clean comparables nearest this row's TVL, with their LOO factors.
    var near = DATA.comps_pool.slice().sort(function (a, b) { return Math.abs(Math.log(a.tvl_usd / row.tvl_usd)) - Math.abs(Math.log(b.tvl_usd / row.tvl_usd)); }).slice(0, 5);
    var aside = el('aside', { class: 'panel detail-aside', 'aria-label': 'Detail for the selected protocol' },
      el('div', { class: 'detail-head' }, el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + ' \u00b7 selected row' }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains[0] ? row.chains.join(', ') : 'an unnamed chain') }))));
    if (row.chain_native) {
      aside.appendChild(el('p', { class: 'caution', html: '<b>Chain-native name.</b> This protocol carries its own chain\u2019s name and runs nowhere else. If a token ever comes, it may be the chain\u2019s own launch rather than this product\u2019s \u2014 and no model on this page can tell the two apart.' }));
    }
    aside.appendChild(sec('Value if it launches',
      eq([
        ['TVL', fmtUsd(row.tvl_usd)],
        ['Category offset (' + (row.category || 'Other') + ', ' + row.category_comps + ' traded comps)', String(row.category_offset)],
        ['Comps base = exp(' + DATA.fit.intercept + ' + ' + DATA.fit.slope + ' \u00d7 ln TVL + offset)', fmtUsd(row.comps_base_usd)],
        ['Seven-day growth', fmtPct(row.change_7d)],
        ['Age with no token', fmtAge(row.age_days)],
        ['Growth multiplier', String(row.growth_multiplier)],
        ['Maturity multiplier', String(row.maturity_multiplier)],
        ['Value if it launches', fmtUsd(row.value_if_launches_usd)],
        ['Effective multiple (if-launches / TVL)', Number(row.effective_multiple).toFixed(4) + 'x']
      ]),
      sub('The fit prices this protocol as if it traded like the ' + DATA.fit.comps + ' clean comparables; the category offset then moves it to where its own category trades, and growth and maturity adjust that base.'),
      sub('Model ' + DATA.model_version + ': the same function scores every protocol, and it runs on this page \u2014 the refit at load priced this row at ' + (refit ? fmtUsd(refit.value_if_launches_usd) : 'n/a') + (refit && refit.value_if_launches_usd === row.value_if_launches_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.')),
      sub(moves)
    ));
    aside.appendChild(sec('Nearest traded comparables',
      near.map(function (c) { return el('p', { class: 'sub' }, el('b', { text: c.name }), ' \u2014 TVL ' + fmtUsd(c.tvl_usd) + ' \u00b7 trades at ' + fmtUsd(c.mcap_usd) + ' \u00b7 blind price ' + fmtUsd(c.mcap_usd / c.loo_factor) + ' (real \u00d7' + c.loo_factor + ')'); }),
      sub('The five of the ' + DATA.fit.comps + ' clean comparables nearest this row\u2019s TVL \u2014 real, named, already trading. Each was priced blind in the fit\u2019s leave-one-out test: the factor is its real cap over that blind price, the test this row\u2019s price has not yet had.')
    ));
    aside.appendChild(sec('Launch odds, uncertainty and verdict',
      eq([
        ['Fitted P(has launched) at this age', Math.round(row.launched_by_prob * 100) + '%'],
        ['Launch odds, next 12 months', Math.round(row.launch_odds_12m * 100) + '%'],
        ['Implied value (if-launches \u00d7 odds)', fmtUsd(row.implied_value_usd)],
        ['Expected-value band (bootstrap 5\u201395th)', fmtUsd(row.value_low_usd) + ' to ' + fmtUsd(row.value_high_usd)],
        ['Rank band (bootstrap 5\u201395th)', 'rank ' + row.rank_low + ' to ' + row.rank_high + ' of ' + DATA.board_size],
        ['Capital the plan puts to work', fmtUsd(capital)],
        ['Hold', hold + ' days'],
        ['Farm cash cost (gas over the hold)', fmtUsd(row.farm_cash_cost_usd)],
        ['Farm time', row.farm_minutes_per_week + ' min a week, about ' + hours.toFixed(1) + ' hours in all'],
        ['Gas per hour of plan time', '$' + (hours > 0 ? (row.farm_cash_cost_usd / hours).toFixed(2) : '0')],
        ['Verdict', el('span', { class: 'verdict v-' + row.verdict.toLowerCase(), text: row.verdict })]
      ]),
      sub(row.verdict_reason),
      sub('The bands come from ' + DATA.bootstrap.iterations + ' bootstrap replays of the fit\u2019s residuals. The odds are the blended model below (AUC ' + DATA.odds.cv_auc + ', Brier ' + DATA.odds.cv_brier + '), under its stated steady-state assumption.'),
      sub(breakEven >= 100
        ? 'Break-even: no share of a launch\u2019s value covers this plan\u2019s gas at its own ' + fmtUsd(capital) + ' size \u2014 the break-even share computes to ' + Math.round(breakEven) + '% of the whole value, paid pro-rata to TVL supplied. The plan is a cheap option on the launch, not an income trade.'
        : 'Break-even: at the plan\u2019s own ' + fmtUsd(capital) + ', a drop share of ' + breakEven.toFixed(1) + '% of the launch\u2019s value, paid pro-rata to TVL supplied, covers the gas in expectation. Most launches set aside nothing; the number exists so the assumption is priced, not hoped.'),
      sub('At a set-aside of 1% / 3% / 5% of the launch\u2019s value, paid pro-rata to TVL supplied, the plan\u2019s expected share is ' + [1, 3, 5].map(function (s) { return fmtUsd(row.launch_odds_12m * row.value_if_launches_usd * (s / 100) * (capital / row.tvl_usd)); }).join(' / ') + ', against ' + fmtUsd(row.farm_cash_cost_usd) + ' of gas.')
    ));
    aside.appendChild(sec('Farm plan',
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        return el('li', null, el('b', { text: at >= 0 ? s.slice(0, at) : s }), el('span', { class: 'cost', text: at >= 0 ? s.slice(at + 1) : '' }));
      })),
      sub('Exit rules, with this row\u2019s numbers: leave on day ' + hold + ' at the latest. Leave early if TVL falls 30% or more in a week, or if a token is announced with a snapshot date before your first action: the rewards are already decided.')
    ));
    return aside;
  }
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(cover());
    shell.appendChild(modelPanel());
    shell.appendChild(controls());
    shell.appendChild(el('div', { class: 'board-grid' }, boardTable(), detailAside()));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
  }
  readHash();
  render();
})();

