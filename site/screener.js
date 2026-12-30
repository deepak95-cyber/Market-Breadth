// Screener page: clusters, momentum, 52-week highs and RS lists. Loads data/stocks.json.
(async () => {
const $ = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const sg = (x, d = 0) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d);
const fd = d => new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('nbb-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('nbb-' + k, JSON.stringify(v)); } catch {} } };
const csv = r => r.map(x => x.map(c => /[",\n]/.test(c ?? '') ? '"' + String(c).replace(/"/g, '""') + '"' : c ?? '').join(',')).join('\n');
const tv = s => 'NSE:' + s.replace(/[&-]/g, '_'), url = s => 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(tv(s));
const say = t => { const e = $('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(say.t); say.t = setTimeout(() => e.style.display = 'none', 2600); };
const copy = async t => { try { await navigator.clipboard.writeText(t); say('Copied. Paste it into a TradingView watchlist.'); } catch { say('Your browser blocked the copy.'); } };
const dl = window.claude?.use ? window.claude.use('downloads').catch(() => null) : null;
const save = async (filename, data) => {
  if (dl) { const d = await dl; if (!d) return say('Downloads are not available in this view.'); try { await d.save({ filename, data }); } catch { say('Nothing was saved.'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
let K; try { const r = await fetch('data/stocks.json', { cache: 'no-cache' }); if (!r.ok) throw 0; K = await r.json(); } catch { $('when').textContent = 'The stock data could not be loaded. Reload the page to try again.'; return; }
$('when').textContent = `Close of ${fd(K.date)}. ${K.rows.length.toLocaleString('en-IN')} liquid stocks. Click a stock for its chart.`;
document.querySelectorAll('.hd').forEach(h => { const s = h.parentElement, b = document.createElement('button'), k = 'hide-screener'; b.className = 'hide'; const p = x => { s.classList.toggle('off', x); b.textContent = x ? 'Show' : 'Hide'; b.setAttribute('aria-label', b.textContent + ' ' + h.firstElementChild.textContent); };
  h.append(b); p(!!store.get(k, {})[s.id]); b.onclick = () => { const x = !s.classList.contains('off'), o = store.get(k, {}); o[s.id] = x; store.set(k, o); p(x); }; });

const R = K.rows.map(r => Object.fromEntries(K.cols.map((c, i) => [c, r[i]]))), ind = r => K.industries[r.industry];
const group = f => { const m = new Map(); for (const r of R) { const k = ind(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return [...m].filter(([, a]) => a.length >= 3).map(([k, a]) => ({ k, a, ...f(a) })); };
const chips = (el, rs, f) => { el.innerHTML = rs.map(r => `<a href="${url(r.symbol)}" target="_blank" rel="noopener" title="${esc(r.name)} · ${esc(ind(r))}">${esc(r.symbol)}<small>${f(r)}</small></a>`).join('') || '<small>No stock meets this test.</small>'; };
const rows = (el, gs, bar, val, pick) => { let all = false; const go = () => { el.innerHTML = gs.slice(0, all ? 99 : 14).map((g, i) => `<button data-g="${i}"><span>${esc(g.k)} <small>${g.a.length} stocks</small></span><span class="b">${bar(g)}</span><span class="v">${val(g)}</span></button>`).join('') + (gs.length > 14 ? `<button class="more" data-m style="display:block;text-align:center">${all ? 'Show fewer' : `Show all ${gs.length} industries`}</button>` : ''); };
  go(); el.onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('m' in b.dataset) { all = !all; go(); } else pick(gs[+b.dataset.g], b); }; };
const B = (p, c) => `<i style="width:${Math.min(100, p)}%;background:var(--${c})"></i>`, lists = {};
const pack = (rs, extra) => ({ rs, csv: () => csv([['Symbol', 'Company', 'Industry', 'Close', 'RS', 'Below 52w high %', extra[0]], ...rs.map(r => [r.symbol, r.name, ind(r), r.close, r.rs, r.belowHigh, extra[1](r)])]) });
function clusters() {
  const gs = group(a => ({ h3: a.filter(r => r.highs & 2), h1: a.filter(r => r.highs & 1) })).filter(g => g.h1.length || g.h3.length).sort((x, y) => y.h3.length / y.a.length - x.h3.length / x.a.length || y.h1.length / y.a.length - x.h1.length / x.a.length), mx = Math.max(...gs.map(g => g.h1.length / g.a.length), .01);
  rows($('cl'), gs, g => B(100 * g.h1.length / g.a.length / mx, 'up2') + B(100 * g.h3.length / g.a.length / mx, 'up'), g => `${g.h3.length} at 3M, ${g.h1.length} at 1M`, (g, b) => { if (b.nextElementSibling?.className === 'chips') return b.nextElementSibling.remove(); const d = document.createElement('div'); d.className = 'chips'; d.style.margin = '8px 0'; chips(d, g.h1, r => r.highs & 8 ? '52W' : r.highs & 4 ? '6M' : r.highs & 2 ? '3M' : '1M'); b.after(d); });
  if (!gs.length) $('cl').textContent = 'No industry has a stock at a fresh high.';
  lists.clus = pack(gs.flatMap(g => g.h1), ['High', r => r.highs & 8 ? '52W' : r.highs & 4 ? '6M' : r.highs & 2 ? '3M' : '1M']);
  lists.clus.csv = () => csv([['Industry', 'Stocks', 'At 3M high', 'At 1M high', 'Names'], ...gs.map(g => [g.k, g.a.length, g.h3.length, g.h1.length, g.h1.map(r => r.symbol).join(' ')])]);
}
const inI = v => r => v === '' || ind(r) === v;
function momentum() {
  const w = +$('mw').value, k = K.gains.indexOf(w), gn = +$('mg').value, v = $('mi').value, has = r => r.gain[k] != null, base = R.filter(has).filter(inI(v)), hit = base.filter(r => r.gain[k] >= gn).sort((a, b) => b.gain[k] - a.gain[k]);
  $('mf').textContent = `${hit.length} of ${base.length} stocks (${base.length ? Math.round(100 * hit.length / base.length) : 0}%) gained at least ${gn}% over ${w} sessions.`; chips($('mc'), hit, r => sg(r.gain[k]) + '%');
  const gs = group(a => { const t = a.filter(has), h = t.filter(r => r.gain[k] >= gn).length; return { t: t.length, h, p: t.length ? 100 * h / t.length : 0 }; }).sort((x, y) => y.p - x.p || y.t - x.t);
  rows($('ml'), gs, g => B(g.p, 'up'), g => `${g.h} of ${g.t}, ${Math.round(g.p)}%`, g => { $('mi').value = g.k; momentum(); $('mom').scrollIntoView(); }); lists.mom = pack(hit, [`${w}-session gain %`, r => r.gain[k]]);
}
function highs() { const m = $('hs').value, p = +$('hp').value || 5, v = $('hi').value, h = R.filter(inI(v)).filter(r => m === 'w' ? r.belowHigh <= p : r.highs & +m).sort((a, b) => a.belowHigh - b.belowHigh); $('hp').disabled = m !== 'w';
  $('hf').textContent = `${h.length} ${h.length === 1 ? 'stock' : 'stocks'}: ${m === 'w' ? `within ${p}% of the 52-week high` : $('hs').selectedOptions[0].text.toLowerCase()}.`; chips($('hc'), h, r => r.belowHigh ? '−' + r.belowHigh.toFixed(1) + '%' : 'at high'); lists.high = pack(h, ['RS rating', r => r.rs]); }
function rs() { const m = +$('rm').value || 80, v = $('ri').value, base = R.filter(r => r.rs != null), h = base.filter(inI(v)).filter(r => r.rs >= m).sort((a, b) => b.rs - a.rs || (a.symbol < b.symbol ? -1 : 1)); $('rf').textContent = `${h.length} of ${base.filter(inI(v)).length} rated stocks are at ${m} or higher.`; chips($('rc'), h, r => r.rs);
  const gs = group(a => { const t = a.filter(r => r.rs != null), k = t.filter(r => r.rs >= m).length; return { t: t.length, h: k, p: t.length ? 100 * k / t.length : 0 }; }).filter(g => g.h).sort((x, y) => y.p - x.p); rows($('rl'), gs, g => B(g.p, 'up'), g => `${g.h} of ${g.t}, ${Math.round(g.p)}%`, g => { $('ri').value = g.k; rs(); $('rsr').scrollIntoView(); }); lists.rsr = pack(h, ['Turnover ₹ crore', r => r.turnoverCr]); }

document.querySelectorAll('[data-x]').forEach(e => { const k = e.dataset.x; e.innerHTML = '<button data-a="csv">Download CSV</button>' + '<button data-a="copy">Copy for TradingView</button><button data-a="ind">Copy grouped by industry</button>';
  e.onclick = v => { const a = v.target.dataset.a, l = lists[k]; if (!a) return; if (a === 'csv') return save(`screener-${k}-${K.date}.csv`, l.csv()); if (!l.rs.length) return say('This list is empty.'); if (a === 'copy') return copy(l.rs.map(r => tv(r.symbol)).join(','));
    const m = {}; l.rs.forEach(r => (m[ind(r)] ??= []).push(tv(r.symbol))); copy(Object.keys(m).sort().map(i => `###${i.replace(/,/g, '')},${m[i].join(',')}`).join(',')); }; });


const io = '<option value="">All liquid stocks</option>' + K.industries.filter(i => R.some(r => ind(r) === i)).map(i => `<option>${esc(i)}</option>`).join(''); ['mi', 'hi', 'ri'].forEach(i => $(i).innerHTML = io);
$('mg').innerHTML = [10, 15, 20, 25, 30, 40, 50, 75, 100].map(x => `<option value="${x}">${x}%</option>`).join(''); $('mg').value = 30; $('mw').innerHTML = K.gains.slice(1).map(x => `<option value="${x}">${x} sessions</option>`).join(''); $('mw').value = 90;
const F = store.get('filters', {}); for (const [ids, f] of [[['mi', 'mg', 'mw'], momentum], [['hs', 'hp', 'hi'], highs], [['rm', 'ri'], rs]]) ids.forEach(i => { if (F[i] != null) { const o = $(i).value; $(i).value = F[i]; if ($(i).value !== F[i]) $(i).value = o; } $(i).oninput = () => { F[i] = $(i).value; store.set('filters', F); f(); }; });
clusters(); momentum(); highs(); rs();
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
})();
