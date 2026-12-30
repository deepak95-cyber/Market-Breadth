// Sectors and Sub-sectors pages. Loads data/sectors.json, written by sectors.py.
(async () => {
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
let D; try { const r = await fetch('data/sectors.json', { cache: 'no-cache' }); if (!r.ok) throw 0; D = await r.json(); } catch { $('when').textContent = 'The sector data could not be loaded. Reload the page to try again.'; return; }
const pc = (x, d = 1) => x == null ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d) + '%', cl = x => x > 0 ? 'up' : x < 0 ? 'dn' : '', P = x => `<b class="${cl(x)}">${pc(x)}</b>`;
const tv = s => 'NSE:' + s.replace(/[&-]/g, '_'), url = s => 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(tv(s)), A = s => `<a href="${url(s)}" target="_blank" rel="noopener">${esc(s)}</a>`;
const cr = x => x == null ? '–' : x >= 10 ? Math.round(x).toLocaleString('en-IN') : x.toFixed(1), bar = v => `<span class="bar"><i style="width:${v}%"></i></span>`;
const say = t => { const e = $('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(say.t); say.t = setTimeout(() => e.style.display = 'none', 2600); };
const copy = async l => { try { await navigator.clipboard.writeText(l.map(tv).join(',')); say('Copied. Paste it into a TradingView watchlist.'); } catch { say('Your browser blocked the copy.'); } };
const seg = (id, fn) => $(id).onclick = e => { const v = e.target.dataset.v; if (!v) return; $(id).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); fn(v); };
$('when').textContent = `Close of ${new Date(D.date + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}. ${D.stocks.toLocaleString('en-IN')} liquid stocks in ${D.sectors.length} sectors.`;
const table = (l, basic) => `<table><thead><tr><th class="name">Stock</th><th>RS</th><th>1D</th><th>1W</th><th>1M</th><th>From high</th><th>₹ crore</th></tr></thead><tbody>${l.map(s => `<tr><td class="name" title="${esc(s.n)}">${A(s.s)}</td><td>${s.rs ?? '–'}</td><td class="${cl(s.d1)}">${pc(s.d1)}</td><td class="${cl(s.w1)}">${pc(s.w1)}</td><td class="${cl(s.m1)}">${pc(s.m1)}</td><td>${s.below > 0 ? '−' + s.below.toFixed(1) + '%' : 'at high'}</td><td>${cr(s.cr)}</td></tr>`).join('')}</tbody></table>`;


// Industries ranked by score, and the strongest parts inside the top 7
const I = D.industries || [], slug = s => s.toLowerCase().replace(/[^a-z]+/g, '-'), bits = s => `<b>${esc(s.s)}</b>${s.rs == null ? '' : `<i class="rs${s.rs < 50 ? ' lo' : ''}">RS ${s.rs}</i>`}${s.ckt == null ? '' : s.ckt ? `<i class="ck">Ckt ${s.ckt}%</i>` : '<i class="ck free">No ckt</i>'}`, em = s => s.tag ? `<em class="${s.tag}">${s.tag}</em>` : '';
const pill = (s, t) => `<a class="pl" href="${url(s.s)}" target="_blank" rel="noopener" title="${esc(s.n)}">${bits(s)}${t ? em(s) : ''}</a>`, meter = (v, c = '') => `<div class="scr"><span class="track" role="progressbar" aria-label="Score" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}"><i class="${c}" style="width:${v}%"></i></span><b>${v}</b></div>`;
if (I.length && $('inds')) {
  $('industries').hidden = false;
  const chg = (o, i) => o.was == null ? 'new' : o.was === i + 1 ? '=' : o.was > i + 1 ? `<span class="up">▲${o.was - i - 1}</span>` : `<span class="dn">▼${i + 1 - o.was}</span>`, wk = w => w >= 3 ? '3+ weeks in the Top 7' : w === 2 ? '2nd week in the Top 7' : 'New in the Top 7 this week';
  $('inds').innerHTML = I.map((o, i) => `<article class="ind"><div class="no" title="Change in rank since the previous session"><b>${i + 1}</b>${chg(o, i)}</div><div class="body"><div class="top1"><h3><a href="subsectors.html#${slug(o.name)}">${esc(o.name)}</a></h3><div class="tags"><span>Sector: ${esc(o.parent)}</span><span class="wk">${wk(o.weeks)}</span></div></div>
    <div class="rest"><div class="nums"><span><b>${o.lead}/${o.n}</b> momentum leaders</span><span><b>${o.near}/${o.n}</b> near 52W high</span><span><b>${o.setup}</b> in a setup (tight or pullback)</span><span>1D ${P(o.d1)}</span><span>1W ${P(o.w1)}</span><span>1M ${P(o.m1)}</span></div><p class="sup">Support: <b>${o.support}</b></p>
    <div class="pills">Leaders ${o.stocks.map(s => pill(s, 1)).join('') || 'none near a 52-week high'}</div>${o.stocks.length ? `<details><summary>Strongest leaders (${o.stocks.length})</summary><div class="scroll"><table class="lt"><thead><tr><th class="name">Stock</th><th>1D</th><th>1W</th><th>From high</th><th>₹ Cr</th></tr></thead><tbody>${o.stocks.map(s => `<tr><td class="name"><a href="${url(s.s)}" target="_blank" rel="noopener" title="${esc(s.n)}"><b>${esc(s.s)}</b></a>${bits(s).replace(/^<b>.*?<\/b>/, '')}${em(s)}</td><td class="${cl(s.d1)}">${pc(s.d1)}</td><td class="${cl(s.w1)}">${pc(s.w1)}</td><td>${pc(s.high)}</td><td>${cr(s.cr)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}</div></div>${meter(o.score)}</article>`).join('');
  $('ct').onclick = () => copy(I.flatMap(o => o.stocks.map(s => s.s)));
  $('cn').onclick = async () => { try { await navigator.clipboard.writeText(I.map(o => o.name).join('\n')); say('Copied the 7 industry names.'); } catch { say('Your browser blocked the copy.'); } };
}
if (I.length && $('parts')) {
  $('top7').hidden = false;
  $('parts').innerHTML = I.map((o, i) => `<article class="part" id="${slug(o.name)}"><header><b>#${i + 1}</b><div><h3>${esc(o.name)}</h3><p>Strongest parts of this sector</p></div></header>${o.parts.map((p, j) => `<div class="pt"><div class="hd"><span><small>${j + 1}</small>${esc(p.name)}</span><span>1M ${P(p.m1)}</span></div>${meter(p.score, p.score < 70 ? 'mid' : '')}<div class="pills">${p.stocks.map(s => pill(s)).join('')}</div></div>`).join('') || '<p>No part has three liquid stocks.</p>'}</article>`).join('');
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

if ($('rank')) {
  const move = s => s.was == null ? '' : s.was > s.r ? `<small class="up">▲ ${s.was - s.r} in a week</small>` : s.was < s.r ? `<small class="dn">▼ ${s.r - s.was} in a week</small>` : '';
  D.sectors.forEach((s, i) => s.r = i + 1);
  const rank = v => $('rank').innerHTML = D.sectors.slice(0, v === 'all' ? 99 : D.top).map(s => `<article class="sec"><b>${s.r}</b><div><h3>${esc(s.name)}${move(s)}</h3>
    <div class="facts"><span><b>${s.leaders.length}</b> of ${s.n} leaders</span><span><b>${s.near}</b> near 52-week high</span><span><b>${s.a50}%</b> above 50-day</span><span>1D ${P(s.d1)}</span><span>1W ${P(s.w1)}</span><span>1M ${P(s.m1)}</span><span>3M ${P(s.m3)}</span><span>Support: <b>${s.up >= 60 ? 'broad' : s.up >= 35 ? 'some' : 'thin'}</b></span>${s.weeks ? `<span>${s.weeks >= 4 ? '4+ weeks in the top 7' : s.weeks === 1 ? 'New in the top 7 this week' : s.weeks + ' weeks in the top 7'}</span>` : ''}</div></div>
    <div class="sc"><b>${s.score}</b>${bar(s.score)}</div><span class="g"></span><div class="chips" style="grid-column:2/-1">${s.leaders.slice(0, 12).map(([n, t]) => `<a href="${url(n)}" target="_blank" rel="noopener">${esc(n)}${t ? `<small>${t}</small>` : ''}</a>`).join('') || '<small style="margin:0">No stock passes the leader test.</small>'}${s.leaders.length > 12 ? `<small style="align-self:center">and ${s.leaders.length - 12} more</small>` : ''}</div></article>`).join('');
  rank('top'); seg('all', rank);
  const top = D.sectors.slice(0, D.top); $('best').innerHTML = top.map(s => `<div><h3>${s.r}. ${esc(s.name)}</h3><div class="scroll">${table(s.best)}</div></div>`).join(''); $('copy').onclick = () => copy(top.flatMap(s => s.best.map(x => x.s)));
  const S = ['Strongest', 'Sector', 'Score', '1D', '1W', '1M', '3M', '1Y', 'Under high'];
  $('idx').innerHTML = `<thead><tr><th class="name">Index</th>${S.slice(2).map(x => `<th>${x}</th>`).join('')}<th>Rank change</th></tr></thead><tbody>${D.indices.map((x, i) => `<tr><td class="name">${i + 1}. ${esc(x.name)}</td><td><b>${x.score}</b></td>${x.v.slice(0, 5).map(v => `<td class="${cl(v)}">${pc(v)}</td>`).join('')}<td>${x.v[5].toFixed(1)}%</td><td>${x.was > i + 1 ? `<span class="up">▲ ${x.was - i - 1}</span>` : x.was < i + 1 ? `<span class="dn">▼ ${i + 1 - x.was}</span>` : '–'}</td></tr>`).join('')}</tbody>`;
  // rotation chart
  let mode = 'weekly', hot = null; const names = [...new Set([...D.indices.map(x => x.name), ...Object.keys(D.rrg.daily)])], on = new Set(D.indices.slice(0, 7).map(x => x.name));
  const quad = ([x, y]) => x >= 100 ? y >= 100 ? 'Leading' : 'Weakening' : y >= 100 ? 'Improving' : 'Lagging', QC = { Leading: 'up', Weakening: 'mid', Lagging: 'dn', Improving: 'p200' };
  const rrg = () => { const box = $('rrg'), R = D.rrg[mode], ks = [...on].filter(k => R[k]), w = box.clientWidth, h = w < 700 ? 420 : 520, all = ks.flatMap(k => R[k]), dx = Math.max(2, ...all.map(p => Math.abs(p[0] - 100))) * 1.18, dy = Math.max(1, ...all.map(p => Math.abs(p[1] - 100))) * 1.2;
    const X = v => w / 2 + (v - 100) / dx * (w / 2 - 8), Y = v => h / 2 - (v - 100) / dy * (h / 2 - 26), used = [], dots = ks.map(k => [X(R[k].at(-1)[0]), Y(R[k].at(-1)[1])]);
    const z = (x, y, c, t, tx, ty, a) => `<rect x="${x}" y="${y}" width="${w / 2}" height="${h / 2}" fill="var(--${c})" opacity=".09"/><text x="${tx}" y="${ty}" text-anchor="${a}" style="fill:var(--mute)">${t}</text>`;
    const g = ks.sort((a, b) => R[b].at(-1)[1] - R[a].at(-1)[1]).map(k => { const p = R[k], e = p.at(-1), c = `var(--${QC[quad(e)]})`, x = X(e[0]), yy = Y(e[1]), tw = k.length * 7.4, box = ([lx, ly, a]) => [a === 'end' ? lx - tw : a === 'middle' ? lx - tw / 2 : lx, ly - 12, tw, 15];
      const hit = b => b[0] < 2 || b[0] + b[2] > w - 2 || b[1] < 2 || b[1] + b[3] > h || used.some(u => b[0] < u[0] + u[2] && u[0] < b[0] + b[2] && b[1] < u[1] + u[3] && u[1] < b[1] + b[3]) || dots.some(q => (q[0] !== x || q[1] !== yy) && q[0] > b[0] - 8 && q[0] < b[0] + b[2] + 8 && q[1] > b[1] - 7 && q[1] < b[1] + b[3] + 7);
      const opt = [[x + 12, yy + 4, 'start'], [x - 12, yy + 4, 'end'], [x, yy - 13, 'middle'], [x, yy + 23, 'middle'], [x + 12, yy - 13, 'start'], [x + 12, yy + 21, 'start'], [x - 12, yy - 13, 'end'], [x - 12, yy + 21, 'end'], [x, yy + 38, 'middle'], [x, yy - 28, 'middle']], at = opt.find(o => !hit(box(o))) || opt[0]; used.push(box(at));
      return `<g data-k="${esc(k)}" opacity="${hot && hot !== k ? .25 : 1}" style="cursor:pointer"><polyline points="${p.map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="none" stroke="${c}" stroke-width="2"/>${p.slice(0, -1).map(q => `<circle cx="${X(q[0])}" cy="${Y(q[1])}" r="2.5" fill="${c}"/>`).join('')}<circle cx="${x}" cy="${Y(e[1])}" r="7" fill="${c}" stroke="var(--bg)" stroke-width="2"/><circle cx="${x}" cy="${Y(e[1])}" r="20" fill="transparent"/><text x="${at[0]}" y="${at[1]}" text-anchor="${at[2]}">${esc(k)}</text></g>`; }).join('');
    box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" style="height:${h}px" role="img" aria-label="Sector rotation chart">${z(0, 0, 'p200', 'Improving', 10, 20, 'start')}${z(w / 2, 0, 'up', 'Leading', w - 10, 20, 'end')}${z(0, h / 2, 'dn', 'Lagging', 10, h - 10, 'start')}${z(w / 2, h / 2, 'mid', 'Weakening', w - 10, h - 10, 'end')}<path d="M${w / 2} 0V${h}M0 ${h / 2}H${w}" stroke="var(--mute)"/>${g}</svg>`;
    const k = hot && R[hot] ? hot : null; $('rd').innerHTML = k ? `<b>${esc(k)}</b>: ${quad(R[k].at(-1))}. Strength ${R[k].at(-1)[0].toFixed(1)}, momentum ${R[k].at(-1)[1].toFixed(1)}. Six points ago it was ${quad(R[k][0]).toLowerCase()}.` : 'Point at or tap a sector for its reading.';
    $('pick').innerHTML = names.filter(n => R[n]).map(n => `<button data-n="${esc(n)}" aria-pressed="${on.has(n)}">${esc(n)}</button>`).join(''); };
  rrg(); seg('mode', v => { mode = v; hot = null; rrg(); });
  const point = e => { const k = e.target.closest('[data-k]')?.dataset.k ?? null; if (k !== hot) { hot = k; rrg(); } }; $('rrg').onpointermove = $('rrg').onpointerdown = point; $('rrg').onpointerleave = e => { if (e.pointerType === 'mouse' && hot) { hot = null; rrg(); } };
  $('pick').onclick = e => { const n = e.target.dataset.n; if (!n) return; on.has(n) ? on.delete(n) : on.add(n); rrg(); }; let lw = innerWidth; addEventListener('resize', () => { if (innerWidth !== lw) { lw = innerWidth; rrg(); } });
  // finder
  $('ql').innerHTML = D.find.map(f => `<option value="${esc(f[0])}">${esc(f[1])}</option>`).join('');
  $('q').oninput = () => { const q = $('q').value.trim().toUpperCase(); if (!q) return $('fr').textContent = ''; const m = D.find.filter(f => f[0] === q)[0] ? D.find.filter(f => f[0] === q) : D.find.filter(f => f[0].startsWith(q) || f[1].toUpperCase().includes(q)).slice(0, 5);
    $('fr').innerHTML = m.map(([s, n, a, b, c, r, h, m1, t]) => `<p style="color:var(--ink)"><b>${A(s)}</b> ${esc(n)}, ₹${c.toLocaleString('en-IN')}<br>${esc(a)} (sector rank ${D.sectors.find(x => x.name === a)?.r ?? 'not ranked'}), ${esc(b)}<br>RS rating <b>${r ?? 'needs a year of prices'}</b>, ${h > 0 ? h.toFixed(1) + '% below' : 'at'} its 52-week high, 1M ${P(m1)}${t ? ', ' + t : ''}</p>`).join('') || 'No liquid stock matches that.'; };
}

if ($('cards')) {
  const sub = (b, i, sec) => `<div class="sub"><details><summary><span class="t">${i + 1}. ${esc(b.name)} <small>${b.n} stocks${sec ? ', ' + esc(sec) : ''}</small></span><span>1M ${P(b.m1)}</span><span class="m">${bar(b.score)}<b>${b.score}</b><small>${b.a50}% above 50-day, 3M ${pc(b.m3)}</small></span></summary><div class="scroll" data-t></div></details><div class="chips">${b.stocks.slice(0, 3).map(s => `<a href="${url(s.s)}" target="_blank" rel="noopener">${esc(s.s)}${s.new ? '<small class="new">New</small>' : ''}</a>`).join('')}</div></div>`;
  let shown = [];
  const go = v => { const c = $('cards'); shown = [];
    if (v === 'flat') { const l = D.sectors.flatMap(s => s.subs.map(b => [b, s.name])).sort((a, b) => b[0].score - a[0].score || b[0].m1 - a[0].m1), half = Math.ceil(l.length / 2); shown = l.map(x => x[0]); c.innerHTML = [l.slice(0, half), l.slice(half)].map((p, j) => `<div class="card">${p.map(([b, s], i) => sub(b, i + j * half, s)).join('')}</div>`).join(''); }
    else c.innerHTML = D.sectors.slice(0, v === 'all' ? 99 : D.top).map((s, i) => { shown.push(...s.subs); return `<div class="card"><h2>${i + 1}. ${esc(s.name)}<small>score ${s.score}</small></h2>${s.subs.map((b, j) => j < 3 ? sub(b, j) : sub(b, j).replace('class="sub"', 'class="sub" hidden')).join('') || '<p style="padding-top:10px">No part has three liquid stocks.</p>'}${s.subs.length > 3 ? `<button data-more>Show all ${s.subs.length} parts</button>` : ''}</div>`; }).join('');
    c.querySelectorAll('details').forEach((d, i) => d.ontoggle = () => { const t = d.querySelector('[data-t]'); if (d.open && !t.innerHTML) t.innerHTML = table(shown[i].stocks); }); };
  $('cards').onclick = e => { if (!('more' in e.target.dataset)) return; e.target.parentElement.querySelectorAll('[hidden]').forEach(x => x.hidden = false); e.target.remove(); };
  go('top'); seg('view', go);
}
})();
