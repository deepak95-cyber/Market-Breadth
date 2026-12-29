// NSE Breadth Board. Plain script: loads data/series.json and data/stocks.json and draws every section.
(async () => {
const $ = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const css = v => { const p = document.createElement('i'); p.style.color = `var(--${v})`; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
const sg = (x, d = 0) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d), cls = x => x > 0 ? 'up' : x < 0 ? 'dn' : '';
const inr = x => x.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fd = d => new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('nbb-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('nbb-' + k, JSON.stringify(v)); } catch {} } };
const LAB = ['Broad weakness', 'Soft', 'Mixed', 'Healthy, improving', 'Broad strength'], LC = ['dn', 'dn2', 'mid', 'up2', 'up'];
let S, K;
try {
  [S, K] = await Promise.all(['series', 'stocks'].map(f => fetch(`data/${f}.json`).then(r => { if (!r.ok) throw Error(r.status); return r.json(); })));
} catch (e) { $('strip').textContent = 'The market data could not be loaded. Reload the page to try again.'; return; }
const N = S.dates.length, L = N - 1;
const st = store.get('state', {}); let U;
const net = (w, i) => U['h' + w][i] - U['l' + w][i];

// ---- shared helpers ----
const seg = (id, def, fn) => { const el = $(id), bs = [...el.querySelectorAll('[data-v]')]; let v = String(st[id] ?? def); if (!bs.some(b => b.dataset.v === v)) v = String(def);
  const set = x => { v = x; bs.forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); };
  set(v); bs.forEach(b => b.onclick = () => { set(b.dataset.v); st[id] = v; store.set('state', st); fn(v); }); return () => v; };
const say = t => { const e = $('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(say.t); say.t = setTimeout(() => e.style.display = 'none', 2600); };
const copy = async t => { try { await navigator.clipboard.writeText(t); say('Copied. Paste it into a TradingView watchlist.'); } catch { say('Your browser blocked the copy.'); } };
const dl = window.claude?.use ? window.claude.use('downloads').catch(() => null) : null;
const save = async (filename, data) => {
  if (dl) { const d = await dl; if (!d) return say('Downloads are not available in this view.'); try { await d.save({ filename, data }); } catch { say('Nothing was saved.'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const csv = r => r.map(x => x.map(c => /[",\n]/.test(c ?? '') ? '"' + String(c).replace(/"/g, '""') + '"' : c ?? '').join(',')).join('\n');
const tv = s => 'NSE:' + s.replace(/[&-]/g, '_'), url = s => 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(tv(s));
document.querySelectorAll('.hd').forEach(h => { const s = h.parentElement, b = document.createElement('button'); b.className = 'hide'; const off = store.get('hide', {});
  const p = x => { s.classList.toggle('off', x); b.textContent = x ? 'Show' : 'Hide'; b.setAttribute('aria-label', b.textContent + ' ' + h.textContent.replace(/Hide|Show/, '')); };
  h.append(b); p(!!off[s.id]); b.onclick = () => { const x = !s.classList.contains('off'), o = store.get('hide', {}); o[s.id] = x; store.set('hide', o); p(x); if (!x) draw(); }; });

// ---- canvas ----
const ctxOf = c => { const r = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; if (!w) return null; c.width = w * r; c.height = h * r; const g = c.getContext('2d'); g.scale(r, r); g.font = '13px "Instrument Sans",sans-serif'; return [g, w, h]; };
const ticks = (a, b, n) => { const r = (b - a) / n || 1, m = 10 ** Math.floor(Math.log10(r)), s = [1, 2, 2.5, 5, 10].find(k => k * m >= r) * m, o = []; for (let v = Math.ceil(a / s) * s; v <= b + 1e-9; v += s) o.push(+v.toFixed(6)); return o; };
const months = (g, from, X, w, y, col) => { let last = -99; g.fillStyle = col; g.textAlign = 'center';
  for (let i = from + 1; i <= L; i++) if (S.dates[i].slice(0, 7) !== S.dates[i - 1].slice(0, 7)) { const x = X(i); if (x - last < 58 || x > w - 20 || x < 16) continue; last = x;
    const d = new Date(S.dates[i] + 'T00:00'); g.fillText(d.getMonth() ? d.toLocaleString('en', { month: 'short' }) + (N - from > 500 ? ' ' + String(d.getFullYear()).slice(2) : '') : d.getFullYear(), x, y); } };

let hov = null;
function stack() {
  const c = $('sc'), z = ctxOf(c); if (!z) return; const [g, w, h] = z, key = si(), I = S.index[key], n = +sr(), from = Math.max(0, N - n), R = 58, pw = w - R, bw = pw / (N - from), X = i => (i - from + .5) * bw;
  const C = Object.fromEntries(['ink', 'mute', 'line', 'up', 'dn', 'upbg', 'dnbg', 'p20', 'p50', 'p200', 'bg'].map(k => [k, css(k)]));
  const fr = [.17, .4, .143, .143, .143], tot = h - 26, P = []; let y = 0; fr.forEach(f => { P.push([y, y + f * tot - 1]); y += f * tot; });
  const k = hov == null ? L : hov, tag = (t, x, yy, col = C.ink, al = 'left') => { g.textAlign = al; g.fillStyle = col; g.fillText(t, x, yy); };
  const badge = (v, yy, col) => { g.fillStyle = col; g.fillRect(pw + 3, yy - 9, R - 4, 18); g.fillStyle = C.bg; g.textAlign = 'left'; g.fillText(v, pw + 7, yy + 4.5); };
  const nn = i => 100 * net('52w', i) / U.n[i];
  // pane 1: net new 52-week highs
  { const [a, b] = P[0], v = []; for (let i = from; i <= L; i++) v.push(nn(i)); const mx = Math.max(6, ...v) * 1.6, mn = Math.min(-8, ...v) * 1.12, Y = q => a + (mx - q) / (mx - mn) * (b - a);
    for (let i = Math.max(from, 2); i <= L; i++) { const s = [0, 1, 2].map(j => Math.sign(net('52w', i - j))); if (s[0] && s[0] === s[1] && s[0] === s[2]) { g.fillStyle = s[0] > 0 ? C.upbg : C.dnbg; g.fillRect(X(i) - bw / 2, a, bw + .5, b - a); } }
    for (let i = from; i <= L; i++) { const q = nn(i); g.fillStyle = q > 0 ? C.up : C.dn; g.fillRect(X(i) - Math.max(1, bw * .55) / 2, Math.min(Y(0), Y(q)), Math.max(1, bw * .55), Math.max(.6, Math.abs(Y(q) - Y(0)))); }
    ticks(mn, mx, 3).forEach(t => Math.abs(Y(t) - Y(nn(k))) > 14 && Y(t) > a + 8 && Y(t) < b - 6 && tag(t, pw + 7, Y(t) + 4, C.mute)); badge(nn(k).toFixed(1), Math.min(b - 10, Math.max(a + 10, Y(nn(k)))), nn(k) < 0 ? C.dn : C.up); tag('Net new 52-week highs, % of stocks', 8, a + 17); }
  // pane 2: index
  { const [a, b] = P[1]; let mn = 1e9, mx = 0; const hi = I.h.map((x, i) => x ?? I.c[i]), lo = I.l.map((x, i) => x ?? I.c[i]); for (let i = from; i <= L; i++) { if (lo[i]) mn = Math.min(mn, lo[i]); mx = Math.max(mx, hi[i] || 0); } const pad = (mx - mn) * .05; mn -= pad; mx += pad * 3.2; const Y = q => a + (mx - q) / (mx - mn) * (b - a);
    g.save(); g.beginPath(); g.rect(0, a, pw, b - a); g.clip();
    for (const t of ticks(mn, mx, 5)) { g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(0, Y(t)); g.lineTo(pw, Y(t)); g.stroke(); }
    for (const [e, col] of [['e200', C.p200], ['e50', C.p50], ['e20', C.p20], ['e10', C.mute]]) { g.strokeStyle = col; g.lineWidth = 1.4; g.beginPath(); for (let i = from; i <= L; i++) g.lineTo(X(i), Y(I[e][i])); g.stroke(); }
    for (let i = from; i <= L; i++) { if (I.c[i] == null) continue; const u = I.c[i] >= I.o[i]; g.fillStyle = u ? C.up : C.dn; g.fillRect(X(i) - .5, Y(hi[i]), 1, Math.max(1, Y(lo[i]) - Y(hi[i]))); if (bw > 2.4) g.fillRect(X(i) - bw * .34, Y(Math.max(I.c[i], I.o[i])), bw * .68, Math.max(1, Math.abs(Y(I.c[i]) - Y(I.o[i])))); }
    g.restore();
    const used = [Y(I.c[k])]; ticks(mn, mx, 5).forEach(t => used.every(u => Math.abs(u - Y(t)) > 16) && Y(t) > a + 8 && Y(t) < b - 8 && tag(t.toLocaleString('en-IN'), pw + 5, Y(t) + 4, C.mute)); badge(Math.round(I.c[k]).toLocaleString('en-IN'), Math.min(b - 10, Math.max(a + 10, Y(I.c[k]))), C.ink);
    const pc = k ? 100 * (I.c[k] / I.c[k - 1] - 1) : 0; g.font = '600 14px "Instrument Sans",sans-serif'; const nm = { small: 'Nifty Smallcap 100', nifty: 'Nifty 50', n500: 'Nifty 500' }[key]; tag(nm, 8, a + 19); let x = 16 + g.measureText(nm).width; g.font = '13px "Instrument Sans",sans-serif';
    const s1 = `${fd(S.dates[k])}  ${inr(I.c[k])}`; tag(s1, x, a + 19, C.mute); x += g.measureText(s1).width + 8; tag(sg(pc, 2) + '%', x, a + 19, pc < 0 ? C.dn : C.up);
    let lx = 8; for (const [t, e, col] of [['EMA 10', 'e10', C.mute], ['EMA 20', 'e20', C.p20], ['EMA 50', 'e50', C.p50], ['SMA 200', 'e200', C.p200]]) { const s = w < 600 ? t : `${t}  ${Math.round(I[e][k]).toLocaleString('en-IN')}`; g.fillStyle = col; g.fillRect(lx, a + 32, 10, 3); tag(s, lx + 14, a + 38, C.mute); lx += g.measureText(s).width + 28; } }
  // panes 3 to 5: share above averages
  ['20', '50', '200'].forEach((m, q) => { const [a, b] = P[q + 2], A = U['a' + m], v = A[k], col = C['p' + m], Y = t => b - t / 112 * (b - a); g.fillStyle = col; g.beginPath(); g.moveTo(X(from), b); for (let i = from; i <= L; i++) g.lineTo(X(i), Y(A[i])); g.lineTo(X(L), b); g.fill();
    g.strokeStyle = C.mute; g.lineWidth = 1; g.beginPath(); g.moveTo(0, Y(50)); g.lineTo(pw, Y(50)); g.stroke();
    if (Math.abs(Y(50) - Y(v)) > 16) tag('50', pw + 7, Y(50) + 4, C.mute); badge(v.toFixed(1), Math.min(b - 10, Y(v)), C.ink); tag(`% above ${m}-day average`, 8, a + 17); });
  P.slice(1).forEach(([a]) => { g.fillStyle = C.mute; g.fillRect(0, a - 1, w, 1); });
  months(g, from, X, pw, h - 7, C.mute);
  if (hov != null && hov >= from) { g.strokeStyle = C.ink; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(hov), 0); g.lineTo(X(hov), tot); g.stroke(); g.setLineDash([]); }
  stack.at = x => Math.max(from, Math.min(L, from + Math.floor(x / bw)));
}
const LM = { net: ['Stocks at new highs minus stocks at new lows. Above zero, more stocks are breaking up than down.', [['1 month', i => net('1m', i), 'up'], ['3 months', i => net('3m', i), 'mid'], ['6 months', i => net('6m', i), 'p200']], 0],
  ma: ['Share of stocks trading above their own moving average, in percent.', [['20-day', i => U.a20[i], 'p20'], ['50-day', i => U.a50[i], 'p50'], ['200-day', i => U.a200[i], 'p200']], 50],
  thr: ['Stocks up 25% or more in 20 sessions minus those down 25% or more.', [['Monthly thrust', i => U.tu[i] - U.td[i], 'up']], 0],
  ad: ['Running total of advancing minus declining stocks, as a share of stocks counted, starting at zero on the left.', [['Advance/decline line', null, 'up']], 0] };
let lh = null; const off = new Set();
function lineChart() {
  const c = $('lc'), z = ctxOf(c), m = lm(), [d, ser, base] = LM[m]; $('ld').textContent = d; if (!z) return; const [g, w, h] = z, from = Math.max(0, N - +lr()), pw = w - 52, X = i => (i - from) / (L - from) * (pw - 4) + 2;
  let ss = ser.map(([n, f, col]) => { let t = 0; return { n, col: css(col), v: Array.from({ length: N - from }, (_, j) => f ? f(from + j) : (t += j ? 100 * (U.adv[from + j] - U.dec[from + j]) / U.n[from + j] : 0)) }; });
  const vis = ss.filter(s => !off.has(s.n)), all = vis.flatMap(s => s.v); let mn = Math.min(base, ...all), mx = Math.max(base, ...all); if (m === 'ma') { mn = 0; mx = 100; } const p = (mx - mn) * .05; mn -= p; mx += p; const Y = v => 8 + (mx - v) / (mx - mn) * (h - 36), mu = css('mute'), li = css('line');
  for (const t of ticks(mn, mx, 5)) { g.fillStyle = t === base ? mu : li; g.fillRect(0, Y(t), pw, 1); g.fillStyle = mu; g.textAlign = 'left'; g.fillText(t.toLocaleString('en-IN'), pw + 6, Y(t) + 4); }
  for (const s of vis) { g.strokeStyle = s.col; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); s.v.forEach((v, j) => g.lineTo(X(from + j), Y(v))); g.stroke(); }
  months(g, from, X, pw, h - 6, mu); const k = lh == null ? L : Math.max(from, lh);
  if (lh != null) { g.fillStyle = css('ink'); g.fillRect(X(k), 0, 1, h - 26); for (const s of vis) { g.fillStyle = s.col; g.beginPath(); g.arc(X(k), Y(s.v[k - from]), 4, 0, 7); g.fill(); } }
  $('lk').innerHTML = `<span>${fd(S.dates[k])}</span>` + ss.map(s => `<button data-n="${s.n}" aria-pressed="false" style="border:0;padding:0 6px;opacity:${off.has(s.n) ? .4 : 1}"><i style="background:${s.col}"></i>${s.n} <b>${m === 'ma' ? s.v[k - from].toFixed(1) + '%' : sg(s.v[k - from], 0) || '0'}</b></button>`).join('');
  lineChart.at = x => Math.max(from, Math.min(L, Math.round(from + (x - 2) / (pw - 4) * (L - from))));
}
$('lk').onclick = e => { const n = e.target.closest('[data-n]')?.dataset.n; if (!n) return; off.has(n) ? off.delete(n) : off.add(n); if (off.size && LM[lm()][1].every(s => off.has(s[0]))) off.delete(n); lineChart(); };
const track = (id, f, set) => { const c = $(id); let q; const go = e => { const x = e.clientX - c.getBoundingClientRect().left; cancelAnimationFrame(q); q = requestAnimationFrame(() => { set(f.at ? f.at(x) : null); f(); }); }; c.onpointermove = go; c.onpointerdown = go; c.onpointerleave = () => { cancelAnimationFrame(q); set(null); f(); }; };

// ---- size groups ----
const CG = [['Large', 'nifty', 'Nifty 50'], ['Mid', 'mid150', 'Midcap 150'], ['Small', 'small250', 'Smallcap 250'], ['IPO', 'ipo', 'Nifty IPO']]; let ch = null; const capOff = new Set();
function capsChart() {
  const c = $('cc'), z = ctxOf(c); if (!z || !S.index.ipo) return; const [g, w, h] = z, ipo0 = S.index.ipo.c.findIndex(x => x != null), from = +cr() === 600 ? Math.max(0, ipo0) : Math.max(0, N - 1 - +cr()), pw = w - 74, X = i => 46 + (i - from) / (L - from) * (pw - 46);
  const ln = CG.map(([n, k], q) => { const v = S.index[k].c, s = v.findIndex((x, i) => i >= from && x != null); return { n, q, col: css('c' + q), s, v: i => v[i] == null || i < s ? null : 100 * (v[i] / v[s] - 1) }; });
  const vis = ln.filter(l => !capOff.has(l.n)), all = vis.flatMap(l => Array.from({ length: N - from }, (_, j) => l.v(from + j)).filter(x => x != null)); let mn = Math.min(0, ...all), mx = Math.max(0, ...all); const pd = (mx - mn) * .05 || 1; mn -= pd; mx += pd; const Y = v => 8 + (mx - v) / (mx - mn) * (h - 36), mu = css('mute'), li = css('line');
  for (const t of ticks(mn, mx, 5)) { g.fillStyle = t ? li : mu; g.fillRect(46, Y(t), pw - 46, 1); g.fillStyle = mu; g.textAlign = 'right'; g.fillText((t > 0 ? '+' : t < 0 ? '−' : '') + Math.abs(t) + '%', 40, Y(t) + 4); }
  for (const l of vis) { g.strokeStyle = l.col; g.lineWidth = 2; g.lineJoin = 'round'; g.setLineDash(l.n === 'IPO' ? [6, 3] : []); g.beginPath(); for (let i = from; i <= L; i++) { const v = l.v(i); if (v != null) g.lineTo(X(i), Y(v)); } g.stroke(); } g.setLineDash([]);
  let last = -99; for (const l of [...vis].sort((a, b) => b.v(L) - a.v(L))) { const y = Math.max(last + 16, Y(l.v(L)) + 4); last = y; g.fillStyle = l.col; g.fillRect(pw + 5, y - 6, 8, 4); g.fillStyle = css('ink'); g.textAlign = 'left'; g.font = '600 13px "Instrument Sans",sans-serif'; g.fillText(l.n, pw + 17, y); } g.font = '13px "Instrument Sans",sans-serif';
  months(g, from, X, pw, h - 6, mu); const k = ch == null ? L : Math.max(from, ch);
  if (ch != null) { g.fillStyle = css('ink'); g.fillRect(X(k), 0, 1, h - 26); for (const l of vis) if (l.v(k) != null) { g.fillStyle = l.col; g.beginPath(); g.arc(X(k), Y(l.v(k)), 4, 0, 7); g.fill(); } }
  $('cd').innerHTML = `${fd(S.dates[from])} to <b style="color:var(--ink)">${fd(S.dates[k])}</b>: ` + ln.map(l => `${l.n} <b class="${cls(l.v(k))}">${l.v(k) == null ? '–' : sg(l.v(k), 1) + '%'}</b>`).join(', ');
  const best = [...ln].filter(l => l.v(L) != null).sort((a, b) => b.v(L) - a.v(L)); $('ch').textContent = { Large: 'Large caps lead', Mid: 'Mid caps lead', Small: 'Small caps lead', IPO: 'Recent IPOs lead' }[best[0].n] + ', ' + { Large: 'large caps trail', Mid: 'mid caps trail', Small: 'small caps trail', IPO: 'recent IPOs trail' }[best.at(-1).n];
  capsChart.at = x => Math.max(from, Math.min(L, Math.round(from + (x - 46) / (pw - 46) * (L - from))));
}
function capsTables() {
  if (!S.index.ipo) return $('caps').hidden = true; const nm = (n, q, t) => `<td class="name"><button data-c="${n}" aria-pressed="${!capOff.has(n)}"><i style="background:var(--c${q})"></i>${n} <small>${t}</small></button></td>`;
  $('ct').innerHTML = '<thead><tr><th class="name">Index</th><th>1D</th><th>1W</th><th>1M</th><th>3M</th><th>1Y</th></tr></thead><tbody>' + CG.map(([n, k, t], q) => { const c = S.index[k].c; return `<tr>${nm(n, q, t)}${[1, 5, 21, 63, 250].map(d => { const v = c[L] != null && c[L - d] != null ? 100 * (c[L] / c[L - d] - 1) : null; return `<td class="${cls(v)}">${v == null ? '–' : sg(v, 1) + '%'}</td>`; }).join('')}</tr>`; }).join('') + '</tbody>';
  const G = S.caps || []; $('cg').innerHTML = G.length ? '<thead><tr><th class="name">Inside each group</th><th>Median RS</th><th>&gt; 50d</th><th>&gt; 200d</th><th>Near high</th></tr></thead><tbody>' + G.map((x, q) => `<tr><td class="name"><i style="background:var(--c${q})"></i>${x.name} <small>${x.n} stocks</small></td><td>${x.rs ?? '–'}</td>${['a50', 'a200', 'near'].map(k => `<td>${x[k] == null ? '–' : x[k] + '%'}</td>`).join('')}</tr>`).join('') + '</tbody>' : '';
}
$('ct').onclick = e => { const n = e.target.closest('[data-c]')?.dataset.c; if (!n) return; capOff.has(n) ? capOff.delete(n) : capOff.add(n); if (capOff.size === 4) capOff.delete(n); capsTables(); capsChart(); };

// ---- sections ----
function read() {
  const v = U.read[L], nf = S.index.nifty, h1 = Math.max(...nf.h.slice(-252).filter(Boolean)), e = nf.c.slice(-50).reduce((a, b) => a + b, 0) / 50, a = 100 * (nf.c[L] / e - 1), b = 100 * (1 - nf.c[L] / h1);
  $('lab').textContent = LAB[v]; $('lab').className = v < 2 ? 'dn' : v > 2 ? 'up' : '';
  $('say').textContent = `${Math.round(U.a50[L])}% of stocks sit above their 50-day average, against ${Math.round(U.a50[L - 5])}% a week earlier. ${U.h1m[L]} made a one-month high and ${U.l1m[L]} a one-month low; at six months it was ${U.h6m[L]} against ${U.l6m[L]}. The Nifty 50 is ${Math.abs(a).toFixed(1)}% ${a < 0 ? 'below' : 'above'} its own 50-day average and ${b.toFixed(1)}% under its one-year high.`;
  const n = +rr(), f = N - n; $('rs').innerHTML = U.read.slice(f).map((x, i) => `<i data-i="${f + i}" style="background:var(--${LC[x]})"></i>`).join('');
  const ct = [0, 0, 0, 0, 0]; U.read.slice(f).forEach(x => ct[x]++); $('rk').innerHTML = [4, 3, 2, 1, 0].map(x => `<span><i style="background:var(--${LC[x]})"></i>${LAB[x]} <b>${ct[x]}</b></span>`).join('');
  $('rd').textContent = `${fd(S.dates[f])} to ${fd(S.dates[L])}. Point at a bar to see that day.`;
}
$('rs').onpointermove = $('rs').onpointerdown = e => { const i = +e.target.dataset?.i; if (i) $('rd').innerHTML = `<b>${fd(S.dates[i])}: ${LAB[U.read[i]]}</b>. Net 1-month highs ${sg(net('1m', i))}, net 6-month ${sg(net('6m', i))}, ${U.a50[i].toFixed(0)}% above the 50-day average.`; };
function top() {
  $('strip').innerHTML = `<span>Close of <b>${fd(S.dates[L])}</b></span><span><b>${U.n[L].toLocaleString('en-IN')}</b> stocks counted</span>` + [['Nifty 50', 'nifty'], ['Midcap 100', 'mid'], ['Smallcap 100', 'small'], ['India VIX', 'vix']].map(([n, k]) => { const c = S.index[k].c, p = 100 * (c[L] / c[L - 1] - 1); return `<span>${n} <b>${inr(c[L])}</b> <b class="${k === 'vix' ? '' : cls(p)}">${sg(p, 2)}%</b></span>`; }).join('');
  $('nt').innerHTML = [['Year', '52w'], ['Quarter', '3m'], ['Month', '1m']].map(([n, w]) => { const v = 100 * net(w, L) / U.n[L]; return `<span>${n} net highs <b class="${cls(v)}">${sg(v, 1)}%</b></span>`; }).join('');
  const W = [['1M', '1m'], ['3M', '3m'], ['6M', '6m'], ['52W', '52w']], mx = Math.max(...W.flatMap(([, w]) => [U['h' + w][L], U['l' + w][L]]), 1);
  $('bars').innerHTML = '<small></small><small style="text-align:right">New lows</small><small style="text-align:center">Net</small><small>New highs</small><small>Day before</small>' + W.map(([n, w]) => { const a = U['l' + w][L], b = U['h' + w][L]; return `<b>${n}</b><div class="l">${a}<i style="width:${80 * a / mx}%;background:var(--dn)"></i></div><div class="n ${cls(b - a)}">${sg(b - a) || 0}</div><div class="h"><i style="width:${80 * b / mx}%;background:var(--up)"></i>${b}</div><small>${sg(net(w, L - 1)) || 0}</small>`; }).join('');
}
const HM = [['Net 1-month highs', i => net('1m', i) / U.n[i], .25, i => sg(net('1m', i))], ['Net 6-month highs', i => net('6m', i) / U.n[i], .1, i => sg(net('6m', i))], ['Net 52-week highs', i => net('52w', i) / U.n[i], .07, i => sg(net('52w', i))], ['Monthly thrust', i => (U.tu[i] - U.td[i]) / U.n[i], .1, i => sg(U.tu[i] - U.td[i])], ['Above 50-day average', i => (U.a50[i] - 50) / 100, .3, i => U.a50[i].toFixed(0) + '%']];
function heat() { const f = N - hr(); $('hm').innerHTML = HM.map(([n, v, mx], r) => `<span>${n}</span><div class="c">${Array.from({ length: N - f }, (_, j) => { const x = v(f + j), o = Math.min(1, Math.abs(x) / mx); return `<i data-i="${f + j}" data-r="${r}" style="background:color-mix(in srgb,var(--${x < 0 ? 'dn' : 'up'}) ${Math.round(10 + 90 * o)}%,var(--soft))"></i>`; }).join('')}</div>`).join(''); }
$('hm').onpointermove = $('hm').onpointerdown = e => { const { i, r } = e.target.dataset || {}; if (i) $('hd').innerHTML = `<b>${fd(S.dates[i])}</b>: ${HM[r][0].toLowerCase()} ${HM[r][3](+i) || 0}`; };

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
const LG = [['1M net', i => net('1m', i)], ['3M net', i => net('3m', i)], ['6M net', i => net('6m', i)], ['52W net', i => net('52w', i)], ['Thrust', i => U.tu[i] - U.td[i]], ['> 20d', i => U.a20[i]], ['> 50d', i => U.a50[i]], ['> 200d', i => U.a200[i]]];
function log() { const n = +gr(), ix = Array.from({ length: n }, (_, j) => L - j); $('lt').innerHTML = `<thead><tr><th class="name">Session</th>${LG.map(l => `<th>${esc(l[0])}</th>`).join('')}<th>Read</th></tr></thead><tbody>` + ix.map(i => `<tr><td class="name">${fd(S.dates[i])}</td>${LG.map(([, f], q) => { const v = f(i); return q > 4 ? `<td>${v.toFixed(0)}%</td>` : `<td class="${cls(v)}">${sg(v) || 0}</td>`; }).join('')}<td>${LAB[U.read[i]]}</td></tr>`).join('') + '</tbody>';
  lists.log = { rs: [], csv: () => csv([['Session', ...LG.map(l => l[0]), 'Read'], ...ix.map(i => [S.dates[i], ...LG.map(l => l[1](i)), LAB[U.read[i]]])]) }; }
document.querySelectorAll('[data-x]').forEach(e => { const k = e.dataset.x; e.innerHTML = '<button data-a="csv">Download CSV</button>' + (k === 'log' ? '' : '<button data-a="copy">Copy for TradingView</button><button data-a="ind">Copy grouped by industry</button>');
  e.onclick = v => { const a = v.target.dataset.a, l = lists[k]; if (!a) return; if (a === 'csv') return save(`breadth-${k}-${S.dates[L]}.csv`, l.csv()); if (!l.rs.length) return say('This list is empty.'); if (a === 'copy') return copy(l.rs.map(r => tv(r.symbol)).join(','));
    const m = {}; l.rs.forEach(r => (m[ind(r)] ??= []).push(tv(r.symbol))); copy(Object.keys(m).sort().map(i => `###${i.replace(/,/g, '')},${m[i].join(',')}`).join(',')); }; });

// ---- position sizer ----
const PF = ['pe', 'ps', 'pp', 'pa', 'pr', 'pk', 'pt'], num = i => parseFloat($(i).value.replace(/[,₹\s]/g, ''));
function sizer(src) { const d = +pd(), e = num('pe'); if (src === 'pp') { const s = num('pp'); if (e && s) $('ps').value = +(100 * d * (e - s) / e).toFixed(2); } else if (e) { const s = num('ps'); $('pp').value = isNaN(s) ? '' : +(e * (1 - d * s / 100)).toFixed(2); }
  store.set('size', Object.fromEntries(PF.map(i => [i, $(i).value]))); const s = num('ps'), a = num('pa'), r = num('pr'), k = num('pk'), o = $('po');
  if (!(e > 0 && s > 0 && a > 0 && r > 0 && k > 0)) { o.textContent = s <= 0 ? `The stop must be ${d > 0 ? 'below' : 'above'} the entry price.` : 'Fill in entry, stop, account, risk and capital to see the position.'; return; }
  const per = e * s / 100, q1 = Math.floor(a * r / 100 / per + 1e-9), q2 = Math.floor(a * k / 100 / e + 1e-9), q = Math.min(q1, q2), T = $('pt').value.split(',').map(parseFloat).filter(x => x > 0).slice(0, 4);
  o.innerHTML = [[inr(q), `shares, limited by ${q1 <= q2 ? 'risk' : 'capital'}`], ['₹' + inr(Math.round(q * e)), `position, ${(100 * q * e / a).toFixed(1)}% of account`], ['₹' + inr(Math.round(q * per)), `at risk, ${(100 * q * per / a).toFixed(2)}% of account`], ...T.map(t => ['₹' + inr(+(e + d * t * per).toFixed(2)), `target at ${t}R, +₹${inr(Math.round(q * per * t))}`])].map(([b, t]) => `<div><b>${b}</b>${t}</div>`).join(''); }

// ---- start ----
const redo = () => { U = S.u[uni()]; };
const uni = seg('uni', 'liquid', () => { redo(); page(); }), rr = seg('rr', 125, read), si = seg('si', 'small', stack), sr = seg('sr', innerWidth < 700 ? 125 : 400, stack), hr = seg('hr', innerWidth < 700 ? 60 : 125, heat), lm = seg('lm', 'net', () => { off.clear(); lineChart(); }), cr = seg('cr', 250, capsChart), lr = seg('lr', 250, lineChart), gr = seg('gr', 10, log), pd = seg('pd', 1, () => sizer());
const draw = () => { stack(); capsChart(); lineChart(); }, page = () => { top(); read(); heat(); log(); draw(); };
const io = '<option value="">All liquid stocks</option>' + K.industries.filter(i => R.some(r => ind(r) === i)).map(i => `<option>${esc(i)}</option>`).join(''); ['mi', 'hi', 'ri'].forEach(i => $(i).innerHTML = io);
$('mg').innerHTML = [10, 15, 20, 25, 30, 40, 50, 75, 100].map(x => `<option value="${x}">${x}%</option>`).join(''); $('mg').value = 30; $('mw').innerHTML = K.gains.slice(1).map(x => `<option value="${x}">${x} sessions</option>`).join(''); $('mw').value = 90;
const F = store.get('filters', {}); for (const [ids, f] of [[['mi', 'mg', 'mw'], momentum], [['hs', 'hp', 'hi'], highs], [['rm', 'ri'], rs]]) ids.forEach(i => { if (F[i] != null) { const o = $(i).value; $(i).value = F[i]; if ($(i).value !== F[i]) $(i).value = o; } $(i).oninput = () => { F[i] = $(i).value; store.set('filters', F); f(); }; });
Object.entries(store.get('size', {})).forEach(([i, v]) => PF.includes(i) && ($(i).value = v)); PF.forEach(i => $(i).oninput = () => sizer(i)); $('pq').onclick = e => { if (e.target.dataset.q) { $('ps').value = e.target.dataset.q; sizer(); } };
redo(); page(); clusters(); momentum(); highs(); rs(); sizer(); capsTables(); track('sc', stack, v => hov = v); track('cc', capsChart, v => ch = v); track('lc', lineChart, v => lh = v);
new ResizeObserver(draw).observe($('sc')); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', draw); new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); document.fonts?.ready.then(draw);
})();
