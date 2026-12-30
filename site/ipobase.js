// IPO Base Setup: first section of the IPO page. Data comes from ipo_base.py.
(async () => {
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
let B; try { B = (await (await fetch('data/ipos.json', { cache: 'no-cache' })).json()).base; } catch { return; }
if (!B) return;
$('base').hidden = false;
const pr = x => x == null ? '–' : x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), fd = (d, y) => new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(y && { year: 'numeric' }) });
const sg = (x, u = '%', d = 1) => x == null ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d) + u, cl = x => x > 0 ? 'up' : x < 0 ? 'dn' : '';
const url = s => 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent('NSE:' + s.replace(/[&-]/g, '_')), A = (s, n) => `<a href="${url(s)}" target="_blank" rel="noopener" title="${esc(n)}">${esc(s)}</a>`;
const NAME = { Triggered: 'Breaking out', Watching: 'Too new' }, lab = s => NAME[s] || s, n = k => B.stocks.filter(x => x.state === k).length;
let tab = 'scan', pick = 'all', age = 'all', q = '', yq = '', oc = 'all', vol = false;
const age_ok = x => age === 'all' || (age === 'a' ? x.age >= 5 && x.age <= 10 : x.age >= 11 && x.age <= 21);
const press = (id, v) => $(id).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));

$('bw').textContent = `Daily bars to ${fd(B.date, 1)}, mainboard listings only.`;
$('btabs').innerHTML = [['scan', `Base Scanner (${B.stocks.length})`], ['young', `Young IPO List (${B.young.length})`], ['test', `Backtest (${B.sum.n.toLocaleString('en-IN')})`], ['how', 'How this works']].map(([v, t]) => `<button data-v="${v}">${t}</button>`).join('');
$('tiles').innerHTML = [['all', 'Tracked', B.stocks.length], ...['Ready', 'Triggered', 'Forming', 'Failed'].map(k => [k, lab(k) , n(k)]), ['Watching', 'Too new', n('Watching')]].map(([v, t, c]) => `<button data-v="${v}">${t}<b>${c}</b></button>`).join('');

const card = x => `<a class="${x.state}" href="${url(x.s)}" target="_blank" rel="noopener" title="${esc(x.n)}"><span class="t"><strong>${esc(x.s)}</strong><span class="bdg day">Day ${x.age}</span></span><span class="bdg stt">${lab(x.state)}</span>${x.ago != null ? (x.ago ? x.ago + 'd ago' : 'Today') : ''}
  <span class="x">Close ${pr(x.close)} · Base −${x.base.toFixed(1)}%</span>${x.entry ? `<span class="x">Entry ${pr(x.entry)} · Stop ${pr(x.stop)}</span>` : ''}<span class="x">Volume ${x.vdu == null ? '–' : x.vdu + '% of 10d avg'}</span>${x.flags.length ? `<span class="x">${x.flags.join(' · ')}</span>` : ''}</a>`;
function scan() {
  press('tiles', pick); press('ages', age);
  const all = B.stocks.filter(x => pick === 'all' || x.state === pick);
  const top = all.filter(x => x.age <= 21 && age_ok(x) && (pick !== 'all' || !['Failed', 'Watching'].includes(x.state)));
  $('cards').innerHTML = top.map(card).join('') || '<p style="margin:0">No recent IPO fits this filter.</p>';
  const t = all.filter(x => !q || x.s.includes(q) || x.n.toUpperCase().includes(q));
  $('bcount').textContent = `${t.length} of ${B.stocks.length} stocks`;
  $('btable').innerHTML = `<thead><tr><th class="name">Stock</th><th>Age</th><th>Status</th><th>Quiet day</th><th>Below high</th><th>Close</th><th>Entry</th><th>Stop</th><th>Breakout volume</th><th>vs Nifty</th><th>₹ Cr a day</th><th>Notes</th></tr></thead><tbody>${t.map(x => `<tr><td class="name">${A(x.s, x.n)}${x.ckt == null ? '' : `<small>${x.ckt ? 'Ckt ' + x.ckt + '%' : 'No ckt'}</small>`}</td><td>Day ${x.age}</td><td><span class="${x.state}"><span class="stt" style="font-weight:600">${lab(x.state)}</span></span></td><td>${x.w ? `lowest of ${x.w}` : '–'}</td><td>${x.base.toFixed(1)}%</td><td>${pr(x.close)}</td><td>${pr(x.entry)}</td><td>${pr(x.stop)}</td><td>${x.vol == null ? '–' : x.vol.toFixed(2) + 'x'}</td><td class="${cl(x.rs)}">${sg(x.rs)}</td><td>${x.cr.toFixed(1)}</td><td>${x.flags.join(', ') || '–'}</td></tr>`).join('')}</tbody>`;
}
function young() { const t = B.young.filter(x => !yq || x[0].includes(yq) || x[1].toUpperCase().includes(yq));
  $('ytable').innerHTML = `<thead><tr><th class="name">Stock</th><th>Listed</th><th>Sessions</th><th>Close</th><th>From listing day</th><th>Below high</th><th>₹ Cr a day</th></tr></thead><tbody>${t.map(x => `<tr><td class="name">${A(x[0], x[1])}</td><td>${fd(x[2], 1)}</td><td>${x[3]}</td><td>${pr(x[4])}</td><td class="${cl(x[5])}">${sg(x[5])}</td><td>${x[6].toFixed(1)}%</td><td>${x[7].toFixed(1)}</td></tr>`).join('')}</tbody>`; }
function test() { const S = B.sum, t = B.tests.filter(x => (oc === 'all' || x.out === oc) && (!vol || x.vol >= 2));
  $('tsum').innerHTML = S.groups.map(g => `<div><h4>${g.name}</h4><table><thead><tr><th class="name"></th><th>Finished</th><th>Winners</th><th>Average</th></tr></thead><tbody>${g.rows.map(r => `<tr><td class="name">${r[0]}</td><td>${r[2]}</td><td>${r[3] == null ? '–' : r[3] + '%'}</td><td class="${cl(r[4])}">${sg(r[4], 'R', 2)}</td></tr>`).join('')}</tbody></table></div>`).join('');
  $('tline').textContent = `${S.n.toLocaleString('en-IN')} breakouts in the first 42 sessions of every mainboard listing over the past year. ${S.done.toLocaleString('en-IN')} have finished: ${Math.round(100 * S.won / S.done)}% made money and the average result is ${sg(S.avg, 'R', 2)} before costs. 1R is the 5% risked between entry and stop.`;
  $('ttable').innerHTML = `<thead><tr><th class="name">Stock</th><th>Quiet day</th><th>Breakout</th><th>Entry</th><th>Stop</th><th>Volume</th><th>Result</th><th>Best gain</th><th>R</th></tr></thead><tbody>${t.map(x => `<tr><td class="name">${A(x.s, '')}</td><td>${fd(x.q)}<small>${x.w}d</small></td><td>${fd(x.b)}</td><td>${pr(x.entry)}</td><td>${pr(x.stop)}</td><td>${x.vol.toFixed(2)}x</td><td>${x.out}</td><td>${x.max.toFixed(1)}%</td><td class="${cl(x.r)}">${sg(x.r, '', 2)}</td></tr>`).join('')}</tbody>`; $('tcount').textContent = `Showing ${t.length} of the latest ${B.tests.length}`; }
const show = v => { tab = v; press('btabs', v); ['scan', 'young', 'test', 'how'].forEach(k => $('p-' + k).hidden = k !== v); ({ scan, young, test }[v] || (() => {}))(); };
$('btabs').onclick = e => { const v = e.target.dataset.v; if (v) show(v); };
$('tiles').onclick = e => { const v = e.target.closest('button')?.dataset.v; if (v) { pick = v; scan(); } };
$('ages').onclick = e => { const v = e.target.dataset.v; if (v) { age = v; scan(); } };
$('bq').oninput = () => { q = $('bq').value.trim().toUpperCase(); scan(); }; $('yq').oninput = () => { yq = $('yq').value.trim().toUpperCase(); young(); };
$('oc').onchange = () => { oc = $('oc').value; test(); }; $('tv').onclick = () => { vol = !vol; $('tv').setAttribute('aria-pressed', vol); test(); };
show('scan');
})();
