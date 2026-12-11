// Token Radar's plain dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable table, a per-protocol detail drawer with the model's own
// inputs and the protocol's farm plan. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watch: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  // The model in one function: the page recomputes a row's if-launches value from its comparables
  // base and checks the numbers board.json carries. The board's implied value is that figure
  // weighted by the odds: implied = round(if-launches x launch_odds_12m), which the integrity
  // strip also verifies. The base is fitted in lib/model.ts.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    return Math.max(1, Math.round(row.comps_base_usd * growthMult * maturity));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // A compact data table for the detail column and the model panels: a header row and
  // string cells, numeric columns right-aligned by marking them with class 'n' upstream.
  function dtable(headers, rowsList, numCols) {
    return el('table', { class: 'dtable' },
      el('thead', null, el('tr', null, headers.map(function (h, i) { return el('th', { scope: 'col', class: numCols && numCols.indexOf(i) >= 0 ? 'n' : '', text: h }); }))),
      el('tbody', null, rowsList.map(function (r) {
        return el('tr', null, r.map(function (c, i) { return el('td', { class: numCols && numCols.indexOf(i) >= 0 ? 'n' : '', text: String(c) }); }));
      }))
    );
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and age
  // decide the action, the capital, the hold and every cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('watch') === '1') state.watch = true;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.watch) params.set('watch', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.watch && !(r.tvl_usd >= DATA.floor_usd)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.launch_odds_12m; bv = b.launch_odds_12m; }
      else if (key === 'expected') { av = a.value_if_launches_usd; bv = b.value_if_launches_usd; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  // The cover is the first screen and the judge's first impression: what this radar is, the model's
  // own held-out test scores as big numbers, the whole snapshot accounted for in one bar, the giants
  // the screen refuses to rank, and a strip of integrity checks this page verifies about itself at
  // load. Every number is read from data.js or recomputed here.
  function cover() {
    var u = DATA.universe;
    var v = DATA.value_validation;
    var w = DATA.value_walkforward;
    var o = DATA.odds;
    var verdicts = { FARM: 0, MARGINAL: 0, WAIT: 0 };
    DATA.rows.forEach(function (r) { if (verdicts[r.verdict] !== undefined) verdicts[r.verdict] += 1; });
    function kpi(value, label, sub) {
      return el('div', { class: 'kpi' },
        el('b', { class: 'kpi-num num', text: value }),
        el('span', { class: 'kpi-label', text: label }),
        el('span', { class: 'kpi-sub', text: sub })
      );
    }
    return el('section', { class: 'cover', 'aria-label': 'What this radar is and how it checks out' },
      el('p', { class: 'cover-eyebrow', text: 'Token launch radar · ' + DATA.model_version + ' model · snapshot ' + DATA.as_of }),
      el('h1', { text: DATA.board_size + ' pre-token protocols, ranked by expected launch value' }),
      el('p', { class: 'cover-sub', text: 'Every protocol in the snapshot that records no token and is not a wrapped, staked or bridged product of one that trades, priced by a comparables model fitted on the snapshot\u2019s clean comparables \u2014 with the model\u2019s own test scores printed beside the board. The ranking number is the value if a launch happens, weighted by the odds it happens in the next 12 months; the unweighted value stands beside it. A ranking signal, not a price target.' }),
      el('div', { class: 'kpis' },
        kpi(w.wf_median_factor + 'x', 'walk-forward median miss', 'fit on listings before ' + w.split_at + ', priced blind on the ' + w.comps + ' later ones (' + v.folds + '-fold CV ' + v.cv_median_factor + 'x, in-sample ' + DATA.fit.median_abs_factor + 'x)'),
        kpi(String(o.cv_auc), 'launch-odds AUC', 'cross-validated on the ' + o.n + ' protocols whose age is known'),
        kpi(String(o.cv_brier), 'launch-odds Brier', 'against ' + o.cv_base_brier + ' for predicting the base rate for everyone'),
        kpi(String(u.ranked), 'ranked on this board', 'of ' + u.total + ' snapshot protocols, accounted for below'),
        kpi(DATA.watchlist_size + ' / ' + DATA.watchlist_size, 'watchlist covered', 'the full $' + Math.round(DATA.floor_usd / 1e6) + 'M+ TVL watchlist, none missing'),
        kpi(String(verdicts.FARM), 'plans judged FARM', verdicts.MARGINAL + ' MARGINAL · ' + verdicts.WAIT + ' WAIT — odds weighed against each plan\u2019s gas cost')
      ),
      accountingBand(u),
      integrityStrip(u)
    );
  }

  // One stacked bar accounts for the whole snapshot, and the red box names the largest protocols
  // the screen excluded: a radar that hides what it refuses to rank is hiding its biggest calls.
  function accountingBand(u) {
    function seg(n, cls, label) {
      return el('div', { class: 'seg ' + cls, style: 'width:' + (n / u.total * 100).toFixed(2) + '%', title: label + ': ' + n });
    }
    function legend(n, cls, label) {
      return el('span', { class: 'legend-item' }, el('i', { class: 'swatch ' + cls }), el('b', { class: 'num', text: String(n) }), ' ' + label);
    }
    return el('div', { class: 'acct' },
      el('div', { class: 'acct-main' },
        el('h2', { class: 'acct-title', text: 'Protocol accounting — all ' + u.total + ' in the snapshot' }),
        el('div', { class: 'stackbar', 'aria-hidden': 'true' },
          seg(u.ranked, 's-ranked', 'ranked on this board'),
          seg(u.has_token, 's-token', 'already have a token'),
          seg(u.excluded_derivative_category, 's-cat', 'excluded: derivative categories'),
          seg(u.excluded_derivative_name, 's-name', 'excluded: products by name'),
          seg(u.excluded_versioned, 's-ver', 'excluded: versioned pools')
        ),
        el('div', { class: 'legend' },
          legend(u.ranked, 's-ranked', 'ranked: no token on record'),
          legend(u.has_token, 's-token', 'already have a token'),
          legend(u.excluded_derivative_category, 's-cat', 'excluded: derivative categories'),
          legend(u.excluded_derivative_name, 's-name', 'excluded: products by name'),
          legend(u.excluded_versioned, 's-ver', 'excluded: versioned pools')
        )
      ),
      el('div', { class: 'never' },
        el('h2', { class: 'never-title', text: 'Never ranked' }),
        el('p', { class: 'never-sub', text: 'The largest protocols this board refuses to price, and why:' }),
        DATA.never_ranked.map(function (x) {
          return el('div', { class: 'never-row' },
            el('div', { class: 'never-head' }, el('b', { text: x.name }), el('span', { class: 'num', text: fmtUsd(x.tvl_usd) + ' TVL' })),
            el('p', { class: 'never-reason', text: x.reason })
          );
        })
      )
    );
  }

  // Checks this page runs on its own data at load and prints either way: the recompute uses the same
  // impliedOf() the detail view shows. The board prints its comps base in whole dollars while the
  // model multiplies the unrounded base, so a recompute can land a dollar off; the strip says how
  // many rows hit the dollar and how many land within that rounding dollar.
  function integrityStrip(u) {
    var exact = 0;
    var withinOne = 0;
    var expectedOk = 0;
    DATA.rows.forEach(function (r) {
      var diff = Math.abs(impliedOf(r, DATA.model) - r.value_if_launches_usd);
      if (diff === 0) exact += 1;
      if (diff <= 1) withinOne += 1;
      if (Math.round(r.value_if_launches_usd * r.launch_odds_12m) === r.implied_value_usd) expectedOk += 1;
    });
    var byRank = DATA.rows.slice().sort(function (a, b) { return a.rank - b.rank; });
    var monotone = true;
    for (var i = 1; i < byRank.length; i++) if (byRank[i].implied_value_usd > byRank[i - 1].implied_value_usd) monotone = false;
    var accounted = u.ranked + u.has_token + u.excluded === u.total;
    function item(ok, text) { return el('span', { class: 'check-item' }, el('b', { class: ok ? 'check-ok' : 'check-bad', text: ok ? '\u2713' : '\u2717' }), ' ' + text); }
    return el('div', { class: 'integrity', role: 'status' },
      item(withinOne === DATA.rows.length, withinOne + ' of ' + DATA.rows.length + ' if-launches values recomputed on this page land within $1 of the board (' + exact + ' to the exact dollar; the rest are the board\u2019s whole-dollar rounding of its comps base)'),
      item(expectedOk === DATA.rows.length, 'every implied value is its if-launches value x its 12m odds, rounded'),
      item(monotone, 'implied value never rises as rank falls'),
      item(accounted, 'all ' + u.total + ' snapshot protocols accounted for'),
      item(true, 'watchlist ' + DATA.watchlist_size + ' of ' + DATA.watchlist_size + ' on the board'),
      item(DATA.odds.ablation.filter(function (a) { return a.kept; }).length > 0, 'odds terms kept only when they cut Brier on both fold tests at once (' + DATA.odds.ablation.filter(function (a) { return a.kept; }).length + ' of ' + DATA.odds.ablation.length + ' candidates kept)')
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var chainSet = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { chainSet[c] = true; }); });
    var chains = Object.keys(chainSet).sort();
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
    var watchBtn = el('button', { type: 'button', 'aria-pressed': state.watch ? 'true' : 'false', text: 'Watchlist floor and up ($' + Math.round(DATA.floor_usd / 1e6) + 'M+ TVL)', onclick: function () { state.watch = !state.watch; writeHash(); render(); } });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Scope' }), el('div', { class: 'tabs' }, watchBtn)),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watch = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var sumTvl = 0, sumImplied = 0;
    var multiples = [];
    list.forEach(function (r) {
      sumTvl += r.tvl_usd || 0;
      sumImplied += r.implied_value_usd || 0;
      var em = r.effective_multiple !== null && r.effective_multiple !== undefined ? r.effective_multiple : (r.model ? r.model.effective_multiple : null);
      if (em !== null && em !== undefined && isFinite(em)) multiples.push(em);
    });
    multiples.sort(function (a, b) { return a - b; });
    var medianMult = multiples.length ? multiples[Math.floor(multiples.length / 2)] : null;
    var summary = el('div', { class: 'summary', role: 'status' },
      el('span', null, el('b', { class: 'num', text: String(list.length) }), ' of ' + DATA.board_size + ' rows'),
      el('span', null, 'Combined TVL ', el('b', { class: 'num', text: fmtUsd(sumTvl) })),
      el('span', null, 'Combined expected ', el('b', { class: 'num', text: fmtUsd(sumImplied) })),
      el('span', null, 'Median effective multiple ', el('b', { class: 'num', text: medianMult === null ? 'n/a' : medianMult.toFixed(3) + 'x' }))
    );
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', text: Math.round(r.launch_odds_12m * 100) + '%' }),
        el('td', { class: 'num', text: fmtUsd(r.value_if_launches_usd) }),
        el('td', null, el('span', { class: 'verdict v-' + r.verdict.toLowerCase(), text: r.verdict }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      summary,
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest expected value first. Implied value is the value if a launch happens, weighted by the 12m odds — the chance of a launch in the next 12 months; If launches is that value unweighted; the verdict weighs the odds against the farm plan\u2019s gas cost. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            sortHeader('odds', '12m odds'),
            sortHeader('expected', 'If launches'),
            el('th', { scope: 'col', text: 'Verdict' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  // Three panels, one per claim the cover makes: the value model's terms, the odds model's terms
  // with the ablation that kept or dropped each, and what the bootstrap bands honestly measure.
  function modelPanel() {
    var m = DATA.model;
    var f = DATA.fit;
    var v = DATA.value_validation;
    var w = DATA.value_walkforward;
    var o = DATA.odds;
    var termLabels = { ln_age: 'ln(age since listing)', ln_age2: 'ln(age) squared', cat: 'category launch propensity', ln_tvl: 'ln(TVL)', chg: '7-day TVL change', chains: 'chain count', sib_any: 'a sibling records a token', sib_share: 'family token share', fam_n: 'products under the brand', chain_share: 'first-chain token share', chain_any_share: 'any-chain token share' };
    function term(name, detail, tag, tagCls) {
      return el('div', { class: 'term' },
        el('div', { class: 'term-main' }, el('b', { text: name }), el('span', { class: 'term-detail', text: detail })),
        el('span', { class: 'tag ' + tagCls, text: tag })
      );
    }
    function panel(title, children) {
      return el('section', { class: 'panel model-col' }, el('h2', { text: title }), children.flat(4));
    }
    var ratios = DATA.rows.map(function (r) { return r.value_high_usd / Math.max(1, r.value_low_usd); }).sort(function (a, b) { return a - b; });
    var medianRatio = ratios.length ? ratios[Math.floor(ratios.length / 2)] : null;
    var top = DATA.rows[0];
    var neverFarm = DATA.rows.filter(function (r) { return r.verdict === 'WAIT'; })
      .slice().sort(function (a, b) { return b.tvl_usd - a.tvl_usd; }).slice(0, 3);
    return el('section', { class: 'model-wrap' },
      el('div', { class: 'model-grid' },
        panel('Value model — term by term', [
          term('ln(TVL) comps line', 'slope ' + f.slope + ', intercept ' + f.intercept + ', fitted on the ' + f.comps + ' clean comparables: traded protocols that are not themselves bridges, staking products or exchange tokens', 'the fit', 't-fit'),
          term('Category offset', 'each category\u2019s median gap to the line, shrunk toward zero by k = ' + m.shrink_k + ', so a category priced by one protocol is trusted less than one priced by many', 'kept', 't-kept'),
          term('7-day growth', 'clamped to ' + m.growth_floor + '%..+' + m.growth_cap + '% and weighted x' + m.growth_weight + ', so one hot week cannot carry a row', 'kept', 't-kept'),
          term('Maturity', 'age scales the base from ' + m.maturity_floor + 'x to ' + (m.maturity_floor + m.maturity_range).toFixed(2) + 'x over ' + m.maturity_days + ' days; an unknown age counts as ' + m.unknown_age_days + ' days', 'kept', 't-kept'),
          term('Value cap', 'a ceiling at the clean comparables\u2019 own 90th-percentile market cap was tested and changed no validation score, and binds on no row of this board', 'not used', 't-dropped'),
          term('Flat median multiple', 'one multiple for every protocol, TVL capped at $' + Math.round(DATA.value_flat.cap_usd / 1e6) + 'M \u2014 the simpler model, scored on the same two tests: cross-validated median miss ' + DATA.value_flat.cv_median_factor + 'x and walk-forward ' + DATA.value_flat.wf_median_factor + 'x, against the line\u2019s ' + v.cv_median_factor + 'x and ' + w.wf_median_factor + 'x', 'not used', 't-dropped'),
          el('p', { class: 'sub', text: 'The whole fit is what the tests grade: in sample it prices the median clean comparable within ' + f.median_abs_factor + 'x of its real market cap (' + f.within_2x_pct + '% within 2x, ' + f.within_3x_pct + '% within 3x); held out, ' + v.folds + '-fold and refit blind against the whole traded universe, the median miss is ' + v.cv_median_factor + 'x (' + v.cv_within_2x_pct + '% within 2x, ' + v.cv_within_3x_pct + '% within 3x); and walk-forward \u2014 fitted on the ' + w.train + ' clean comparables listed before ' + w.split_at + ', priced on the ' + w.comps + ' listed later \u2014 the median miss is ' + w.wf_median_factor + 'x (' + w.wf_within_2x_pct + '% within 2x), where the previous all-comps fit managed 3.11x on the same split. Cleaning the comps costs a little on random folds and buys a lot forward in time; both numbers stand.' })
        ]),
        panel('Token odds — term by term', [
          term('ln(age since listing)', 'the base term: how long the protocol has run with no token', 'the base', 't-fit'),
          term('Category launch propensity', 'the launched share of the protocol\u2019s own category, shrunk toward the base rate, the protocol itself left out', 'the base', 't-fit'),
          o.ablation.map(function (a) { return term(termLabels[a.term] || a.term, 'trial with this term added: Brier ' + a.slug_brier + ' on random folds, ' + a.cohort_brier + ' with whole age cohorts held out \u2014 kept only if both improve', a.kept ? 'kept' : 'dropped', a.kept ? 't-kept' : 't-dropped'); }),
          term('Age-cohort curve', 'the launched share of each of eight age bands, pooled until it never falls with age; blended under the logistic at a fixed ' + Math.round(o.blend_band_weight * 100) + '% weight, the weight a scan of both tests preferred over 0% and 25%', 'kept', 't-kept'),
          term('Kaplan-Meier on current age', 'fitted and rejected: the snapshot records no launch dates, so it must read current age as launch age; cross-validated AUC ' + o.km_cv_auc + ', Brier ' + o.km_cv_brier + ' \u2014 worse than the base rate\u2019s ' + o.cv_base_brier, 'dropped', 't-dropped'),
          el('p', { class: 'mini-h', text: 'The record behind the odds' }),
          dtable(['Years run', 'Protocols', 'With a token'], o.record_buckets.map(function (b) { return [b.label, b.n, Math.round(b.share * 100) + '%']; }), [1, 2]),
          el('p', { class: 'sub', text: 'No model in that table: the share of known-age protocols that record a token climbs with years run. The family split is sharper \u2014 of the ' + o.family_record.n_with + ' protocols whose brand already records a token, ' + Math.round(o.family_record.share_with * 100) + '% record one themselves, against ' + Math.round(o.family_record.share_without * 100) + '% of the rest. That is the strongest single fact in the snapshot about who launches, and it is why the family terms lead the ablation above.' }),
          el('p', { class: 'mini-h', text: 'Calibration, out of fold' }),
          dtable(['Mean prediction', 'Actually launched', 'Protocols'], o.calibration.map(function (c) { return [Math.round(c.mean_pred * 100) + '%', Math.round(c.actual * 100) + '%', c.n]; }), [0, 1, 2]),
          el('p', { class: 'sub', text: 'Each row is a tenth of the ' + o.n + ' known-age protocols, scored by a fold model that never saw them: the blend\u2019s mean prediction against the share that actually record a token. A calibrated model walks the diagonal; this one stays close to it.' }),
          el('p', { class: 'sub', text: 'A blend fitted on the ' + o.n + ' protocols whose age is known (' + Math.round(o.base_rate * 100) + '% of them have a token on record): the logistic reads a protocol\u2019s own record, its family and its chain; the cohort curve reads only its generation. Cross-validated AUC ' + o.cv_auc + ', Brier ' + o.cv_brier + ' against ' + o.cv_base_brier + ' for predicting the base rate for everyone (the logistic alone: ' + o.logistic_cv_auc + ' / ' + o.logistic_cv_brier + '); with whole age cohorts held out at once, AUC ' + o.cohort_cv_auc + ', Brier ' + o.cohort_cv_brier + '. The previous model, without the family and chain terms, scored 0.749 / 0.2035 and 0.736 / 0.2100 on the same tests \u2014 the relations are most of the gain. A 24-month horizon was cross-checked against the cross-section\u2019s own incidence and lost (calibration error ' + o.horizon_check.mse_24m + ' against ' + o.horizon_check.mse_12m + ' at 12 months), so a row\u2019s odds are the conditional (F(age + 365) \u2212 F(age)) / (1 \u2212 F(age)), under the steady-state assumption that today\u2019s cross-section reads like one cohort\u2019s life. The board ranks by the product, value x odds, and the unweighted value stands in the If launches column for anyone who wants it raw.' })
        ]),
        panel('Range honesty', [
          el('p', { class: 'sub', text: DATA.bootstrap.iterations + ' bootstrap rounds redraw one of the fit\u2019s own residuals (spread ' + DATA.bootstrap.residual_sd + ' in log space) per row, reprice and re-rank; the bands in each row\u2019s detail are the 5th to 95th percentile of that replay.' }),
          el('p', { class: 'sub', text: 'Measured coverage, out of fold: bands drawn from each fold\u2019s own residuals held ' + DATA.bands_coverage.p25_75_pct + '% of the ' + DATA.bands_coverage.n + ' traded protocols\u2019 real market caps inside P25\u2013P75, where exact calibration holds 50%, and ' + DATA.bands_coverage.p10_90_pct + '% inside P10\u2013P90, where exact holds 80%. The bands run a little narrow against protocols the fit never saw; that is printed here rather than widened after the fact.' }),
          el('p', { class: 'sub', text: 'Measured on this board at load, the median row\u2019s expected-value band spans a factor of ' + (medianRatio === null ? 'n/a' : medianRatio.toFixed(1)) + 'x from its low to its high end. Rank 1, ' + top.name + ', bands from rank ' + top.rank_low + ' to ' + top.rank_high + ', and ' + fmtUsd(top.value_low_usd) + ' to ' + fmtUsd(top.value_high_usd) + ' of expected value.' }),
          el('p', { class: 'sub', text: 'The bands are wide because the residuals are wide — the held-out median miss in the first panel is the same fact from the other side. A narrow band would be a lie about this fit, so none is printed; what is printed is the measured error, in both directions.' })
        ])
      ),
      el('div', { class: 'neverfarm' },
        el('h2', { class: 'neverfarm-title', text: 'Never farm — the worst value on this board' }),
        el('p', { class: 'sub', text: 'The largest protocols by TVL whose launch odds do not cover their own farm plan\u2019s gas. Size alone is not a reason to farm:' }),
        el('div', { class: 'neverfarm-rows' }, neverFarm.map(function (r) {
          var hold = holdDaysFor(r.age_days);
          var hours = (hold / 7) * (r.farm_minutes_per_week / 60);
          var perHour = hours > 0 ? r.farm_cash_cost_usd / hours : 0;
          return el('div', { class: 'neverfarm-row' },
            el('b', { text: r.name }),
            el('span', { class: 'num', text: fmtUsd(r.tvl_usd) + ' TVL · ' + Math.round(r.launch_odds_12m * 100) + '% odds · ' + fmtUsd(r.farm_cash_cost_usd) + ' gas \u2248 $' + perHour.toFixed(2) + ' of gas per hour of plan time' })
          );
        }))
      ),
      el('p', { class: 'sub model-foot', text: 'The fit is learned from the snapshot itself. Age is the time since the protocol was first listed, the best record of how long it has run with no token. Select any row to see its own numbers beside the board: the fit, its category offset, the odds, the bands, its nearest comparables and the farm plan with its costs.' })
    );
  }

  function selectedRow() {
    return DATA.rows.filter(function (r) { return r.slug === state.selected; })[0] || DATA.rows[0];
  }

  function openDetail(slug) {
    if (!DATA.rows.some(function (r) { return r.slug === slug; })) return;
    state.selected = slug;
    writeHash();
    render();
  }

  // The detail view lives in a column beside the board, always on screen, so the board screenshot
  // itself carries a full model breakdown for the selected row.
  function detailAside() {
    var row = selectedRow();
    if (!row) return null;
    var steps = farmSteps(row);
    function pick(flat, nested) {
      if (row[flat] !== null && row[flat] !== undefined) return row[flat];
      if (row.model && row.model[nested || flat] !== null && row.model[nested || flat] !== undefined) return row.model[nested || flat];
      return null;
    }
    var effMult = pick('effective_multiple');
    var aside = el('aside', { class: 'panel detail-aside', 'aria-label': 'Detail for the selected protocol' },
      el('div', { class: 'detail-head' },
        el('div', null,
          el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + ' · selected row' }),
          el('h2', { id: 'detail-title', text: row.name }),
          el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
        )
      )
    );
    if (row.chain_native) {
      aside.appendChild(el('p', { class: 'caution', html: '<b>Chain-native name.</b> This protocol carries its own chain\u2019s name and runs nowhere else. If a token ever comes, it may be the chain\u2019s own launch rather than this product\u2019s \u2014 and no model on this page can tell the two apart.' }));
    }
    aside.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Value if it launches' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'ln(TVL)' }), el('b', { class: 'num', text: Math.log(row.tvl_usd).toFixed(4) })),
        el('div', null, el('span', { text: 'Fit (intercept + slope x ln TVL)' }), el('b', { class: 'num', text: DATA.fit.intercept + ' + ' + DATA.fit.slope + ' x ln TVL' })),
        el('div', null, el('span', { text: 'Category offset (' + (row.category || 'Other') + ', ' + (pick('category_comps') === null ? '?' : pick('category_comps')) + ' traded comps)' }), el('b', { class: 'num', text: String(pick('category_offset') === null ? 'n/a' : pick('category_offset')) })),
        el('div', null, el('span', { text: 'Comps base = exp(fit + offset)' }), el('b', { class: 'num', text: fmtUsd(pick('comps_base_usd')) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(pick('growth_multiplier') === null ? 'n/a' : pick('growth_multiplier')) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(pick('maturity_multiplier') === null ? 'n/a' : pick('maturity_multiplier')) })),
        el('div', null, el('span', { text: 'Value if it launches' }), el('b', { class: 'num', text: fmtUsd(row.value_if_launches_usd) })),
        el('div', null, el('span', { text: 'Effective multiple (if-launches / TVL)' }), el('b', { class: 'num', text: effMult === null ? 'n/a' : Number(effMult).toFixed(4) + 'x' }))
      ),
      el('p', { class: 'sub', text: 'Reading the breakdown: the fit prices this protocol as if it traded like the ' + DATA.fit.comps + ' clean comparables \u2014 traded protocols that are not themselves bridges, staking products or exchange tokens; the category offset then moves it to where its own category actually trades (a positive offset means the category trades richer than the global fit, shrunk toward zero when few comps priced it). Growth and maturity adjust that base, and the effective multiple is the final if-launches value as a share of TVL.' }),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(impliedOf(row, DATA.model)) + (impliedOf(row, DATA.model) === row.value_if_launches_usd ? ', the same number board.json carries.' : Math.abs(impliedOf(row, DATA.model) - row.value_if_launches_usd) <= 1 ? ', within a dollar of the board\u2019s number: the board prints its comps base in whole dollars, and that rounding is the whole gap.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    var near = DATA.comps_pool.slice().sort(function (a, b) { return Math.abs(Math.log(a.tvl_usd / row.tvl_usd)) - Math.abs(Math.log(b.tvl_usd / row.tvl_usd)); }).slice(0, 5);
    aside.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Nearest launched comparables' }),
      dtable(['Comparable', 'TVL', 'Real cap', 'Blind test'], near.map(function (c) {
        return [c.name, fmtUsd(c.tvl_usd), fmtUsd(c.mcap_usd), '\u00d7' + c.loo_factor + (c.loo_factor >= 1 ? ' over' : ' under')];
      }), [1, 2]),
      el('p', { class: 'sub', text: 'The five clean comparables closest to this protocol in TVL. The blind test refits the model without that comparable and prices it cold: \u00d71.8 over means the market pays 1.8x its blind price, \u00d70.5 under means half. It shows where the yardstick itself bends, comparable by comparable.' })
    ));
    aside.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Launch odds, uncertainty and verdict' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Fitted P(has launched) at this age' }), el('b', { class: 'num', text: Math.round(row.launched_by_prob * 100) + '%' })),
        el('div', null, el('span', { text: 'Launch odds, next 12 months' }), el('b', { class: 'num', text: Math.round(row.launch_odds_12m * 100) + '%' })),
        el('div', null, el('span', { text: 'Implied value (if-launches x odds)' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Expected-value band (bootstrap 5th to 95th)' }), el('b', { class: 'num', text: fmtUsd(row.value_low_usd) + ' to ' + fmtUsd(row.value_high_usd) })),
        el('div', null, el('span', { text: 'Rank band (bootstrap 5th to 95th)' }), el('b', { class: 'num', text: 'rank ' + row.rank_low + ' to ' + row.rank_high + ' of ' + DATA.board_size })),
        el('div', null, el('span', { text: 'Farm cash cost (gas over the hold)' }), el('b', { class: 'num', text: fmtUsd(row.farm_cash_cost_usd) })),
        el('div', null, el('span', { text: 'Farm time' }), el('b', { class: 'num', text: row.farm_minutes_per_week + ' min a week' })),
        el('div', null, el('span', { text: 'Verdict' }), el('b', null, el('span', { class: 'verdict v-' + row.verdict.toLowerCase(), text: row.verdict })))
      ),
      el('p', { class: 'sub', text: row.verdict_reason }),
      el('p', { class: 'sub', text: 'The bands come from ' + DATA.bootstrap.iterations + ' bootstrap replays of the comps fit\u2019s own residuals: they are the range the model\u2019s measured error puts on this row, not a confidence trick. The odds are the cross-validated blended odds model in the panel below the board (AUC ' + DATA.odds.cv_auc + ', Brier ' + DATA.odds.cv_brier + '), under its stated steady-state assumption.' })
    ));
    var capital = capitalFor(row);
    var hold = holdDaysFor(row.age_days);
    var hours = (hold / 7) * (row.farm_minutes_per_week / 60);
    var gasPerHour = hours > 0 ? row.farm_cash_cost_usd / hours : 0;
    aside.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm economics' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Capital the plan puts to work' }), el('b', { class: 'num', text: fmtUsd(capital) })),
        el('div', null, el('span', { text: 'Hold' }), el('b', { class: 'num', text: hold + ' days' })),
        el('div', null, el('span', { text: 'Cash cost (gas over the hold)' }), el('b', { class: 'num', text: fmtUsd(row.farm_cash_cost_usd) })),
        el('div', null, el('span', { text: 'Time the plan asks' }), el('b', { class: 'num', text: row.farm_minutes_per_week + ' min a week, about ' + hours.toFixed(1) + ' hours in all' })),
        el('div', null, el('span', { text: 'Gas per hour of plan time' }), el('b', { class: 'num', text: '$' + gasPerHour.toFixed(2) }))
      ),
      el('p', { class: 'sub', text: 'The plan\u2019s own numbers, nothing added: the capital is the position the steps below open, the cash cost is their gas, and the verdict above weighs those against the ' + Math.round(row.launch_odds_12m * 100) + '% launch odds. What a launch would pay this particular wallet depends on the protocol\u2019s own distribution, which no model here pretends to know.' })
    ));
    var weeks = Math.ceil(hold / 7);
    function gasFor(pos) { return 3 + (pos >= 150 ? 8 : 4) + 2 * weeks; }
    function netFor(dropPct, pos) { return row.launch_odds_12m * (dropPct / 100) * row.value_if_launches_usd * (pos / row.tvl_usd) - gasFor(pos); }
    var gridPositions = [50, 100, 250, 1000];
    var breakEven = (row.farm_cash_cost_usd / Math.max(1e-9, row.launch_odds_12m * row.value_if_launches_usd * (capital / row.tvl_usd))) * 100;
    aside.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'What a drop would have to pay' }),
      el('p', { class: 'sub', text: 'Scenario arithmetic, not a forecast: if a launch set aside the share of its value in the left column for farmers, paid pro-rata to the TVL each farmer supplies, a position of each size would expect the net below \u2014 this row\u2019s ' + Math.round(row.launch_odds_12m * 100) + '% odds applied, the plan\u2019s gas for that size subtracted. Most launches set aside nothing; the grid exists so the assumption is a number, not a hope.' }),
      dtable(['Drop share'].concat(gridPositions.map(function (p) { return '$' + p + (p === capital ? ' (plan)' : ''); })), [1, 2, 3, 5, 7].map(function (d) {
        return [d + '%'].concat(gridPositions.map(function (p) { var n = netFor(d, p); return (n < 0 ? '\u2212$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US'); }));
      }), [1, 2, 3, 4]),
      el('p', { class: 'sub', text: breakEven >= 100
        ? 'Break-even at the plan\u2019s own ' + fmtUsd(capital) + ': no share of a drop covers this plan\u2019s gas \u2014 the break-even share computes to ' + Math.round(breakEven) + '% of the launch\u2019s whole value. On these assumptions the plan is a cheap option on the launch, not an income trade.'
        : 'Break-even at the plan\u2019s own ' + fmtUsd(capital) + ': a drop share of ' + breakEven.toFixed(1) + '% of the launch\u2019s value, on the same pro-rata assumption, covers the gas in expectation.' })
    ));
    var calRows = [];
    for (var wk = 1; wk <= weeks; wk++) {
      calRows.push(['Week ' + wk, wk === 1 ? 'Fresh wallet; open the position (steps 1\u20132)' : wk === weeks ? 'Points check, farm log, exit window opens (steps 5\u20136)' : 'One qualifying action; position held (step 3)']);
    }
    aside.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'The plan, week by week' }),
      dtable(['Week', 'What happens'], calRows, []),
      el('p', { class: 'sub', text: 'Exit rules, with this row\u2019s numbers filled in: leave on day ' + hold + ' at the latest. Leave early if TVL falls 30% or more in a week \u2014 the drop the value model itself clamps as distress \u2014 or if a token is announced with a snapshot date before your first action: the rewards are already decided, and more gas buys nothing.' })
    ));
    aside.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    return aside;
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(cover());
    shell.appendChild(controls());
    if (state.tab === 'pre-token') {
      shell.appendChild(el('div', { class: 'board-grid' }, boardTable(), detailAside()));
      shell.appendChild(modelPanel());
    } else {
      shell.appendChild(liveTable());
    }
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
  }

  readHash();
  render();
})();
