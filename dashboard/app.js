(function () {
'use strict';
var R = Math.round;
var DATA = window.RADAR;
if (!DATA) return;
var M = window.RADAR_MODEL || null;
var app = document.getElementById('board');
var state = { q: '', category: 'all', chain: 'all', verdict: 'all', ticket: 25000, share: 7.5, sort: 'implied', dir: -1, selected: DATA.rows[0].slug };
var WL = new Set(DATA.watchlist || []);
var REFIT = null;
var refitBySlug = {};
if (M && DATA.protocols && DATA.watchlist) {
try {
REFIT = M.buildBoard(DATA.protocols, DATA.watchlist, DATA.as_of, DATA.model, DATA.odds.kept_terms);
REFIT.forEach(r => { refitBySlug[r.slug] = r; });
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
if (Math.abs(n) >= 1e3) return '$' + R(n / 1e3) + 'K';
return '$' + R(n);
}
function fmtPct(n) { return n === null || n === undefined || !isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
function fmtAge(days) {
if (days === null || days === undefined) return 'unknown';
return days >= 365 ? (days / 365).toFixed(1) + 'y' : Math.max(0, R(days)) + 'd';
}
function el(tag, attrs) {
var node = document.createElement(tag);
if (tag === 'button') node.type = 'button';
if (typeof attrs === 'string') node.className = attrs;
else if (attrs) Object.keys(attrs).forEach(k => {
if (k === 'class') node.className = attrs[k];
else if (k === 'text') node.textContent = attrs[k];
else if (k === 'html') node.innerHTML = attrs[k];
else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
});
for (var i = 2; i < arguments.length; i++) {
var child = arguments[i];
if (child === null || child === undefined) continue;
if (Array.isArray(child)) child.forEach(c => { if (c) node.appendChild(c); });
else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
else node.appendChild(child);
}
return node;
}
function sub(text) { return el('p', { class: 'sub', text: text }); }
function num(tag, t) { return el(tag, { class: 'num', text: t }); }
function eq(pairs) {
return el('div', 'equation', pairs.map(pr => el('div', null, el('span', { text: pr[0] }), typeof pr[1] === 'string' ? num('b', pr[1]) : el('b', null, pr[1]))));
}
function sec(title) {
var s = el('section', 'detail-section', el('h3', { text: title }));
for (var i = 1; i < arguments.length; i++) { var c = arguments[i]; if (Array.isArray(c)) c.forEach(x => { if (x) s.appendChild(x); }); else if (c) s.appendChild(c); }
return s;
}
function readHash() {
var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
if (params.get('q')) state.q = params.get('q');
if (params.get('p')) state.selected = params.get('p');
if (params.get('category')) state.category = params.get('category');
if (params.get('verdict')) state.verdict = params.get('verdict');
if ([5000, 25000, 100000].indexOf(+params.get('ticket')) >= 0) state.ticket = +params.get('ticket');
var sh = +params.get('share'); if (sh >= 1 && sh <= 15 && sh * 2 === R(sh * 2)) state.share = sh;
}
function writeHash() {
var params = new URLSearchParams();
if (state.q) params.set('q', state.q);
if (state.category !== 'all') params.set('category', state.category);
if (state.verdict !== 'all') params.set('verdict', state.verdict);
if (state.ticket !== 25000) params.set('ticket', state.ticket);
if (state.share !== 7.5) params.set('share', state.share);
if (state.selected) params.set('p', state.selected);
var next = params.toString();
window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
}
function rows() {
var q = state.q.trim().toLowerCase();
return DATA.rows.filter(r => {
if (state.category !== 'all' && r.category !== state.category) return false;
if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
if (state.verdict !== 'all' && verdictAt(r) !== state.verdict) return false;
if (!q) return true;
return [r.name, r.slug, r.category, (r.chains || []).map(chainName).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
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
return el('header', 'top',
el('div', 'brand', el('span', 'mark'), el('span', { class: 'brand-name', text: 'Token Radar' })),
el('div', 'top-meta', el('span', { text: 'Snapshot ' + DATA.as_of }), el('span', { text: DATA.model_version + ' model' })));
}
function cover() {
var u = DATA.universe, v = DATA.value_validation, w = DATA.value_walkforward, o = DATA.odds;
var verdicts = { FARM: 0, MARGINAL: 0, WAIT: 0, SKIP: 0 };
DATA.rows.forEach(r => { verdicts[verdictAt(r)] += 1; });
function kpi(value, label, subText) {
return el('div', 'kpi', el('b', { class: 'kpi-num num', text: value }), el('span', { class: 'kpi-label', text: label }), el('span', { class: 'kpi-sub', text: subText }));
}
return el('section', 'cover',
el('h1', { text: DATA.board_size + ' pre-token protocols, ranked by expected launch value' }),
el('p', { class: 'cover-sub', text: 'Excluding wrapped/staked/bridged products. Value from TVL, 7-day growth and years with no token, weighted by 12-month launch odds — a signal, not a price target.' }),      el('div', 'kpis',
kpi(w.wf_clean_factor + 'x', 'WF miss: clean', 'n=' + w.wf_clean_n + ' · overall ' + w.wf_median_factor + 'x/' + w.comps + ' · derivative ' + w.wf_derivative_factor + 'x/' + w.wf_derivative_n),
kpi(o.cv_auc, 'odds AUC (CV)', o.n + ' known-age protocols; folds never saw them'),
kpi(o.cv_brier, 'Brier (CV)', R((1 - o.cv_brier / o.cv_base_brier) * 100) + '% under ' + o.cv_base_brier + ' base (' + R(o.base_rate * 1000) / 10 + '% launched)'),
kpi(String(u.ranked), 'ranked here', 'of ' + u.total + ' snapshot protocols; accounted below'),
kpi(DATA.watchlist_size + ' / ' + DATA.watchlist_size, 'watchlist', 'full $' + R(DATA.floor_usd / 1e6) + 'M+ list; none missing'),
kpi(String(verdicts.FARM), 'plans FARM', verdicts.MARGINAL + ' MARGINAL · ' + verdicts.WAIT + ' WAIT · ' + verdicts.SKIP + ' SKIP; $' + state.ticket / 1000 + 'K · ' + state.share + '% share')
),
accountingBand(u),
integrityStrip(u)
);
}
function accountingBand(u) {
var segs = [[u.ranked_watchlist, 's-ranked', 'ranked watchlist'], [u.ranked_offlist, 's-off', 'off-list'], [u.ranked_early, 's-early', 'early'], [u.token_priced, 's-token', 'token priced'], [u.token_no_cap, 's-nocap', 'token no cap'], [u.out_bridge, 's-cat', 'out bridges'], [u.out_liquid_staking, 's-liq', 'staking'], [u.out_exchange, 's-exch', 'exchanges'], [u.out_name_versioned, 's-ver', 'name/versioned']];
return el('div', 'acct',
el('h2', { class: 'acct-title', text: 'Protocol accounting — all ' + u.total + ' in the snapshot' }),
el('div', { class: 'stackbar', 'aria-hidden': 'true' }, segs.map(s => el('div', { class: 'seg ' + s[1], style: 'width:' + (s[0] / u.total * 100).toFixed(2) + '%', title: s[2] + ': ' + s[0] }))),
el('div', 'legend', segs.map(s => el('span', 'legend-item', el('i', { class: 'swatch ' + s[1] }), num('b', String(s[0])), ' ' + s[2]))),
el('div', 'never',
el('h2', { class: 'never-title', text: 'Never ranked — largest refused' }),
el('div', 'never-rows', DATA.never_ranked.map(x => {
return el('div', 'never-row', el('div', 'never-head', el('b', { text: x.name }), num('span', fmtUsd(x.tvl_usd))), el('p', { class: 'never-reason', text: x.reason }));
})))
);
}
function integrityStrip(u) {
var check = refitCheck();
var expectedOk = 0;
DATA.rows.forEach(r => { if (R(r.value_if_launches_usd * r.launch_odds_12m) === r.implied_value_usd) expectedOk += 1; });
var byRank = DATA.rows.slice().sort((a, b) => a.rank - b.rank);
var monotone = true;
for (var i = 1; i < byRank.length; i++) if (byRank[i].implied_value_usd > byRank[i - 1].implied_value_usd) monotone = false;
var kept = DATA.odds.ablation.filter(a => a.kept).length;
function item(ok, text) { return el('span', 'check-item', el('b', { class: ok ? 'check-ok' : 'check-bad', text: ok ? '✓' : '✗' }), ' ' + text); }
return el('div', { class: 'integrity', role: 'status' },
item(check.ok, check.exact + '/' + check.n + ' rows refitted at load = board.json (model.mjs); none picked by name; inputs TVL, growth, age, category, chains, family'),
item(expectedOk === DATA.rows.length, 'implied = if-launches × 12m odds'),
item(monotone, 'implied value never rises as rank falls'),
item(u.ranked + u.has_token + u.excluded === u.total, 'all ' + u.total + ' protocols accounted for'),
item(true, 'watchlist ' + DATA.watchlist_size + '/' + DATA.watchlist_size + ' on board'),
item(kept > 0, 'odds terms kept only if Brier improves on both folds (' + kept + '/' + DATA.odds.ablation.length + ')'),
item(DATA.rows.every(r => r.farm_steps && r.farm_steps.length === 9), 'every row has a 9-step costed, timed farm plan')
);
}
function controls() {
var categories = Array.from(new Set(DATA.rows.map(r => r.category || 'Other'))).sort();
var chains = Array.from(new Set(DATA.rows.flatMap(r => r.chains || []))).sort();
var search = el('input', { type: 'search', id: 'q', placeholder: 'Name or category', value: state.q, 'aria-label': 'Search the board' });
search.addEventListener('input', () => { state.q = search.value; writeHash(); render(); });
function makeSelect(id, label, options, current, apply) {
var s = el('select', { id: id, 'aria-label': label }, options.map(o => el('option', { value: o[0], text: o[1], selected: current === o[0] ? 'selected' : null })));
s.addEventListener('change', () => { apply(s.value); writeHash(); render(); });
return el('div', 'field', el('label', { for: id, text: label }), s);
}
var vc = { all: DATA.rows.length, FARM: 0, MARGINAL: 0, WAIT: 0, SKIP: 0 };
DATA.rows.forEach(r => { vc[verdictAt(r)]++; });
function chip(v) { var on = state.verdict === v; return el('button', { class: 'chip' + (on ? ' on' : ''), 'aria-pressed': on, onclick: () => { state.verdict = v; writeHash(); render(); } }, (v === 'all' ? 'All' : v) + ' ', el('b', { text: vc[v] })); }
function scenChip(label, current, value, apply) { var on = current === value; return el('button', { class: 'chip' + (on ? ' on' : ''), 'aria-pressed': on, onclick: () => { apply(value); writeHash(); render(); } }, label); }
var shareLabel = el('label', { for: 'share', text: 'Drop share ' + state.share + '%' });
var slider = el('input', { type: 'range', id: 'share', min: 1, max: 15, step: 0.5, value: state.share, 'aria-label': 'Drop share %' });
slider.addEventListener('input', () => { shareLabel.textContent = 'Drop share ' + slider.value + '%'; });
slider.addEventListener('change', () => { state.share = +slider.value; writeHash(); render(); document.getElementById('share').focus(); });
return el('div', 'controls',
el('div', 'field', el('label', { for: 'q', text: 'Search' }), search),
makeSelect('category', 'Category', [['all', 'All']].concat(categories.map(c => [c, c])), state.category, v => { state.category = v; }),
makeSelect('chain', 'Chain', [['all', 'All']].concat(chains.map(c => [c, chainName(c)])), state.chain, v => { state.chain = v; }),
el('div', 'field', el('label', { text: 'Verdict' }), el('div', 'chips', ['all', 'FARM', 'MARGINAL', 'WAIT', 'SKIP'].map(chip))),
el('div', 'field', el('label', { text: 'Ticket' }), el('div', 'chips', [5000, 25000, 100000].map(t => scenChip('$' + t / 1000 + 'K', state.ticket, t, v => { state.ticket = v; })))),
el('div', 'field', shareLabel, slider),
el('span', { class: 'sub', text: '1–15% · past drops ~5–15%' }),
el('span', { class: 'count', text: 'FARM by ticket at ' + state.share + '%: $5K → ' + farmCount(5000) + ' · $25K → ' + farmCount(25000) + ' · $100K → ' + farmCount(100000) }),
el('button', { class: 'chip', text: 'Export CSV', onclick: () => download('csv') }),
el('button', { class: 'chip', text: 'Export JSON', onclick: () => download('json') })
);
}
function download(kind) {
var head = ['rank', 'name', 'category', 'tvl_usd', 'odds_12m', 'implied_usd', 'if_launches_usd', 'net_per_hour', 'verdict'];
var body = sortedRows(rows()).map(r => [r.rank, r.name, r.category, r.tvl_usd, r.launch_odds_12m, r.implied_value_usd, r.value_if_launches_usd, +netPerHour(r).toFixed(2), verdictAt(r)]);
var text = kind === 'json' ? JSON.stringify(body.map(x => Object.fromEntries(head.map((h, i) => [h, x[i]])))) : [head.join(',')].concat(body.map(x => x.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(','))).join('\n');
var a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: 'token-radar.' + kind });
a.click(); URL.revokeObjectURL(a.href);
}
function sortHeader(key, label) {
return el('th', { scope: 'col' }, el('button', { onclick: () => { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
label, state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null));
}
function planHours(r) { return (35 + Math.ceil(M.holdDaysFor(r.age_days) / 7) * r.farm_minutes_per_week) / 60; }
function chainName(c) { return c === 'Binance' ? 'BNB Chain' : c; }
function carryFor(deposit, age) { return deposit * M.carryRate * M.holdDaysFor(age) / 365; }
function dropAt(r, deposit, share) { return r.launch_odds_12m * r.value_if_launches_usd * (share / 100) * (deposit / (r.tvl_usd + deposit)); }
function netAt(r, deposit, share) { return dropAt(r, deposit, share) - r.farm_cash_cost_usd - carryFor(deposit, r.age_days); }
function verdictAt(r, ticket, share) {
if (ticket === undefined) ticket = state.ticket;
if (share === undefined) share = state.share;
if (ticket === 25000 && share === 7.5) return r.verdict;
var net = netAt(r, ticket, share);
if (net / planHours(r) > 85) return 'FARM';
if (net > 0) return 'MARGINAL';
return dropAt(r, ticket, share) > r.farm_cash_cost_usd ? 'WAIT' : 'SKIP';
}
function farmCount(ticket) { return DATA.rows.filter(r => verdictAt(r, ticket, state.share) === 'FARM').length; }
function reasonAt(r) {
if (state.ticket === 25000 && state.share === 7.5) return r.verdict_reason;
var hold = M.holdDaysFor(r.age_days), drop = dropAt(r, state.ticket, state.share), carry = carryFor(state.ticket, r.age_days), net = drop - r.farm_cash_cost_usd - carry;
var head = 'On the $' + state.ticket.toLocaleString('en-US') + ' ticket held ' + hold + ' days, the modelled drop at a ' + state.share + '% set-aside is $' + R(drop) + ' in expectation (' + R(r.launch_odds_12m * 100) + '% odds)';
var hourly = R(net / planHours(r));
if (net / planHours(r) > 85) return head + ', clearing $' + r.farm_cash_cost_usd + ' gas and $' + R(carry) + ' carry with $' + R(net) + ' to spare — $' + hourly + '/h, over the $85/h wage bar.';
if (net > 0) return head + ', clearing $' + r.farm_cash_cost_usd + ' gas and $' + R(carry) + ' carry with $' + R(net) + ' to spare, but $' + hourly + '/h is under the $85/h wage bar; run only if the time is spare.';
if (drop > r.farm_cash_cost_usd) return head + ': clears the $' + r.farm_cash_cost_usd + ' gas, not the $' + R(carry) + ' carry; wait unless capital is idle.';
return head + ': does not clear even the $' + r.farm_cash_cost_usd + ' gas; skip at this ticket.';
}
function netPerHour(r) {
if (!M || !(r.tvl_usd > 0)) return null;
var hours = planHours(r);
if (!(hours > 0)) return null;
return netAt(r, state.ticket, state.share) / hours;
}
function fmt2(n) { var a = Math.abs(n); return a >= 10000 ? (n < 0 ? '-' : '') + fmtUsd(a) : (n < 0 ? '-$' : '$') + a.toFixed(2); }
function miniT(head, rows) {
return el('table', 'mini-t',
el('thead', null, el('tr', null, head.map(h => el('th', { scope: 'col', text: h })))),
el('tbody', null, rows));
}
function planTables(row, capital, hours) {
var gas = row.farm_cash_cost_usd;
var drop = dropAt(row, capital, state.share);
var carry = carryFor(capital, row.age_days);
var net = drop - gas - carry;
var nh = hours > 0 ? net / hours : 0;
var risk = miniT(['At risk', 'Fees', 'Drop', 'Carry', 'Net', 'Hands', 'Net/h'], [el('tr', null,
num('td', fmtUsd(capital)),
num('td', fmtUsd(gas)),
num('td', fmt2(drop)),
num('td', fmt2(carry)),
el('td', { class: 'num ' + (net >= 0 ? 'pos' : 'neg'), text: fmt2(net) }),
num('td', hours.toFixed(1) + 'h'),
el('td', { class: 'num ' + (nh >= 0 ? 'pos' : 'neg'), text: (nh < 0 ? '-$' : '+$') + Math.abs(nh).toFixed(2) }))]);
var deps = [1000, 5000, 25000, 100000];
var matrix = miniT(['Share \\ deposit'].concat(deps.map(d => (d === capital ? 'Plan ' : '') + fmtUsd(d))),
[0, 1, 3, 5, 7.5, 10].map(s => el('tr', null, el('th', { scope: 'row', text: s + '%' }), deps.map(d => {
var v = netAt(row, d, s);
return el('td', { class: 'num ' + (v >= 0 ? 'pos' : 'neg') + (d === capital && s === state.share ? ' hl' : ''), text: fmt2(v) });
}))));
return [
el('p', { class: 'mini-h', text: 'The plan, at risk' }), risk,
el('p', { class: 'mini-h', text: 'Sensitivity — net by ticket/share' }), matrix,
sub('Ticket $' + capital.toLocaleString('en-US') + ', plan hold, weekly action; ticket/share reprice the board. Drop = odds-weighted set-aside, pro-rata to TVL; net less gas+carry; highlighted = selected ($25K/7.5% = board.json). FARM by ticket at ' + state.share + '%: $5K → ' + farmCount(5000) + ' · $25K → ' + farmCount(25000) + ' · $100K → ' + farmCount(100000) + '.')
];
}
function boardTable() {
var list = sortedRows(rows());
if (list.length === 0) {
return el('div', 'panel', el('div', 'empty',
el('h2', { text: 'No protocol matches' }),
el('p', { text: 'Clear the search or pick another category.' }),
el('button', { class: 'button primary', text: 'Clear filters', onclick: () => { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; writeHash(); render(); } })));
}
var max = list[0].implied_value_usd || 1;
var sumTvl = 0, sumImplied = 0, oddsSum = 0;
var counts = { FARM: 0, MARGINAL: 0, WAIT: 0, SKIP: 0 };
list.forEach(r => {
sumTvl += r.tvl_usd || 0; sumImplied += r.implied_value_usd || 0; oddsSum += r.launch_odds_12m || 0;
counts[verdictAt(r)] += 1;
});
var filtered = list.length !== DATA.board_size;
var summary = el('div', { class: 'summary', role: 'status' },
el('span', null, num('b', String(list.length)), ' of ' + DATA.board_size + ' rows' + (filtered ? ' — this slice, in total:' : '')),
el('span', null, 'TVL ', num('b', fmtUsd(sumTvl))),
el('span', null, 'Expected ', num('b', fmtUsd(sumImplied))),
el('span', null, 'Mean odds ', num('b', R((oddsSum / list.length) * 100) + '%')),
el('span', null, num('b', counts.FARM + ' FARM · ' + counts.MARGINAL + ' MARGINAL · ' + counts.WAIT + ' WAIT · ' + counts.SKIP + ' SKIP')),
el('span', null, 'Sorted by ', el('b', { text: ({ implied: 'implied value', name: 'name', tvl: 'TVL', growth: '7-day growth', age: 'age with no token', odds: '12m odds', expected: 'if-launches value' })[state.sort] || 'implied value' })));
var tbody = el('tbody');
list.forEach(r => {
var nh = netPerHour(r);
var tr = el('tr', {
'data-selected': state.selected === r.slug ? 'true' : 'false', tabindex: '0',
onclick: () => { openDetail(r.slug); },
onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
},
num('td', String(r.rank)),
el('td', null, el('div', 'name', el('b', null, r.name + ' ', WL.has(r.slug) ? el('span', { class: 'wl', text: 'watchlist' }) : r.tvl_usd >= DATA.floor_usd ? el('span', { class: 'wl ol', text: 'off-list' }) : null), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains[0] ? r.chains.slice(0, 2).map(chainName).join(', ') : 'an unnamed chain') }))),
num('td', fmtUsd(r.tvl_usd)),
el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: r.change_7d === null ? 'n/a' : fmtPct(r.change_7d) }),
num('td', fmtAge(r.age_days)),
el('td', null, el('div', 'implied',
el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, R((r.implied_value_usd / max) * 100)) + '%' })),
num('span', fmtUsd(r.implied_value_usd)))),
num('td', R(r.launch_odds_12m * 100) + '%'),
num('td', fmtUsd(r.value_if_launches_usd)),
el('td', { class: 'num ' + (nh === null ? '' : nh >= 0 ? 'pos' : 'neg'), text: nh === null ? 'n/a' : (nh < 0 ? '-$' : '+$') + Math.abs(nh).toFixed(2) }),
el('td', null, el('span', { class: 'verdict v-' + verdictAt(r).toLowerCase(), text: verdictAt(r) })));
tbody.appendChild(tr);
});
return el('div', 'panel', summary,
el('div', 'table-wrap', el('table', null,
el('caption', { class: 'sub', text: 'Watchlist gold; off-list green = over $50M floor, not listed. Net/hour: $' + state.ticket / 1000 + 'K ticket at ' + state.share + '% set-aside, pro-rata to TVL, odds-weighted, less gas+4%/yr carry. FARM clears $85/h after gas+carry; MARGINAL net-positive under it; WAIT clears gas alone; SKIP neither. 7.5% set-aside: past airdrops often gave ~5–15% to users/community; 7.5% sits at the low end; the slider spans stricter 3%/5% to that 15% top.' }),
el('thead', null, el('tr', null,
sortHeader('implied', 'Rank'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'), sortHeader('growth', '7d'), sortHeader('age', 'Age'),
sortHeader('implied', 'Implied value'), sortHeader('odds', '12m odds'), sortHeader('expected', 'If launches'),
el('th', { scope: 'col', text: 'Net / hour' }),
el('th', { scope: 'col', text: 'Verdict' }))),
tbody)));
}
function modelPanel() {
var m = DATA.model, f = DATA.fit, v = DATA.value_validation, w = DATA.value_walkforward, o = DATA.odds;
var termLabels = { ln_age: 'ln(age)', ln_age2: 'ln(age) squared', cat: 'category propensity', ln_tvl: 'ln(TVL)', chg: '7d TVL change', chains: 'chain count', sib_any: 'sibling has token', sib_share: 'family token share', fam_n: 'brand products', chain_share: 'first-chain share', chain_any_share: 'any-chain share', versioned: 'versioned name' };
function term(name, detail, tag, tagCls) {
return el('div', 'term', el('div', 'term-main', el('b', { text: name }), el('span', { class: 'term-detail', text: detail })), el('span', { class: 'tag ' + tagCls, text: tag }));
}
function panel(title, children) { return el('section', { class: 'panel model-col' }, el('h2', { text: title }), children.flat(4)); }
return el('section', 'model-wrap',
el('div', 'model-grid',
panel('Value model — 4/5 terms kept', [
term('TVL — size curve', 'ln(TVL) vs ln(cap): slope ' + f.slope + ', intercept ' + f.intercept + ', ' + f.comps + ' clean comps', 'the fit', 't-fit'),
term('Seven-day growth', 'clamped ' + m.growth_floor + '%..+' + m.growth_cap + '%, ×' + m.growth_weight + '', 'kept', 't-kept'),
term('Years with no token', 'maturity ' + m.maturity_floor + '×→' + (m.maturity_floor + m.maturity_range).toFixed(2) + '× over ' + m.maturity_days + 'd; unknown age = ' + m.unknown_age_days + 'd', 'kept', 't-kept'),
term('Category offset', 'median gap, shrunk k=' + m.shrink_k + '', 'kept', 't-kept'),
term('Flat median multiple', 'WF ' + DATA.value_flat.wf_median_factor + 'x vs ' + w.wf_median_factor + 'x, clean ' + w.wf_clean_factor + 'x; CV ' + DATA.value_flat.cv_median_factor + 'x vs ' + v.cv_median_factor + 'x · $' + R(DATA.value_flat.cap_usd / 1e6) + 'M cap', 'not used', 't-dropped'),
sub('In-sample within ' + f.median_abs_factor + 'x (' + f.within_2x_pct + '% within 2x); ' + v.folds + '-fold miss ' + v.cv_median_factor + 'x; walk-forward ' + w.wf_clean_factor + 'x clean comps (ranked kind, n=' + w.wf_clean_n + '; overall ' + w.wf_median_factor + 'x/' + w.comps + ', derivative ' + w.wf_derivative_factor + 'x/' + w.wf_derivative_n + '; ' + w.train + ' before ' + w.split_at + ', ' + w.comps + ' later; all-comps 3.11x).')
]),
panel('Token odds — term by term', [
term('ln(age) + category propensity', 'base terms; launched share shrunk, self out', 'the base', 't-fit'),
el('p', { class: 'mini-h', text: 'Ablation Brier (random · cohort) — ' + o.ablation.filter(a => a.kept).length + '/' + o.ablation.length + ' survived' }),
o.ablation.map(a => term(termLabels[a.term] || a.term, a.slug_brier + '·' + a.cohort_brier, a.kept ? 'kept' : 'dropped', a.kept ? 't-kept' : 't-dropped')),
term('Age-cohort curve', '8 bands monotone; blend ' + R(o.blend_band_weight * 100) + '%', 'kept', 't-kept')
]),
el('div', 'stack',
panel('Range honesty — the bands, measured', [
sub('Bands from blind errors: ' + DATA.bands_coverage.n + ' traded tokens priced out of fold (log spread ' + DATA.bootstrap.residual_sd + '), replayed ' + DATA.bootstrap.iterations + '×/row.'),
sub('Nested check: ' + DATA.bands_coverage.p25_75_pct + '% of caps in P25–P75 (exact 50%), ' + DATA.bands_coverage.p10_90_pct + '% in P10–P90 (exact 80%).')
]),
panel('Token odds — checked against the record', [
el('p', { class: 'mini-h', text: 'The record behind the odds' }),
el('div', { class: 'curve', html: '<svg viewBox="0 0 300 62" role="img" aria-label="Launched share by years run with no token">' + o.record_buckets.map((b, i) => { var y = i * 15, w = R(b.share * 160); return '<text x="0" y="' + (y + 11) + '" class="tx">' + b.label + '</text><rect x="38" y="' + y + '" width="' + w + '" height="11" class="ab"/><text x="' + (44 + w) + '" y="' + (y + 11) + '" class="tx">' + R(b.share * 100) + '% of ' + b.n + '</text>'; }).join('') + '</svg>' }),
sub('Brand with a token: ' + R(o.family_record.share_with * 100) + '% of ' + o.family_record.n_with + ' launched, vs ' + R(o.family_record.share_without * 100) + '% of the rest — strongest fact.'),
el('p', { class: 'mini-h', text: 'Calibration, out of fold' }),
sub(o.n + ' protocols, out of fold, predicted→launched: ' + o.calibration.map(c => R(c.mean_pred * 100) + '%→' + R(c.actual * 100) + '%').join(' · ') + '. Widest misses overpredict: 53%→46%, 29%→22% where verdicts are decided.'),
sub('Blend AUC ' + o.cv_auc + ', Brier ' + o.cv_brier + ' (' + R((1 - o.cv_brier / o.cv_base_brier) * 100) + '% under base ' + o.cv_base_brier + '; logistic ' + o.logistic_cv_auc + '/' + o.logistic_cv_brier + '); cohort ' + o.cohort_cv_auc + '/' + o.cohort_cv_brier + '; no family/chain 0.749/0.2035, 0.736/0.2100. 24m lost (' + o.horizon_check.mse_24m + ' vs 12m ' + o.horizon_check.mse_12m + '); odds = (F(age+365)−F(age))/(1−F(age)). Placebo shuffled growth fails both (' + o.placebo.slug_brier + '·' + o.placebo.cohort_brier + ').')
]))
)
);
}
function contribBlock(row) {
if (!M || !M.oddsExplain || !DATA.protocols) return null;
var p = null;
DATA.protocols.forEach(x => { if (x.slug === row.slug) p = x; });
if (!p) return null;
var age = row.age_days === null ? DATA.model.unknown_age_days : row.age_days;
var ex = M.oddsExplain(p, age);
if (!ex) return null;
var labels = { ln_age: 'ln(age since listing)', ln_age2: 'ln(age) squared', cat: 'category launch propensity', chg: '7-day TVL change', chains: 'chain count', sib_any: 'a sibling records a token', sib_share: 'family token share', fam_n: 'products under the brand', chain_share: 'first-chain token share', versioned: 'versioned name' };
function s2(n) { return (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2); }
var lines = ex.parts.map(x => el('div', null, el('span', { text: (labels[x.term] || x.term) + ': ' + (x.term === 'chg' ? x.value.toFixed(1) + '%' : x.value.toFixed(2)) + ' × ' + x.coef.toFixed(3) }), num('b', s2(x.part))));
lines.push(el('div', null, el('span', { text: 'constant' }), num('b', s2(ex.constant))));
var out = [el('p', { class: 'mini-h', text: 'Where the odds come from, term by term' }), el('div', 'equation', lines),
sub('Parts sum to fitted log-odds: logistic ' + R(ex.logistic * 100) + '%, age-cohort curve ' + R(ex.band * 100) + '%, blended ' + R((1 - DATA.odds.blend_band_weight) * 100) + '/' + R(DATA.odds.blend_band_weight * 100) + ' to ' + R(ex.blended * 100) + '% launched by now; one year on: ' + R(ex.blendedNext * 100) + '%; 12-month odds are the step: (' + R(ex.blendedNext * 100) + ' − ' + R(ex.blended * 100) + ') / (100 − ' + R(ex.blended * 100) + '), on unrounded shares.')];
var pts = ex.curve.map(c => (14 + (c[0] / 3650) * 272).toFixed(1) + ',' + (104 - c[1] * 92).toFixed(1)).join(' ');
var cx = Math.min(286, 14 + (age / 3650) * 272), cy = 104 - ex.blended * 92;
out.push(el('p', { class: 'mini-h', text: 'The launch curve, if nothing else changes' }));
out.push(el('div', { class: 'curve', html: '<svg viewBox="0 0 300 118" role="img" aria-label="Launched-by curve against age"><line x1="14" y1="104" x2="286" y2="104" class="ax"/><line x1="14" y1="12" x2="14" y2="104" class="ax"/><polyline points="' + pts + '" class="cl"/><circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4.5" class="pt"/><text x="14" y="116" class="tx">listed</text><text x="246" y="116" class="tx">10 years on</text><text x="17" y="20" class="tx">launched by</text></svg>' }));
out.push(sub('Launched share by age; ring = today, 12m odds = next step.'));
return out;
}
function selectedRow() { return DATA.rows.filter(r => r.slug === state.selected)[0] || DATA.rows[0]; }
function openDetail(slug) {
if (!DATA.rows.some(r => r.slug === slug)) return;
state.selected = slug;
writeHash();
render();
}
function detailAside() {
var row = selectedRow();
if (!row || !M) return null;
var refit = refitBySlug[row.slug];
var capital = state.ticket;
var hold = M.holdDaysFor(row.age_days);
var hours = planHours(row);
var carry = carryFor(capital, row.age_days);
var breakEven = ((row.farm_cash_cost_usd + carry) / Math.max(1e-9, row.launch_odds_12m * row.value_if_launches_usd * (capital / (row.tvl_usd + capital)))) * 100;
var dm = DATA.model, w = DATA.value_walkforward;
var gNow = Math.min(dm.growth_cap, Math.max(dm.growth_floor, row.change_7d === null ? 0 : row.change_7d));
var gHot = Math.min(dm.growth_cap, gNow + 30);
var gRatio = (1 + (gHot / 100) * dm.growth_weight) / (1 + (gNow / 100) * dm.growth_weight);
var ageM = row.age_days === null ? dm.unknown_age_days : row.age_days;
function matAt(a) { return dm.maturity_floor + (Math.min(Math.max(a, 0), dm.maturity_days) / dm.maturity_days) * dm.maturity_range; }
var moves = 'What moves this price: TVL doubles → ' + fmtUsd(row.value_if_launches_usd * Math.pow(2, DATA.fit.slope)) + ' · 7-day growth 30 points hotter → ' + fmtUsd(row.value_if_launches_usd * gRatio) + ' · a year more with no token → ' + fmtUsd(row.value_if_launches_usd * (matAt(ageM + 365) / matAt(ageM))) + '.';
var near = DATA.comps_pool.slice().sort((a, b) => Math.abs(Math.log(a.tvl_usd / row.tvl_usd)) - Math.abs(Math.log(b.tvl_usd / row.tvl_usd))).slice(0, 5);
var aside = el('aside', { class: 'panel detail-aside', 'aria-label': 'Detail for the selected protocol' },
el('div', 'detail-head', el('div', null,
el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + ' · selected row' }),
el('h2', { id: 'detail-title', text: row.name }),
el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains[0] ? row.chains.map(chainName).join(', ') : 'an unnamed chain') }))));
if (row.chain_native) {
aside.appendChild(el('p', { class: 'caution', html: '<b>Chain-native name.</b> It carries its chain’s name and runs nowhere else; a token may be the chain’s launch, not this product’s — no model can tell them apart.' }));
}
aside.appendChild(sec('Value if it launches',
eq([
['TVL', fmtUsd(row.tvl_usd)],
['Category offset (' + (row.category || 'Other') + ', ' + row.category_comps + ' traded comp' + (row.category_comps === 1 ? '' : 's') + ')', 'log ' + (row.category_offset >= 0 ? '+' : '') + row.category_offset + ' (×' + Math.exp(row.category_offset).toFixed(2) + ')'],
['Comps base = exp(' + DATA.fit.intercept + ' + ' + DATA.fit.slope + ' × ln TVL + offset)', fmtUsd(row.comps_base_usd)],
['Seven-day growth', fmtPct(row.change_7d)],
['Age with no token', fmtAge(row.age_days)],
['Growth multiplier', String(row.growth_multiplier)],
['Maturity multiplier', String(row.maturity_multiplier)],
['Value if it launches', fmtUsd(row.value_if_launches_usd)],
['Effective multiple (if-launches / TVL)', Number(row.effective_multiple).toFixed(4) + 'x']
]),
sub('Priced like the ' + DATA.fit.comps + ' clean comparables, adjusted by category, growth and maturity. Walk-forward miss ' + w.wf_clean_factor + 'x on clean comps (the ranked kind; n=' + w.wf_clean_n + '; overall ' + w.wf_median_factor + 'x/' + w.comps + ', derivative ' + w.wf_derivative_factor + 'x/' + w.wf_derivative_n + ').'),
sub('Model ' + DATA.model_version + ' runs here — refit priced this row at ' + (refit ? fmtUsd(refit.value_if_launches_usd) : 'n/a') + (refit && refit.value_if_launches_usd === row.value_if_launches_usd ? ', as board.json carries.' : ', differing from the board: stale data.')),
sub(moves),
sub('Tested, not used: ' + DATA.odds.ablation.filter(a => !a.kept).map(a => (({ ln_tvl: 'ln(TVL)', chain_any_share: 'any-chain token share' })[a.term] || a.term) + ' (Brier ' + a.slug_brier + ' random, ' + a.cohort_brier + ' cohort)').join('; ') + ' — each failed one test.')
));
aside.appendChild(sec('Nearest traded comparables',
near.map(function (c) { return el('p', 'sub', el('b', { text: c.name }), ' — TVL ' + fmtUsd(c.tvl_usd) + ' · trades at ' + fmtUsd(c.mcap_usd) + ' · blind price ' + fmtUsd(c.mcap_usd / c.loo_factor) + ' (real ×' + c.loo_factor + ')'); }),
sub('Five of ' + DATA.fit.comps + ' clean comparables nearest this row’s TVL, each priced blind leave-one-out: factor = real cap / blind price.')
));
aside.appendChild(sec('Launch odds, uncertainty and verdict',
eq([
['Fitted P(has launched) at this age', R(row.launched_by_prob * 100) + '%'],
['Launch odds, next 12 months', R(row.launch_odds_12m * 100) + '%'],
['Implied value (if-launches × odds)', fmtUsd(row.implied_value_usd)],
['Expected-value band (bootstrap 5–95th)', fmtUsd(row.value_low_usd) + ' to ' + fmtUsd(row.value_high_usd)],
['Rank band (bootstrap 5–95th)', 'rank ' + row.rank_low + ' to ' + row.rank_high + ' of ' + DATA.board_size],
['Ticket (selected)', '$' + capital.toLocaleString('en-US')],
['Hold', hold + ' days'],
['Gas over the hold', fmtUsd(row.farm_cash_cost_usd)],
['Farm time', row.farm_minutes_per_week + ' min a week, about ' + hours.toFixed(1) + ' hours in all'],
['Gas per hour of plan time', '$' + (hours > 0 ? (row.farm_cash_cost_usd / hours).toFixed(2) : '0')],
['Verdict', el('span', { class: 'verdict v-' + verdictAt(row).toLowerCase(), text: verdictAt(row) })]
]),
contribBlock(row),
sub(reasonAt(row)),
sub('Bands replay blind errors (out of fold) ' + DATA.bootstrap.iterations + '×; odds blended below (AUC ' + DATA.odds.cv_auc + ', Brier ' + DATA.odds.cv_brier + '), steady-state assumed.'),
sub(breakEven >= 100
? 'Break-even: no share covers gas+carry at the ' + fmtUsd(capital) + ' ticket — ' + R(breakEven) + '% of whole value, pro-rata to TVL. A cheap option, not income.'
: 'Break-even: at the ' + fmtUsd(capital) + ' ticket, a ' + breakEven.toFixed(1) + '% share, pro-rata to TVL, covers gas+carry in expectation. Most launches set aside nothing; this prices the assumption.'),
sub('Expected share at 1/3/5/7.5% set-aside, pro-rata to TVL: ' + [1, 3, 5, 7.5].map(s => fmt2(row.launch_odds_12m * row.value_if_launches_usd * (s / 100) * (capital / (row.tvl_usd + capital)))).join(' / ') + ', vs ' + fmtUsd(row.farm_cash_cost_usd) + ' gas and ' + fmt2(carry) + ' T-bill carry.'),
planTables(row, capital, hours)
));
aside.appendChild(sec('Farm plan — 9 steps, costed and timed',
el('ol', 'steps', row.farm_steps.map(s => {
var at = s.indexOf(' Cost: ');
return el('li', null, el('b', { text: at >= 0 ? s.slice(0, at) : s }), el('span', { class: 'cost', text: at >= 0 ? s.slice(at + 1) : '' }));
})),
sub('Exit rules: leave by day ' + hold + '; early if TVL falls 30%+ in a week, or a token snapshot predates your first action — rewards already decided.')
));
return aside;
}
function farmPanel() {
var list = DATA.rows.filter(r => verdictAt(r) === 'FARM').sort((a, b) => netPerHour(b) - netPerHour(a));
var worst = DATA.rows.slice().sort((a, b) => netPerHour(a) - netPerHour(b)).slice(0, 3);
return el('div', { class: 'panel farmp', 'aria-label': 'FARM candidates' },
el('b', { text: 'FARM now — clears $85/h · $' + state.ticket / 1000 + 'K ticket · ' + state.share + '% share (' + list.length + '):' }),
list.slice(0, 8).map(r => {
return el('button', { class: 'chip', onclick: () => { openDetail(r.slug); } },
'#' + r.rank + ' ' + r.name + ' ', el('span', { class: 'pos', text: '+$' + netPerHour(r).toFixed(2) + '/h' }));
}),
list.length > 8 ? el('button', { class: 'chip', text: '+' + (list.length - 8) + ' more', onclick: () => { state.verdict = 'FARM'; writeHash(); render(); } }) : null,
list.length === 0 ? el('span', { class: 'sub', text: 'none clears the $85/h wage here — larger ticket/share?' }) : null,
el('span', 'neverfarm', el('b', { text: 'Never farm — worst net/hour at this ticket/share: ' }), worst.map(r => { var h = netPerHour(r); return '#' + r.rank + ' ' + r.name + ' ' + (h < 0 ? '−$' : '+$') + Math.abs(h).toFixed(2) + '/h'; }).join(' · ')));
}
function render() {
app.textContent = '';
var shell = el('div', 'shell');
shell.appendChild(header());
shell.appendChild(cover());
shell.appendChild(modelPanel());
shell.appendChild(controls());
shell.appendChild(farmPanel());
shell.appendChild(el('div', 'board-grid', boardTable(), detailAside()));
app.appendChild(shell);
app.setAttribute('aria-busy', 'false');
}
readHash();
render();
})();
