"use strict";
const $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)];
const h = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ok = x => typeof x === "number" && isFinite(x), sum = a => a.reduce((x, y) => x + y, 0), avg = a => a.length ? sum(a) / a.length : null;
const nf = (x, d = 0) => ok(x) ? Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) : "-";
const neg = (x, d) => x < -(.5 / 10 ** d) ? "-" : "", rs = (x, d = 0) => ok(x) ? neg(x, d) + "₹" + nf(x, d) : "-", prs = (x, d = 0) => ok(x) ? (x > 0 ? "+" : "") + rs(x, d) : "-";
const pc = (x, d = 2, sign = true) => ok(x) ? (neg(x, d) || (sign && x > 0 ? "+" : "")) + nf(x, d) + "%" : "-", rr = (x, d = 1) => ok(x) ? neg(x, d) + nf(x, d) + " R" : "-", col = x => ok(x) && x ? (x > 0 ? "up" : "dn") : "";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dd = s => s ? `${s.slice(8)}-${MON[+s.slice(5, 7) - 1]}-${s.slice(2, 4)}` : "-", mm = m => `${LONG[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
const today = () => new Date(Date.now() + 330 * 6e4).toISOString().slice(0, 10);       // date in India
const gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const TINY = .5;      // a stop closer than this % makes the R multiple meaningless
const EMPTY = () => ({ v: 1, name: "", trades: [], capital: { start: 0, flows: {}, charges: {} }, limits: { day: 4, week: 15, month: 45, risk: 3 }, lists: {}, rules: [], notes: [] });
const TABS = [["dash", "📊 Dashboard"], ["open", "🔓 Open Positions"], ["plan", "🎯 Trade Planner (R:R)"], ["log", "📋 Trade Log"], ["size", "🧮 Position Sizer"], ["rules", "📖 Rules & Playbook"], ["data", "⚙️ Data & Backup"]];
let Q = { q: {}, renamed: {}, date: null }, phase = null, year = "all", flt = { q: "", st: "", setup: "", m: "" }, plan = { sym: "", e: null, sl: null }, sizer = { risk: .4, alloc: 10 }, toastT;
const toast = m => { const t = $("#toast"); t.textContent = m; t.style.display = "block"; clearTimeout(toastT); toastT = setTimeout(() => t.style.display = "none", 3500); };
const quote = s => Q.q[s] || Q.q[Q.renamed[s]];

/* ---------- calculations (same definitions as the original sheet) ---------- */
function calc(t) {
  const s = t.side === "S" ? -1 : 1, adds = t.adds || [], ex = t.exits || [];
  const qty = (t.qty || 0) + sum(adds.map(a => a.q || 0)), cost = (t.entry || 0) * (t.qty || 0) + sum(adds.map(a => (a.p || 0) * (a.q || 0))), av = qty ? cost / qty : null;
  const sold = sum(ex.map(e => e.q || 0)), got = sum(ex.map(e => (e.p || 0) * (e.q || 0))), open = qty - sold;
  const k = t.opt ? null : quote(t.sym), cmp = t.cmp && (!k || t.cmpD > Q.date) ? t.cmp : k ? k[0] : null, px = open > 0 ? cmp ?? av : 0;
  const real = s * (got - sold * av), un = open > 0 ? s * (px - av) * open : 0, pl = real + un;
  const move = qty ? 100 * s * ((got + Math.max(open, 0) * px) / Math.max(qty, sold) - av) / av : null, slp = t.sl ? 100 * s * (t.entry - t.sl) / t.entry : null;
  const stop = t.tsl || t.sl, dates = ex.map(e => e.d).filter(Boolean).sort(), end = open > 0 ? null : dates.at(-1);
  return { ...t, s, qty0: t.qty, qty, cost, av, sold, open, cmp, band: k && k[2], known: !!k, chg: k && k[1], real, un, pl, move, slp, stop, end, out: sold ? got / sold : null,
    R: slp > 0 ? move / slp : null, tiny: slp > 0 && slp < TINY, heat: open > 0 && stop ? Math.max(0, s * (av - stop) * open) : 0, noStop: open > 0 && !stop,
    status: open <= 0 ? "Closed" : sold ? "Part sold" : "Open", days: t.date ? gap(t.date, end || today()) : null, month: (t.date || "").slice(0, 7) };
}
function check(t) {                       // [errors that block saving, things worth a look]
  const e = [], w = [], c = calc(t), part = l => (l || []).some(x => !(x.p > 0) || !(x.q > 0) || !x.d);
  if (!t.sym) e.push("Enter the stock symbol."); if (!t.date) e.push("Enter the entry date."); if (!(t.entry > 0)) e.push("Enter the entry price."); if (!(t.qty > 0)) e.push("Enter the quantity.");
  if (part(t.adds)) e.push("Each pyramid needs a price, quantity and date."); if (part(t.exits)) e.push("Each exit needs a price, quantity and date.");
  if (c.open < 0) e.push(`${c.sold} sold but only ${c.qty} bought. Correct a quantity.`);
  if (t.date && [...(t.adds || []), ...(t.exits || [])].some(x => x.d && x.d < t.date)) w.push("A pyramid or exit is dated before the entry.");
  if ([t.date, ...(t.adds || []).map(x => x.d), ...(t.exits || []).map(x => x.d)].some(d => d > today())) w.push("A date is in the future.");
  if (!t.sl) w.push("No stop loss entered, so risk and R cannot be worked out."); else if (c.slp <= 0) w.push(c.s > 0 ? "The stop loss is not below the entry price." : "The stop loss is not above the entry price."); else if (c.tiny) w.push(`The stop is only ${nf(c.slp, 2)}% away, so R is left out of the averages.`);
  if (t.sym && !t.opt && Q.date && !c.known && c.open > 0) w.push("The board has no price for this symbol. Check the spelling, or type its current market price.");
  return [e, w];
}
let V;                                     // everything the page shows, worked out once per change
function work() {
  const D = Store.data, T = D.trades.map(calc).sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.no || 1e9) - (b.no || 1e9) || (a.id < b.id ? -1 : 1));
  const C = D.capital, seen = [...T.map(t => t.month), ...Object.keys(C.flows).filter(k => C.flows[k]), ...Object.keys(C.charges).filter(k => C.charges[k])].filter(Boolean).sort(), months = [];
  if (seen.length) for (let m = seen[0], last = [seen.at(-1), today().slice(0, 7)].sort()[1]; m <= last;) { months.push(m); const [y, k] = m.split("-").map(Number); m = k === 12 ? `${y + 1}-01` : `${y}-${String(k + 1).padStart(2, "0")}`; }
  let cap = C.start || 0, cum = 0; const M = [];
  for (const m of months) {
    const l = T.filter(t => t.month === m), add = C.flows[m] || 0, open = cap, start = cap + add, pl = sum(l.map(t => t.pl)), ch = C.charges[m] || 0;
    for (const t of l) { t.pf = start > 0 ? 100 * t.pl / start : null; t.alloc = start > 0 ? 100 * t.cost / start : null; cum += t.pf || 0; t.cum = cum; }
    cap = start + pl - ch; M.push({ m, add, open, start, pl, ch, net: start > 0 ? 100 * (pl - ch) / start : null, end: cap, n: l.length });
  }
  T.forEach((t, i) => t.n = i + 1);
  V = { D, T, M, cap, open: T.filter(t => t.open > 0) };
}
function period(y) {                        // money put to work in a year (or since the start) and what it earned
  const inY = m => y === "all" || m.startsWith(y), M = V.M.filter(m => inY(m.m)), T = V.T.filter(t => inY(t.month)), base = (M[0] ? M[0].open : V.D.capital.start || 0) + sum(M.map(m => m.add)), net = sum(M.map(m => m.pl - m.ch)); let run = 0;
  const pts = T.map((t, i) => { run += t.pl; if (i === T.length - 1 || T[i + 1].month !== t.month) run -= V.D.capital.charges[t.month] || 0; return base > 0 ? 100 * run / base : 0; });
  return { M, T, base, net, ret: base > 0 ? 100 * net / base : null, pts, fees: sum(M.map(m => m.ch)) };
}
function stats(l) {
  const w = l.filter(t => t.pl > 0), x = l.filter(t => t.pl < 0), r = l.filter(t => ok(t.R) && !t.tiny);
  return { n: l.length, w: w.length, x: x.length, win: l.length ? 100 * w.length / l.length : null, up: avg(w.map(t => t.move)), dn: avg(x.map(t => t.move)), R: avg(r.map(t => t.R)), pl: sum(l.map(t => t.pl)), days: avg(l.map(t => t.days).filter(ok)), alloc: avg(l.map(t => t.alloc).filter(ok)) };
}
const kp = a => `<div class="kp">${a.map(([k, v, s, c]) => `<div${c ? ` style="--c:var(--${c})"` : ""}><u>${k}</u><b>${v}</b><small>${s || "&nbsp;"}</small></div>`).join("")}</div>`;
const table = (head, rows, none) => rows.length ? `<div class="scroll"><table><thead><tr>${head.map(x => `<th class="${x[1] || ""}">${x[0]}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>` : `<p class="cd">${none}</p>`;
const heading = (t, d, x = "") => `<div class="ch2"><div><h2 class="ct">${t}</h2><p class="cd">${d}</p></div>${x}</div>`;
const stp = (attr, v, step) => `<span class="stp"><input type="number" step="any" min="0" inputmode="decimal" ${attr} value="${h(v ?? "")}"><button type="button" data-step="-${step}" tabindex="-1" aria-label="Less">−</button><button type="button" data-step="${step}" tabindex="-1" aria-label="More">+</button></span>`;

/* ---------- Dashboard ---------- */
const HUE = { "IPO base": "#3b82f6", "20 UC": "#10b981", "Flag": "#8b5cf6", "VCP": "#d97706", "Shakeout": "#ec4899" }, SPARE = ["#0891b2", "#a16207", "#be185d"];
const group = (l, k) => { const g = {}; l.forEach(t => (t[k] || (k === "setup" ? "Not set" : "")).split(",").map(x => x.trim()).filter(Boolean).forEach(x => (g[x] = g[x] || []).push(t))); return Object.entries(g).map(([n, a]) => ({ a, ...stats(a), n, k: a.length })).sort((a, b) => b.k - a.k); };
function donut(l) {
  let g = group(l, "setup"); const best = [...g].filter(x => x.pl > 0).sort((a, b) => b.pl - a.pl)[0], names = g.map(x => x.n).filter(n => !HUE[n]);
  if (g.length > 8) { const r = g.slice(7); g = [...g.slice(0, 7), { ...stats(r.flatMap(x => x.a)), n: "Other", k: sum(r.map(x => x.k)) }]; }
  const hue = n => n === "Other" ? "#64748b" : HUE[n] || SPARE[names.indexOf(n) % 3], N = sum(g.map(x => x.k)), P = (r, a) => `${(100 + r * Math.sin(a)).toFixed(2)} ${(100 - r * Math.cos(a)).toFixed(2)}`; let a = 0;
  const arcs = g.map(x => { const p = x.k / N, b = a + Math.min(p, .9999) * 2 * Math.PI, big = b - a > Math.PI ? 1 : 0, mid = (a + b) / 2, d = `M${P(92, a)}A92 92 0 ${big} 1 ${P(92, b)}L${P(64, b)}A64 64 0 ${big} 0 ${P(64, a)}Z`; a = b; return `<path d="${d}" fill="${hue(x.n)}" stroke="var(--card)" stroke-width="2"><title>${h(x.n)}: ${x.k} trades, ${pc(x.win, 0, false)} won, ${prs(x.pl)}</title></path>${p > .07 ? `<text x="${100 + 78 * Math.sin(mid)}" y="${100 - 78 * Math.cos(mid)}">${(100 * p).toFixed(0)}%</text>` : ""}`; }).join("");
  return `<svg class="donut" viewBox="0 0 200 200" role="img" aria-label="Trades by setup">${arcs}</svg><div class="leg">${g.map(x => `<div><i style="background:${hue(x.n)}"></i>${h(x.n)}: <b>${x.k} trade${x.k === 1 ? "" : "s"}</b>, ${pc(x.win, 0, false)} won</div>`).join("")}${best ? `<div>Best setup: <b style="color:var(--amb)">${h(best.n)}</b> <span style="white-space:nowrap">(${prs(best.pl)})</span></div>` : ""}</div>`;
}
const notes = () => V.D.notes || String(V.D.obs || "").split("\n").filter(Boolean).map(l => { const i = l.indexOf(":"); return i > 0 && i < 60 ? { t: l.slice(0, i), x: l.slice(i + 1).trim() } : { t: "Note", x: l }; });
function dash() {
  if (!V.T.length) return `<div class="card">${heading("No trades yet", "Log your first trade, or import a journal file.")}<div class="acts2"><button class="go" data-add>Log a trade</button><button data-import>Import a journal file</button></div></div>`;
  const yrs = [...new Set(V.M.map(m => m.m.slice(0, 4)))]; if (year !== "all" && !yrs.includes(year)) year = "all";
  const p = period(year), T = p.T, s = stats(T), peak = Math.max(0, ...p.pts), dn = Math.max(0, peak - (p.pts.at(-1) || 0)), by = f => T.length ? T.reduce((x, y) => f(y) > f(x) ? y : x) : null, best = by(t => t.move ?? -1e9), worst = by(t => -(t.move ?? 1e9));
  const mini = (t, d, k) => `<div class="card">${heading(t, d)}${table([["Tag"], ["Trades"], ["P/L"]], group(T, k).map(x => `<tr><td><b>${h(x.n)}</b></td><td>${x.k}</td><td class="${col(x.pl)}">${prs(x.pl)}</td></tr>`), "Nothing tagged yet.")}</div>`;
  return `${yrs.length > 1 ? `<div class="tl" role="group" aria-label="Year">${["all", ...yrs].map(y => `<button data-year="${y}" aria-pressed="${y === year}">${y === "all" ? "All years" : y}</button>`).join("")}</div>` : ""}
  ${kp([["Total trades", s.n, `<span class="up">${s.w} Wins</span> • <span class="dn">${s.x} Losses</span>`], ["Win rate", pc(s.win, 2, false), "Target: &gt; 40%", "up"], ["Avg win (gain)", pc(s.up), best && best.pl > 0 ? `Best: <span class="up">${pc(best.move, 1)} (${h(best.sym)})</span>` : "", "up"], ["Avg loss", pc(s.dn), worst && worst.pl < 0 ? `Worst: <span class="dn">${pc(worst.move, 1)} (${h(worst.sym)})</span>` : "", "dn"], ["Avg R:R ratio", ok(s.R) ? neg(s.R, 2) + nf(s.R, 2) : "-", "Reward to Risk", "blue"], ["Current drawdown", dn > .005 ? "-" + nf(dn, 2) + "%" : "0.00%", `Peak: ${pc(peak)}`, dn < 5 ? "up" : dn < 10 ? "amb" : "dn"]])}
  <div class="lr"><div class="card">${heading("Equity Curve (% Growth)", `Trade-by-Trade Cumulative Return (Base Capital: ${rs(p.base)}${p.fees ? ", after charges" : ""})`, `<span class="pill" style="--c:var(--up)">Peak: ${pc(peak)}</span>`)}<div class="chart" id="curve"></div></div><div class="card">${heading("Trades by Setup", "Win rate distribution across entry setups")}${donut(T)}</div></div>
  <div class="lr m"><div class="card">${heading("Monthly Summary Ledger", "Type added capital (negative if withdrawn) and your broker's charges in the dashed boxes. Everything else is calculated.")}${table([["Month"], ["Added capital"], ["Start cap"], ["Realised P/L"], ["Charges"], ["Net %"], ["Final cap"]], p.M.map(m => `<tr><td><b>${mm(m.m)}</b></td><td><input class="mi up" type="number" step="any" data-flow="${m.m}" value="${m.add || ""}" placeholder="-" aria-label="Capital added in ${mm(m.m)}"></td><td>${rs(m.start)}</td><td class="${col(m.pl)}"><b class="${col(m.pl)}">${prs(m.pl)}</b></td><td><input class="mi dn" type="number" step="any" min="0" data-charge="${m.m}" value="${m.ch || ""}" placeholder="₹0" aria-label="Charges in ${mm(m.m)}"></td><td><b class="${col(m.net)}">${pc(m.net)}</b></td><td><b>${rs(m.end)}</b></td></tr>`), "")}</div>
  <div class="card">${heading("Key Portfolio Observations", "Execution insights, winner analysis, and risk notes", `<button data-notes>Edit notes</button>`)}${best && best.pl > 0 ? `<div class="box"><b>🏆 Star Trade: ${h(best.sym)} (${pc(best.move)})</b>Bought at ₹${nf(best.entry, 2)} on ${dd(best.date)}${best.setup ? ` with ${h(best.setup)} setup` : ""}. ${best.open > 0 ? "Held for" : "Closed after"} ${best.days} days${best.exits.length ? `, best exit ₹${nf(Math.max(...best.exits.map(x => x.p)), 2)}` : ""}. Total Profit: ${rs(best.pl)} (${pc(best.pf)} PF impact).</div>` : ""}${notes().map((n, i) => `<div class="box ${["r", "b", "y"][i % 3]}"><b>${["⚠️", "💡", "📝"][i % 3]} ${h(n.t)}</b>${h(n.x)}</div>`).join("")}</div></div>
  <div class="three"><div class="card">${heading("Plan Followed?", `Average holding ${nf(s.days, 1)} days, average position ${pc(s.alloc, 1, false)} of capital`)}${table([[""], ["Trades"], ["Win rate"], ["P/L"]], [["Followed", stats(T.filter(t => t.plan === true))], ["Not followed", stats(T.filter(t => t.plan === false))], ["Last 10 trades", stats(T.slice(-10))]].map(([n, x]) => `<tr><td><b>${n}</b></td><td>${x.n}</td><td>${pc(x.win, 0, false)}</td><td class="${col(x.pl)}">${prs(x.pl)}</td></tr>`))}</div>${mini("Growth Areas", "What went wrong, by tag", "grow")}${mini("Proficiency", "What went well, by tag", "prof")}</div>`;
}
function curve() {
  const el = $("#curve"); if (!el) return; const p = period(year), y = p.pts; if (!y.length) return el.innerHTML = "<p class='cd'>No trades in this year.</p>";
  const W = el.clientWidth, H = 290, L = 46, R = 14, T = 12, B = 44, lo = Math.min(0, ...y), hi = Math.max(0, ...y), raw = (hi - lo || 1) / 4, p10 = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].map(k => k * p10).find(k => k >= raw), a = lo > -st * .1 ? 0 : Math.floor(lo / st) * st, b = Math.ceil(hi / st) * st || st;
  const n = y.length, X = i => L + (W - L - R) * (n > 1 ? i / (n - 1) : .5), Y = v => T + (H - T - B) * (b - v) / (b - a), tk = []; for (let v = a; v <= b + st / 1e6; v += st) tk.push(Math.round(v * 1e6) / 1e6);
  const pts = y.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`), step = n > 100 ? 20 : n > 25 ? 10 : 5;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cumulative return after each trade, now ${pc(y.at(-1))}">${tk.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v ? "var(--line)" : "var(--mute)"}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${neg(v, 1)}${nf(v, st < 1 ? 1 : 0)}%</text>`).join("")}${y.map((_, i) => (i + 1) % step ? "" : `<text x="${X(i)}" y="${H - 24}" text-anchor="middle">${i + 1}</text>`).join("")}<text x="${(L + W - R) / 2}" y="${H - 5}" text-anchor="middle">Trade Number</text><polygon points="${X(0)},${Y(0)} ${pts.join(" ")} ${X(n - 1)},${Y(0)}" fill="var(--up)" opacity=".1"/><polyline points="${pts.join(" ")}" fill="none" stroke="var(--up)" stroke-width="2.5" stroke-linejoin="round"/>${W / n > 9 ? pts.map(q => `<circle cx="${q.split(",")[0]}" cy="${q.split(",")[1]}" r="3" fill="var(--up)"/>`).join("") : ""}<g id="cur" style="display:none"><line y1="${T}" y2="${H - B}" stroke="var(--mute)"/><circle r="6" fill="var(--up)" stroke="var(--card)" stroke-width="2"/></g></svg><div class="tip"></div>`;
  const svg = $("svg", el), tip = $(".tip", el), cur = $("#cur", el);
  svg.onpointermove = ev => { const i = Math.max(0, Math.min(n - 1, Math.round((ev.clientX - svg.getBoundingClientRect().left - L) / (W - L - R) * (n - 1)))), t = p.T[i]; cur.style.display = ""; const l = $("line", cur), c = $("circle", cur); l.setAttribute("x1", X(i)); l.setAttribute("x2", X(i)); c.setAttribute("cx", X(i)); c.setAttribute("cy", Y(y[i]));
    tip.innerHTML = `<b>Trade #${i + 1} ${h(t.sym)}</b>, ${dd(t.date)}<br>This trade: <span class="${col(t.pl)}">${prs(t.pl)}</span><br>Return: ${pc(y[i])}`; tip.style.display = "block"; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, X(i) - tip.offsetWidth / 2)) + "px"; };
  svg.onpointerleave = () => { cur.style.display = tip.style.display = "none"; };
}

/* ---------- Open Positions ---------- */
function streak() { let n = 0; for (const t of V.T.filter(t => t.pl).reverse()) { if (t.pl < 0) n++; else break; } return n; }
function bandText(t) {
  if (!t.known || !Q.bands) return "N/A"; const seen = Store.memo("bands") || {}, s = seen[t.sym], now = t.band, f = b => `<b style="color:var(--${!b || b >= 20 ? "up" : b >= 10 ? "amb" : "dn"})">${b ? b + "%" : "No band"}</b>`;
  if (!s || s.b !== now) { seen[t.sym] = { b: now, was: s ? s.b : undefined }; Store.memo("bands", seen); }
  const w = seen[t.sym].was; return w !== undefined && w !== now ? `${f(w)} → ${f(now)}` : f(now);
}
function openTab() {
  const O = V.open, inv = sum(O.map(t => t.av * t.open)), heat = sum(O.map(t => t.heat)), un = sum(O.map(t => t.un)), L = V.D.limits, hp = V.cap > 0 ? 100 * heat / V.cap : 0, n = streak(), nd = today();
  const mon = new Date(nd); mon.setUTCDate(mon.getUTCDate() - (mon.getUTCDay() + 6) % 7); const wk = mon.toISOString().slice(0, 10), bare = O.some(t => t.noStop), safe = !bare && hp <= L.risk;
  const cnt = [["Daily", V.T.filter(t => t.date === nd).length, L.day], ["Weekly", V.T.filter(t => t.date >= wk && t.date <= nd).length, L.week], ["Monthly", V.T.filter(t => t.month === nd.slice(0, 7)).length, L.month]], over = cnt.some(c => c[1] > c[2]);
  return `${n >= 5 ? `<div class="box r"><b>🛑 CRITICAL LOSS STREAK ALERT (${n} Consecutive Losses)</b>Your last ${n} trades lost money. Mandatory rule: take a break from new trades for at least 2 trading days, and review the market before the next entry.</div>` : n >= 3 ? `<div class="box y"><b>⚠️ CONSECUTIVE STOP-LOSS WARNING (${n} Consecutive Losses)</b>Your last ${n} trades lost money. Action required: reduce your position sizing by 50% on all new entries until a winning setup is established.</div>` : ""}
  <div class="card">${heading("🔓 Active Holdings & Risk Matrix", `Open risk uses your trailing stop when one is set. Prices are the board's closing prices${Q.date ? ` of ${dd(Q.date)}` : ""}.`, `<button data-prices>Refresh prices</button>`)}</div>
  ${kp([["Active positions", O.length, "Open Positions"], ["Capital invested", rs(inv, 2), pc(V.cap > 0 ? 100 * inv / V.cap : null, 1, false) + " Deployed", "blue"], ["Total open risk", rs(heat, 2), pc(hp, 2, false) + " of Total Capital", heat ? "dn" : "up"], ["Unrealised P/L", prs(un, 2), "Open Positions Gain/Loss", un < 0 ? "dn" : "up"], ["Risk status", bare ? "NO STOP" : safe ? "SAFE" : "OVER", bare ? "A position has no stop loss" : `Max Total Risk Cap: ${nf(L.risk, 1)}%`, safe ? "up" : "dn"]])}
  <div class="card">${table([["Ticker", "name"], ["Total qty"], ["Open qty"], ["Entry price"], ["CMP"], ["Stop loss"], ["TSL"], ["Pos value"], ["Open risk (₹)"], ["Risk % cap"], ["P/L"], ["Price band", "c"], [""]], O.map(t => `<tr><td class="name"><b>${h(t.sym)}</b></td><td>${nf(t.qty)}</td><td><b class="up">${nf(t.open)}</b></td><td>${rs(t.av, 2)}</td><td><b>${rs(t.cmp, 2)}</b></td><td class="dn">${rs(t.sl, 2)}</td><td${t.tsl ? ` style="color:var(--${t.tsl >= t.av ? "up" : "amb"})"` : ""}>${rs(t.tsl, 2)}</td><td>${rs(t.av * t.open, 2)}</td><td><b class="${t.heat ? "dn" : "up"}">${t.noStop ? "No stop" : rs(t.heat, 2)}</b></td><td>${pc(V.cap > 0 ? 100 * t.heat / V.cap : null, 2, false)}</td><td><b class="${col(t.un)}">${prs(t.un, 2)}</b></td><td class="c">${bandText(t)}</td><td><button data-edit="${h(t.id)}">Update / exit</button></td></tr>`), "You have no open positions.")}</div>
  <div class="card">${heading("🛡️ Trading Frequency & Overtrading Status", "Active trade count vs. max frequency limits")}${cnt.map(([k, v, m]) => `<div class="fr"><span>${k} Limit (Max ${m}):</span><b class="${v > m ? "dn" : "up"}">${v} / ${m} Trades</b></div>`).join("")}<div class="box ${over ? "r" : ""}"><b>${over ? "🚨 Overtrading Limit Breached" : "✅ Trading Frequency Within Limits"}</b>${over ? "Reduce trade frequency immediately to protect capital." : "Pacing is healthy. Stick to high-conviction setups."}</div></div>`;
}

/* ---------- Trade Planner ---------- */
const STEP = { 10: "Monitor Momentum", 15: "Move SL to Breakeven (2R)", 20: "Sell 1/3 or 1/2 Position (4R)", 25: "Trail SL with 10 EMA", 30: "Book 75% Profits", 40: "Runner / Major Exit", 50: "⚡ Final Exit / Consolidation Zone" };
function planTab() {
  const O = V.open.filter(t => t.slp > 0), last = V.open.at(-1) || V.T.at(-1); if (plan.e === null && !plan.touched && last) plan = { sym: last.sym, e: last.entry, sl: last.sl };
  return `<div class="lr p"><div><div class="card">${heading("📂 Open Trades Exit Signals & R-Scale Visualizer", "Tracks the latest price (LTP) against SL, Entry, 2R, 4R, and 6R milestone zones")}</div>${O.map(t => {
    const r = Math.abs(t.entry - t.sl), at = k => t.entry + t.s * r * k, x = ok(t.cmp) ? t.s * (t.cmp - t.entry) / r : null, pos = k => Math.max(0, Math.min(100, 100 * (k + 1) / 7)), L = k => `₹${nf(at(k), 2)}`;
    const [say, c] = x === null ? ["No price yet", "mute"] : x >= 6 ? ["🚀 6R+ Hit! Max Runner Exit Zone", "pink"] : x >= 4 ? ["🔥 4R Hit! Book 1/3 or 1/2", "pur"] : x >= 2 ? ["🎯 2R Hit! SL to Breakeven", "up"] : x >= 0 ? ["🟢 In Profit (Building R)", "blue"] : x <= -1 ? ["🛑 SL Hit! Book small loss (-1R)", "dn"] : ["⚠️ Pullback / Near SL", "dn"];
    return `<div class="rz"><div class="rzc" style="--c:var(--${c})"><div class="rt"><span><b>${h(t.sym)}</b><span class="pill">${say}</span></span><span class="cd" style="margin:0">LTP: <b class="st0" style="font-size:15px">${rs(t.cmp, 2)}</b> <b style="color:var(--c)">(${ok(x) ? (x > 0 ? "+" : neg(x, 2)) + nf(x, 2) + "R" : "-"})</b></span></div><div class="sb x"><span>SL: <b class="dn">${L(-1)}</b></span><span>Entry: <b>${L(0)}</b></span><span>2R: <b class="up">${L(2)}</b></span><span>4R: <b style="color:var(--pur)">${L(4)}</b></span><span>6R: <b style="color:var(--pink)">${L(6)}</b></span></div><div class="bar2">${x === null ? "" : `<i style="width:${pos(x)}%"></i>`}${[[0, "var(--ink)"], [1, "var(--dim)"], [2, "var(--up)"], [3, "var(--dim)"], [4, "var(--pur)"], [5, "var(--dim)"], [6, "var(--pink)"]].map(([k, q]) => `<u style="left:${pos(k)}%;background:${q}"></u>`).join("")}${x === null ? "" : `<em style="left:${pos(x)}%"></em>`}</div><div class="ax">${[-1, 0, 1, 2, 3, 4, 5, 6].map(k => `<span style="left:${pos(k)}%">${k < 0 ? "-1R (SL)" : k + "R"}</span>`).join("")}</div></div><button data-load="${h(t.id)}">Load ${h(t.sym)}</button></div>`;
  }).join("") || `<div class="card"><p class="cd">No open trades with a stop loss.</p></div>`}</div>
  <div><div class="card">${heading(`🎯 Target & R:R Matrix <span id="psy">${plan.sym ? `(${h(plan.sym)})` : ""}</span>`, "Calculates target levels up to 50% consolidation zone")}<div class="g2"><label>Entry Price (₹)${stp('id="pe"', plan.e, .5)}</label><label>Stop Loss Price (₹)${stp('id="px"', plan.sl, .5)}</label></div></div><div id="pout"></div></div></div>`;
}
function planOut() {
  const { e, sl } = plan, el = $("#pout"); if (!el) return; if (!(e > 0) || !(sl > 0)) return el.innerHTML = ""; if (sl >= e) return el.innerHTML = `<div class="box r">The stop loss must be below the entry price.</div>`; const r = e - sl;
  el.innerHTML = `<div class="box r" style="display:flex;justify-content:space-between;color:var(--mute)">Calculated 1R Risk:<b class="dn">₹${nf(r, 2)} (${nf(100 * r / e, 2)}%)</b></div><div class="card">${table([["Target %"], ["Target price"], ["Reward"], ["R:R ratio"], ["Action"]], [5, 8, 10, 15, 20, 25, 30, 40, 50].map(k => `<tr><td><b class="up">${k}%</b></td><td class="st0">₹${nf(e * (1 + k / 100), 2)}</td><td class="st0">₹${nf(e * k / 100, 2)}</td><td><b class="bl">${rr(e * k / 100 / r)}</b></td><td>${STEP[k] || "-"}</td></tr>`))}<div class="acts2" style="margin-top:12px"><button data-tosize>Size this trade</button></div></div>`;
}

/* ---------- Trade form (new trades on the page, edits in a dialog) ---------- */
let N = null;                              // the new trade being typed
const blank = x => ({ id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), sym: "", date: today(), side: "B", opt: "", entry: null, sl: null, tsl: null, cmp: null, setup: "", base: "", qty: null, adds: [], exits: [], plan: null, trig: "", prof: "", grow: "", note: "", flag: "", ...x });
const opts = k => [...new Set([...(V.D.lists[k] || []), ...(k === "base" ? ["<1 W", "1 W", "2 W", "3 W", "1 M", "2 M", ">3 M"] : []), ...V.T.map(t => t[k])].filter(Boolean))];
const pick = (k, v, attr = `name="${k}"`) => `<select ${attr}><option value="">Not set</option>${[...new Set([...opts(k), v].filter(Boolean))].map(x => `<option${x === v ? " selected" : ""}>${h(x)}</option>`).join("")}<option value="__new">+ Add new…</option></select>`;
const inp = (n, v, x = "") => `<input name="${n}" value="${h(v ?? "")}" ${x}>`;
const legs = (t, k, w, min) => Array.from({ length: Math.max(min, t[k].length) }, (_, i) => { const x = t[k][i] || {}, n = `${w}-${i + 1}`; return `<div class="g3" data-leg="${k}"><label>${n} Price (₹)${stp('name="p"', x.p, .1)}</label><label>${n} QTY${stp('name="q"', x.q, 1)}</label><label>${n} Date${inp("d", x.d, 'type="date"')}</label></div>`; }).join("");
function formHTML(t, isNew) {
  const c = quote(t.sym);
  return `<form class="tf" novalidate>${t.flag ? `<div class="box y" data-flagbox><b>To check</b>${h(t.flag)}<div class="acts2" style="margin-top:8px"><button type="button" data-unflag>I have checked this</button></div></div>` : ""}<h3${isNew ? "" : ' id="dt"'}>${isNew ? "1. Primary Entry Details" : `${h(t.sym)}, ${dd(t.date)}`}</h3>
  <div class="g4"><label>Date${inp("date", t.date, 'type="date"')}</label><label>Instrument / Ticker${inp("sym", t.sym, 'list="l-sym" autocomplete="off" autocapitalize="characters" spellcheck="false"')}</label><label>Strike (options only)${inp("opt", t.opt, 'placeholder="Blank for shares"')}</label><label>Buy / Sell Type<select name="side"><option value="B">B</option><option value="S"${t.side === "S" ? " selected" : ""}>S (short)</option></select></label>
  <label>Entry Price (₹)${stp('name="entry"', t.entry, .1)}</label><label>Stop Loss Price (₹)${stp('name="sl"', t.sl, .1)}</label><label>Trailing Stop Loss (TSL ₹)${stp('name="tsl"', t.tsl, .1)}</label><label>Current Market Price (CMP ₹)${stp(`name="cmp" placeholder="${c ? "Automatic: " + c[0] : "Automatic"}"`, t.cmp, .1)}</label>
  <label>Setup Pattern${pick("setup", t.setup)}</label><label>Base Duration${pick("base", t.base)}</label><label>Initial QTY${stp('name="qty"', t.qty, 1)}</label><label>Upload Chart Screenshot${Store.conf ? '<input type="file" name="shot" accept="image/*" style="padding:7px">' : '<input disabled value="Connect GitHub to add charts">'}</label></div>
  <details class="ex"${!isNew || t.adds.length || t.exits.length || t.open ? " open" : ""}><summary>🔽 Expand to add Pyramids, Exits and Review</summary><div><h4 class="up">Pyramiding Additions</h4><div data-legs="adds">${legs(t, "adds", "Pyramid", 2)}</div><button type="button" data-more="adds">Add another pyramid</button><h4 class="bl">Scale-Out Exits</h4><div data-legs="exits">${legs(t, "exits", "Exit", 3)}</div><button type="button" data-more="exits">Add another exit</button>
  <h4 style="color:var(--pur)">Trade Status & Analytics</h4><div class="g4"><label>Plan Followed?<select name="plan"><option value="">Not set</option><option value="y"${t.plan === true ? " selected" : ""}>Yes</option><option value="n"${t.plan === false ? " selected" : ""}>No</option></select></label><label>Exit Trigger${pick("trig", t.trig)}</label><label>Proficiency${pick("prof", t.prof)}</label><label>Growth Areas${pick("grow", t.grow)}</label></div><label style="margin-top:12px">Trade Notes / Learnings<textarea name="note">${h(t.note)}</textarea></label></div></details>
  ${isNew ? "" : `<div class="shots"></div>`}<div class="live"></div><ul class="msg" role="alert"></ul><div class="acts2"><button class="go">${isNew ? "Submit & Save Complete Trade" : "Save changes"}</button>${isNew ? '<button type="button" data-clear>Clear</button>' : '<button type="button" data-close>Cancel</button><button type="button" class="del" data-del>Delete trade</button>'}</div></form>`;
}
function gather(f) {
  const F = f._t, v = n => f.elements[n].value.trim(), n = x => x === "" ? null : +x, cmp = n(v("cmp")); if (cmp !== (F.cmp ?? null)) F.cmpD = cmp ? today() : null;
  Object.assign(F, { sym: v("sym").toUpperCase().replace(/^NSE:|\.NS$/g, ""), date: v("date"), entry: n(v("entry")), qty: n(v("qty")), sl: n(v("sl")) || null, tsl: n(v("tsl")) || null, side: v("side"), opt: v("opt"), cmp, setup: v("setup"), base: v("base"), plan: { y: true, n: false }[v("plan")] ?? null, trig: v("trig"), prof: v("prof"), grow: v("grow"), note: v("note") });
  for (const k of ["exits", "adds"]) F[k] = $$(`[data-leg=${k}]`, f).map(e => Object.fromEntries(["p", "q", "d"].map(x => { const y = $(`[name=${x}]`, e).value; return [x, x === "d" ? y : n(y)]; }))).filter(x => x.p || x.q || x.d);
  return F;
}
function live(f, show) {
  const F = f._t, c = calc(F), m = V.M.find(x => x.m === c.month), start = m ? m.start : V.cap, [e, w] = check(F), any = F.entry && F.qty, risk = c.slp > 0 ? Math.abs(F.entry - F.sl) * F.qty : null, of = x => start > 0 ? ` (${pc(100 * x / start, 2, false)})` : "";
  $(".live", f).innerHTML = any ? [["Status", c.open < 0 ? "Check quantities" : c.status], ["Open QTY", nf(Math.max(c.open, 0))], ["Position", rs(c.cost) + of(c.cost)], ["SL distance", pc(c.slp, 2, false)], ["Risk at entry", ok(risk) ? rs(risk) + of(risk) : "-"], ["Open heat", rs(c.heat) + of(c.heat)], ["Move", pc(c.move, 1), col(c.move)], ["R", rr(c.R)], ["P/L", prs(c.pl), col(c.pl)]].map(([k, v, x]) => `<span>${k}: <b class="${x || ""}">${v}</b></span>`).join("") : "<span>Status, open heat, R and P/L are calculated here as you type.</span>";
  $(".msg", f).innerHTML = (show ? e : e.filter(x => x.includes("sold but"))).map(x => `<li class="e">${h(x)}</li>`).join("") + (any ? w : []).map(x => `<li>${h(x)}</li>`).join(""); return e;
}
const mount = (el, t, isNew) => { el.innerHTML = formHTML(t, isNew); const f = $("form", el); f._t = t; f._new = isNew; live(f); return f; };
function edit(t) { const d = $("#dlg"), F = Store.copy(t); F.adds ||= []; F.exits ||= []; const f = mount(d, F, false); gather(f); f._was = JSON.stringify(F); d.showModal(); d.scrollTop = 0; shots(f); }
const close = () => $("#dlg").close(), logNew = t => { N = blank(t); location.hash === "#log" ? render("tab") : location.hash = "log"; };
async function shots(f) {
  const box = $(".shots", f), F = f._t; if (!box || !Store.conf) return; box.innerHTML = "";
  for (const p of F.shots || []) { const g = document.createElement("figure"); g.innerHTML = "<p>Loading chart…</p>"; box.append(g);
    Store.shot(p).then(b => { const i = new Image(); i.src = URL.createObjectURL(new Blob([b], { type: "image/jpeg" })); i.alt = "Chart for " + F.sym; i.onclick = () => i.classList.toggle("full"); const x = document.createElement("button"); x.type = "button"; x.textContent = "Remove"; x.style.marginTop = "6px"; x.onclick = () => { F.shots = F.shots.filter(y => y !== p); g.remove(); toast("Removed. Press Save changes to keep this."); }; g.replaceChildren(i, x); }).catch(e => g.innerHTML = `<p>${h(e.message)}</p>`); }
}
async function addShot(id, file) {
  try {
    const b = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = b.width * k; c.height = b.height * k; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height);
    const path = await Store.addShot(id, await new Promise(r => c.toBlob(r, "image/jpeg", .85))); await Store.change(D => { const t = D.trades.find(t => t.id === id); if (t) t.shots = [...(t.shots || []), path]; }, "Attach chart"); toast("Chart saved");
  } catch (e) { toast(e.status !== undefined ? e.message : "That picture could not be read."); }
}

/* ---------- Trade Log ---------- */
function logTab() {
  const u = k => [...new Set(V.T.map(t => t[k]).filter(Boolean))].sort(), sel = (k, all, l, f = x => x) => `<select data-f="${k}" aria-label="${all}"><option value="">${all}</option>${l.map(x => `<option value="${h(x)}"${flt[k] === x ? " selected" : ""}>${h(f(x))}</option>`).join("")}</select>`;
  return `<div class="card">${heading("Log New Position", Store.conf ? "Saves straight to your private journal database" : "Saves in this browser. Connect your private repository in Data & Backup to sync it.")}</div><div class="card" id="newform"></div>
  <div class="card">${heading("✏️ Live Interactive Trade Log Table", "Click any cell to edit it. Press Enter or click away and it saves by itself. Pyramids, exits and charts open in a form.", `<button data-csv>Download CSV</button>`)}<div class="tl"><input type="search" data-f="q" value="${h(flt.q)}" placeholder="Find a stock or note" aria-label="Find a stock or note">${sel("st", "All trades", ["Open", "Closed", "Won", "Lost", "To check"])}${sel("setup", "All setups", u("setup"))}${sel("m", "All months", u("month").reverse(), mm)}</div><div id="lout"></div></div>`;
}
const doubt = t => t.flag || ([...t.adds || [], ...t.exits || []].some(x => x.d && x.d < t.date) ? "A pyramid or exit is dated before the entry." : "");
const KIND = { date: "date", sym: "text", entry: "num", sl: "num", tsl: "num", setup: "pick", base: "pick", qty: "num", plan: "plan", trig: "pick", prof: "pick", grow: "pick", note: "text" };
function logOut() {
  const el = $("#lout"); if (!el) return; const q = flt.q.trim().toLowerCase(), l = V.T.filter(t => (!q || `${t.sym} ${t.note} ${t.setup}`.toLowerCase().includes(q)) && (!flt.setup || t.setup === flt.setup) && (!flt.m || t.month === flt.m) && (!flt.st || { Open: t.open > 0, Closed: t.open <= 0, Won: t.pl > 0, Lost: t.pl < 0, "To check": !!doubt(t) }[flt.st])).reverse(), tot = sum(l.map(t => t.pl));
  const nx = Math.max(3, ...V.T.map(t => t.exits?.length || 0)), na = Math.max(2, ...V.T.map(t => t.adds?.length || 0)), ed = (t, k, v, c = "") => `<td data-k="${k}" data-id="${h(t.id)}" tabindex="0" class="${c}">${v}</td>`, lg = (t, a, i) => `<td><button data-edit="${h(t.id)}">${a?.[i] ? `${nf(a[i].p, 2)} × ${nf(a[i].q)}, ${dd(a[i].d)}` : "+"}</button></td>`, nums = (n, w) => Array.from({ length: n }, (_, i) => `${w}-${i + 1}`), old = $(".lt", el), sx = old?.scrollLeft, sy = old?.scrollTop;
  const H = ["#", "Instrument", "Date", "Entry", "SL", "TSL", "CMP", "Setup", "Base", "QTY", ...nums(na, "Pyramid"), "Avg entry", "Position", "Alloc", "SL %", ...nums(nx, "Exit"), "Open qty", "Avg exit", "Status", "Move", "R:R", "P/L", "PF impact", "Cumm PF", "Days", "Plan followed", "Exit trigger", "Proficiency", "Growth areas", "Observations", "Chart"];
  el.innerHTML = `<p class="cd">${l.length} trades, total <b class="${col(tot)}">${prs(tot)}</b></p>` + (l.length ? `<div class="lt"><table><thead><tr>${H.map(x => `<th>${x}</th>`).join("")}</tr></thead><tbody>${l.map(t => `<tr><td>${t.n}</td>${ed(t, "sym", `<b>${h(t.sym)}</b>${doubt(t) ? ` <span title="${h(doubt(t))}">⚠️</span>` : ""}`)}${ed(t, "date", dd(t.date))}${ed(t, "entry", nf(t.entry, 2), "num")}${ed(t, "sl", nf(t.sl ?? NaN, 2), "num dn")}${ed(t, "tsl", nf(t.tsl ?? NaN, 2), "num")}<td class="num">${nf(quote(t.sym)?.[0] ?? t.cmp, 2)}</td>${ed(t, "setup", h(t.setup || "-"))}${ed(t, "base", h(t.base || "-"))}${ed(t, "qty", nf(t.qty0), "num")}${nums(na).map((_, i) => lg(t, t.adds, i)).join("")}<td class="num">${nf(t.av, 2)}</td><td class="num">${rs(t.cost)}</td><td class="num">${pc(t.alloc, 1, false)}</td><td class="num">${pc(t.slp, 2, false)}</td>${nums(nx).map((_, i) => lg(t, t.exits, i)).join("")}<td class="num">${nf(t.open)}</td><td class="num">${nf(t.out, 2)}</td><td><b class="${t.open > 0 ? "up" : ""}">${t.status}</b></td><td class="num ${col(t.move)}">${pc(t.move, 1)}</td><td class="num">${t.tiny ? "n/a" : rr(t.R)}</td><td class="num"><b class="${col(t.pl)}">${prs(t.pl)}</b></td><td class="num ${col(t.pf)}">${pc(t.pf)}</td><td class="num">${pc(t.cum)}</td><td class="num">${t.days ?? "-"}</td>${ed(t, "plan", t.plan === true ? "✅ Yes" : t.plan === false ? "❌ No" : "-")}${ed(t, "trig", h(t.trig || "-"))}${ed(t, "prof", h(t.prof || "-"))}${ed(t, "grow", h(t.grow || "-"))}${ed(t, "note", h(t.note || "-"), "nt")}<td><button data-edit="${h(t.id)}">${t.shots?.length ? "📷 View" : "Add"}</button></td></tr>`).join("")}</tbody></table></div>` : `<p class="cd">No trades match.</p>`);
  if (old && $(".lt", el)) { $(".lt", el).scrollLeft = sx; $(".lt", el).scrollTop = sy; }
}
function cell(td) {
  if ($("input,select", td)) return; const k = td.dataset.k, id = td.dataset.id, t = Store.data.trades.find(x => x.id === id), was = td.innerHTML, ty = KIND[k]; let done = false;
  td.innerHTML = ty === "pick" ? pick(k, t[k], 'aria-label="Value"') : ty === "plan" ? `<select aria-label="Plan followed"><option value="">Not set</option><option value="y"${t.plan === true ? " selected" : ""}>Yes</option><option value="n"${t.plan === false ? " selected" : ""}>No</option></select>` : `<input type="${ty === "num" ? "number" : ty}" step="any" value="${h(t[k] ?? "")}" aria-label="Value"${k === "note" ? ' style="width:320px"' : ""}>`;
  const i = $("input,select", td); i.focus(); if (i.select) i.select();
  const end = keep => {
    if (done) return; done = true; let v = i.value.trim(); if (v === "__new") v = ask(k) || t[k]; if (ty === "num") v = v === "" ? null : +v; if (ty === "plan") v = { y: true, n: false }[v] ?? null; if (k === "sym") v = v.toUpperCase().replace(/^NSE:|\.NS$/g, "");
    if (!keep || v === (t[k] ?? (ty === "num" || ty === "plan" ? null : ""))) return td.innerHTML = was;
    const e = check({ ...t, [k]: v })[0]; if (e.length) { td.innerHTML = was; return toast(e[0]); }
    Store.change(D => { D.trades.find(x => x.id === id)[k] = v; }, `Update ${t.sym}`); toast("Saved");
  };
  i.onblur = () => end(true); if (i.tagName === "SELECT") i.onchange = () => end(true); i.onkeydown = e => { if (e.key === "Enter") end(true); if (e.key === "Escape") end(false); e.stopPropagation(); };
}
const ask = k => { const v = (prompt("New name") || "").trim().slice(0, 40); if (v && v !== "__new") { const l = V.D.lists[k] ||= opts(k); if (!l.includes(v)) l.push(v); return v; } return ""; };

/* ---------- Position Sizer, Rules, Data ---------- */
function sizeTab() {
  return `<div class="card">${heading("🧮 Interactive Position Sizing Calculator", "Calculate exact quantity based on Risk % on Capital OR Fixed Portfolio Allocation.")}</div><div class="lr p"><div class="card" style="display:grid;gap:12px"><label>Total Account Capital (₹)${stp('data-z="cap"', sizer.cap ?? Math.round(V.cap), 1000)}</label><label>Ticker<input id="zs" list="l-sym" value="${h(plan.sym)}" autocomplete="off"></label><label>Entry Price (₹)${stp('data-z="e"', plan.e, 1)}</label><label>Stop Loss Price (₹)${stp('data-z="sl"', plan.sl, 1)}</label><div class="g2"><label>Risk on Capital %${stp('data-z="risk"', sizer.risk, .05)}</label><label>Target Allocation %${stp('data-z="alloc"', sizer.alloc, .5)}</label></div></div><div id="zout"></div></div>`;
}
function sizeOut() {
  const el = $("#zout"), cap = sizer.cap ?? V.cap, { e, sl } = plan; if (!el) return; if (!(e > 0) || !(sl > 0) || !(cap > 0)) return el.innerHTML = `<div class="card"><p class="cd">Enter capital, entry and stop loss.</p></div>`; if (sl >= e) return el.innerHTML = `<div class="box r">The stop loss must be below the entry price.</div>`;
  const r = e - sl, a = Math.floor(cap * sizer.risk / 100 / r + 1e-9), b = Math.floor(cap * sizer.alloc / 100 / e + 1e-9), btn = q => `<div style="margin-top:10px"><button data-buy="${q}"${q ? "" : " disabled"}>Log this trade</button></div>`;
  el.innerHTML = `<div class="cg"><div class="t"><b>METHOD 1: RISK ON CAPITAL</b><span>Max Risk Amount: <b>${rs(cap * sizer.risk / 100, 2)}</b> | SL Distance: <b>${pc(100 * r / e, 2, false)}</b></span></div><div class="q">BUY QTY:<strong>${nf(a)}</strong></div>Capital Allocated: <b>${rs(a * e)} (${pc(100 * a * e / cap, 2, false)})</b>${a * e > cap ? " This is more than your capital." : ""}${btn(a)}</div><div class="cg b"><div class="t"><b>METHOD 2: FIXED ALLOCATION</b><span>Allocated Capital: <b>${rs(cap * sizer.alloc / 100)}</b></span></div><div class="q">BUY QTY:<strong>${nf(b)}</strong></div>Actual Risk on Total Capital: <b>${pc(100 * b * r / cap, 2, false)} (${rs(b * r, 2)})</b>${btn(b)}</div>`;
}
function rulesTab() {
  const c = (r, i) => `<div class="card rl" style="order:${i};--c:var(--${i === 1 ? "blue" : "up"})"><div class="rh"><span>${h(r.t)}</span><button data-rule="${i}">Edit</button></div>${r.items.map(x => `<div class="ri">${h(x)}</div>`).join("")}</div>`, R = V.D.rules, two = l => `<div class="rc">${[0, 1].map(k => `<div>${l.filter((_, j) => j % 2 === k).join("")}</div>`).join("")}</div>`;
  return `<div class="card">${heading("📖 Rules & Execution Playbook", "Core trading system rules and trade management principles", `<div class="tl" style="margin:0"><input type="search" id="rq" placeholder="Find a rule" aria-label="Find a rule"><button data-rule="-1">Add section</button></div>`)}</div>${two(R.slice(0, 2).map(c))}${R.length > 2 ? `<h2 class="ct" style="margin:10px 0 14px">📋 Additional Playbook & Rules</h2>${two(R.slice(2).map((r, i) => c(r, i + 2)))}` : ""}`;
}
function dataTab() {
  const c = Store.conf, L = V.D.limits;
  return `<div class="card set">${heading("🗄️ Journal Database", c ? "Your private GitHub repository" : "Saved only in this browser")}${c ? `<p>Trades are saved to <a href="https://github.com/${h(c.owner)}/${h(c.repo)}" target="_blank" rel="noopener">${h(c.owner)}/${h(c.repo)}</a>. Every change stays in its history, so an older version can be restored. To use another device, open this page there and connect with an access key.</p><div class="acts2"><button data-refresh>Check for changes</button><button data-out>Disconnect this device</button></div>` : `<div class="box r"><b>Connect a private repository</b>Clearing browser data would delete this journal. Connecting keeps it safe and syncs your devices.</div>${connectForm()}`}</div>
  <div class="card set">${heading("💾 Backup", "The file holds all trades, capital, charges, notes and rules. Chart pictures stay in the repository.")}<div class="acts2"><button data-export>Download backup</button><button data-import>Import a journal file</button></div></div>
  <div class="card set">${heading("⚙️ Settings", "Used in the header, the ledger and the limits on Open Positions")}<form id="lim"><div class="g3"><label>Name on the header<input name="name" value="${h(V.D.name)}"></label><label>Capital at the very start (₹)<input name="start" type="number" step="any" min="0" value="${V.D.capital.start || ""}"></label><label>Max total open risk (%)<input name="risk" type="number" min="0.1" step="0.1" value="${L.risk}"></label><label>Max trades a day<input name="day" type="number" min="1" value="${L.day}"></label><label>Max trades a week<input name="week" type="number" min="1" value="${L.week}"></label><label>Max trades a month<input name="month" type="number" min="1" value="${L.month}"></label></div><button class="go">Save settings</button></form></div>`;
}
const connectForm = () => {
  const own = /^([\w-]+)\.github\.io$/.exec(location.hostname)?.[1] || "deepak95-cyber", u = `https://github.com/settings/personal-access-tokens/new?name=${encodeURIComponent("Breadth Board journal")}&contents=write&expires_in=365`;
  return `<ol><li><b>Create a private repository.</b> <a href="https://github.com/new?name=trading-journal-data&visibility=private" target="_blank" rel="noopener">Open GitHub's new repository page</a>, name it <b>trading-journal-data</b>, choose <b>Private</b> and create it.</li><li><b>Create an access key.</b> <a href="${h(u)}" target="_blank" rel="noopener">Open GitHub's access key page</a>. Under Repository access choose <b>Only select repositories</b> and pick trading-journal-data. Under Permissions, set <b>Contents</b> to <b>Read and write</b>. Generate it and copy the key.</li><li><b>Paste the key here.</b> It is kept in this browser and sent only to GitHub.</li></ol>
  <form id="conn"><label>GitHub user name<input name="owner" value="${h(own)}" autocomplete="off" spellcheck="false" required></label><label>Repository<input name="repo" value="trading-journal-data" autocomplete="off" spellcheck="false" required></label><label>Access key<input name="key" type="password" autocomplete="off" required></label><label class="ckb"><input name="keep" type="checkbox" checked> Stay connected on this device</label><p class="err" role="alert"></p><button class="go">Connect</button></form>`;
};
const welcome = () => `<div class="card set">${heading("🔐 Connect your journal", "This page is public, but your trades are not on it. They live in a private GitHub repository that only you can open.")}${connectForm()}</div><div class="card set">${heading("Try it first", "Import your journal file or start empty, in this browser only. You can connect a repository later and nothing is lost.")}<div class="acts2"><button data-import>Import a journal file</button><button data-empty>Start empty</button></div></div>`;
function sheet(title, inner, del = "") { const d = $("#dlg"); d.innerHTML = `<form><h3 id="dt" style="margin-bottom:14px">${title}</h3>${inner}<div class="acts2" style="margin-top:14px"><button class="go">Save</button><button type="button" data-close>Cancel</button>${del}</div></form>`; d.showModal(); return $("form", d); }
function editRule(i) { const r = V.D.rules[i] || { t: "", items: [] }, f = sheet(i < 0 ? "Add a section" : "Edit section", `<label>Title<input name="t" value="${h(r.t)}" required></label><label style="margin-top:12px">Rules, one on each line<textarea name="x" style="min-height:320px">${h(r.items.join("\n"))}</textarea></label>`, i < 0 ? "" : '<button type="button" class="del" data-delrule>Delete section</button>'); f.id = "rf"; f.dataset.i = i; }
function editNotes() { const l = notes(); sheet("Edit notes", `<p class="cd">Clear a note to remove it.</p>${[...l, { t: "", x: "" }].map(n => `<div data-note style="margin-bottom:14px;display:grid;gap:6px"><input placeholder="Title" aria-label="Title" value="${h(n.t)}"><textarea placeholder="Note" aria-label="Note">${h(n.x)}</textarea></div>`).join("")}`).id = "nf"; }

/* ---------- page ---------- */
const save = (name, text, type) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5e3); };
function csv() {
  const q = x => { x = x ?? ""; if (typeof x === "string" && /^[=+\-@\t]/.test(x)) x = "'" + x; return `"${String(x).replace(/"/g, '""')}"`; }, r = x => ok(x) ? Math.round(x * 100) / 100 : "", L = (a, i) => [a?.[i]?.p, a?.[i]?.q, a?.[i]?.d], ne = Math.max(3, ...V.T.map(t => t.exits?.length || 0)), na = Math.max(2, ...V.T.map(t => t.adds?.length || 0)), rep = (n, w) => Array.from({ length: n }, (_, i) => [`${w} ${i + 1} price`, `${w} ${i + 1} qty`, `${w} ${i + 1} date`]).flat();
  const rows = [["No", "Date", "Stock", "Option", "Side", "Entry", "Stop loss", "Trailing stop", "Setup", "Base", "Qty", ...rep(na, "Pyramid"), ...rep(ne, "Exit"), "Average entry", "Average exit", "Open qty", "Status", "Move %", "R", "P/L", "% of capital", "Days", "Plan followed", "Exit reason", "Went well", "Went wrong", "Notes"],
    ...V.T.map(t => [t.n, t.date, t.sym, t.opt, t.side, t.entry, t.sl, t.tsl, t.setup, t.base, t.qty0, ...Array.from({ length: na }, (_, i) => L(t.adds, i)).flat(), ...Array.from({ length: ne }, (_, i) => L(t.exits, i)).flat(), r(t.av), r(t.out), t.open, t.status, r(t.move), r(t.R), r(t.pl), r(t.pf), t.days, t.plan, t.trig, t.prof, t.grow, t.note])];
  save(`trades-${today()}.csv`, "\ufeff" + rows.map(x => x.map(q).join(",")).join("\r\n"), "text/csv");
}
function header() {
  const s = Store.conf ? Store.state : "local", y = today().slice(0, 4), p = V && Store.data ? period(y) : null, [t, c] = { ok: ["Saved to GitHub", "up"], wait: ["Saving…", "amb"], bad: [Store.dirty ? "Not saved. Try again" : "Offline. Try again", "dn"], local: ["Only in this browser", "amb"] }[s];
  $("#head").innerHTML = p ? `<span>Capital: <b>${rs(V.cap)}</b></span><span>YTD P/L: <b class="${col(p.net)}">${prs(p.net)} (${pc(p.ret)})</b></span>${phase ? `<span class="pill" style="--c:var(--${phase.up ? "up" : "dn"})" title="${h(phase.why)}">${phase.up ? "🟢" : "🔴"} Market Phase: ${phase.up ? "GREEN" : "RED"}${h(phase.note)}</span>` : ""}<button class="pill" id="sync" style="--c:var(--${c})" title="${h(Store.error || (Store.saved ? "Last saved " + new Date(Store.saved).toLocaleString("en-IN") : ""))}">${t}</button>` : "";
  $("#who").textContent = (Store.data?.name ? Store.data.name + " • " : "") + "Performance Hub"; if (Store.error && header.last !== Store.error) toast(Store.error); header.last = Store.error;
}
function render(what) {
  const D = Store.data; $("#jt").hidden = !D; if (!D) { V = null; header(); $('.side a[href$="#log"] small')?.remove(); $("#main").innerHTML = welcome(); return; }
  if (what === "status") return header();
  D.capital = { start: 0, flows: {}, charges: {}, ...D.capital }; D.limits = { ...EMPTY().limits, ...D.limits }; D.rules ||= []; D.trades ||= []; D.lists ||= {};
  work(); header(); const tab = TABS.some(t => "#" + t[0] === location.hash) ? location.hash.slice(1) : "dash", jt = $("#jt");
  jt.innerHTML = TABS.map(([k, n]) => `<a href="#${k}"${k === tab ? ' aria-current="page"' : ""}>${n}${k === "log" ? ` (${V.T.length})` : ""}</a>`).join(""); const lk = $('.side a[href$="#log"]'); if (lk) { $("small", lk)?.remove(); lk.insertAdjacentHTML("beforeend", `<small>${V.T.length}</small>`); }
  if (tab === "log" && what !== "tab" && $("#newform form")) return logOut();       // never wipe a trade that is being typed
  const y = scrollY; $("#main").innerHTML = { dash, open: openTab, plan: planTab, log: logTab, size: sizeTab, rules: rulesTab, data: dataTab }[tab](); if (what !== "tab") scrollTo(0, y);
  if (tab === "log") mount($("#newform"), N ||= blank(), true); ({ dash: curve, plan: planOut, log: logOut, size: sizeOut }[tab] || (() => {}))();
}
Store.onchange = w => { if (w !== "status" && $("#dlg").open) { work(); header(); return; } render(w); };
async function prices() {
  const j = u => fetch(u, { cache: "no-cache" }).then(r => { if (!r.ok) throw 0; return r.json(); }), [q, s] = await Promise.allSettled([j("data/quotes.json"), j("data/series.json")]);
  if (q.value) { Q = q.value; $("#l-sym").innerHTML = Object.keys(Q.q).map(x => `<option value="${h(x)}">`).join(""); }
  if (s.value) { const c = s.value.index.small.c.filter(ok), a = n => avg(c.slice(-n)), p = c.at(-1), g = 100 * (p / a(20) - 1); phase = { up: p > a(10) && p > a(20), why: `Nifty Smallcap 100 at ${nf(p)}, 10-day average ${nf(a(10))}, 20-day average ${nf(a(20))}`, note: g > 6 ? ` • Caution: Be Careful for Reversal (${pc(g)} vs 20MA)` : g < -6 ? ` • Caution: Run RS Scans (${pc(g)} vs 20MA)` : "" }; }
  return !!q.value;
}

document.addEventListener("click", async e => {
  const td = e.target.closest("td[data-k]"); if (td) return cell(td);
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset, get = id => Store.data.trades.find(t => t.id === id), f = b.closest("form.tf");
  if (d.step) { const i = $("input", b.parentElement), s = +d.step, dec = (String(Math.abs(s)).split(".")[1] || "").length, cur = String(i.value).split(".")[1]?.length || 0; i.value = Math.max(0, (+i.value || 0) + s).toFixed(Math.max(dec, cur)); i.dispatchEvent(new Event("input", { bubbles: true })); }
  else if ("add" in d) logNew();
  else if (b.id === "sync") { if (Store.conf) Store.retry(); else location.hash = "data"; }
  else if (d.edit) edit(get(d.edit));
  else if (d.year) { year = d.year; render(); }
  else if ("prices" in d) { const y = await prices(); render(); toast(y ? `Prices of ${dd(Q.date)}` : "Prices could not be loaded"); }
  else if ("notes" in d) editNotes();
  else if (d.load) { const t = get(d.load); plan = { sym: t.sym, e: t.entry, sl: t.sl }; render(); }
  else if ("tosize" in d) location.hash = "size";
  else if (d.buy) logNew({ sym: plan.sym, entry: plan.e, sl: plan.sl, qty: +d.buy });
  else if ("csv" in d) csv();
  else if (d.rule) editRule(+d.rule);
  else if ("close" in d) close();
  else if ("clear" in d) { N = blank(); mount($("#newform"), N, true); }
  else if (d.more) { gather(f); const k = d.more, box = $(`[data-legs=${k}]`, f), n = $$("[data-leg]", box).length; box.innerHTML = legs(f._t, k, k === "adds" ? "Pyramid" : "Exit", n + 1); }
  else if ("unflag" in d) { f._t.flag = ""; $("[data-flagbox]", f).remove(); toast("Press Save changes to keep this."); }
  else if ("del" in d) { const t = f._t; if (confirm(`Delete the ${t.sym} trade of ${dd(t.date)}?`)) { f._t = null; close(); Store.change(D => D.trades = D.trades.filter(x => x.id !== t.id), `Delete ${t.sym}`); toast("Trade deleted"); } }
  else if ("delrule" in d) { const i = +$("#rf").dataset.i; if (confirm("Delete this section and its rules?")) { close(); Store.change(D => D.rules.splice(i, 1), "Update rules"); } }
  else if ("import" in d) $("#file").click();
  else if ("empty" in d) { Store.replace(EMPTY(), "Start journal"); location.hash = "data"; }
  else if ("export" in d) save(`trading-journal-${today()}.json`, JSON.stringify(Store.data, null, 1), "application/json");
  else if ("refresh" in d) { await Store.refresh(); toast(Store.error || "Up to date"); }
  else if ("out" in d && confirm(Store.dirty ? "Some changes have not reached GitHub and will be lost. Disconnect anyway?" : "Remove the journal and access key from this browser? Your trades stay in the repository.")) { Store.clear(); N = null; render("tab"); }
});
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches?.("td[data-k]")) { e.preventDefault(); cell(e.target); } });
document.addEventListener("input", e => {
  const t = e.target, n = t.value === "" ? null : +t.value, f = t.closest("form.tf");
  if (f && t.type !== "file") { if (t.value === "__new") return; gather(f); live(f); if (t.name === "sym") { const c = quote(f._t.sym); f.elements.cmp.placeholder = c ? "Automatic: " + c[0] : "Automatic"; } }
  else if (t.dataset.f) { flt[t.dataset.f] = t.value; logOut(); }
  else if (t.id === "zs") plan.sym = t.value.trim().toUpperCase();
  else if (t.id === "pe" || t.id === "px") { plan[t.id === "pe" ? "e" : "sl"] = n; plan.sym = ""; plan.touched = true; $("#psy").textContent = ""; planOut(); }
  else if (t.dataset.z) { const k = t.dataset.z; if (k === "e" || k === "sl") { plan[k] = n; plan.touched = true; } else sizer[k] = n; sizeOut(); }
  else if (t.id === "rq") { const q = t.value.trim().toLowerCase(); $$(".rl").forEach(r => { let any = !q || $(".rh span", r).textContent.toLowerCase().includes(q); const all = any; $$(".ri", r).forEach(l => { const m = all || l.textContent.toLowerCase().includes(q); l.hidden = !m; any ||= m; }); r.hidden = !any; }); }
});
document.addEventListener("change", async e => {
  const t = e.target, d = t.dataset, n = t.value === "" ? 0 : +t.value, f = t.closest("form.tf");
  if (f && t.tagName === "SELECT" && t.value === "__new") { const v = ask(t.name); if (v) t.add(new Option(v, v), t.options.length - 1); t.value = v; gather(f); live(f); }
  else if (d.flow) Store.change(D => D.capital.flows[d.flow] = n, "Update capital"); else if (d.charge) Store.change(D => D.capital.charges[d.charge] = n, "Update charges");
  else if (t.id === "file" && t.files[0]) {
    const x = t.files[0]; let j; try { j = JSON.parse(await x.text()); } catch {} t.value = "";
    if (!j || !Array.isArray(j.trades) || !j.trades.every(x => x && typeof x.id === "string" && /^[\w-]+$/.test(x.id) && typeof x.sym === "string")) return toast("That is not a journal file. Choose the .json file from this journal.");
    if (Store.data?.trades.length && !confirm(`Replace the ${Store.data.trades.length} trades here with the ${j.trades.length} in this file?`)) return;
    Store.replace({ ...EMPTY(), ...j }, "Import journal"); location.hash = "dash"; toast(`${j.trades.length} trades imported`);
  }
});
document.addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target;
  if (f.classList.contains("tf")) {
    const t = gather(f), isNew = f._new, pic = f.elements.shot?.files?.[0]; if (live(f, true).length) { $(".msg", f).scrollIntoView({ block: "center" }); return; }
    if (isNew) { N = blank(); mount($("#newform"), N, true); } else { f._t = null; close(); }
    const p = Store.change(D => { const i = D.trades.findIndex(x => x.id === t.id); if (i < 0) D.trades.push(t); else D.trades[i] = t; }, `${isNew ? "Add" : "Update"} ${t.sym}`); toast(isNew ? `${t.sym} logged` : "Trade saved"); if (pic) { await p; addShot(t.id, pic); }
  } else if (f.id === "rf") { const i = +f.dataset.i, r = { t: f.t.value.trim(), items: f.x.value.split("\n").map(x => x.trim()).filter(Boolean) }; close(); Store.change(D => i < 0 ? D.rules.push(r) : D.rules[i] = r, "Update rules"); }
  else if (f.id === "nf") { const l = $$("[data-note]", f).map(x => ({ t: $("input", x).value.trim(), x: $("textarea", x).value.trim() })).filter(n => n.t || n.x); close(); Store.change(D => D.notes = l, "Update notes"); }
  else if (f.id === "lim") { const v = Object.fromEntries(new FormData(f)), L = Object.fromEntries(["day", "week", "month", "risk"].map(k => [k, +v[k]])); if (Object.values(L).some(x => !(x > 0))) return toast("Limits must be above zero."); Store.change(D => { D.limits = L; D.name = v.name.trim(); D.capital.start = +v.start || 0; }, "Update settings"); toast("Settings saved"); }
  else if (f.id === "conn") {
    const b = $("button.go", f), er = $(".err", f), v = new FormData(f); b.disabled = true; b.textContent = "Connecting…"; er.textContent = "";
    try { if (await Store.connect({ owner: v.get("owner").trim(), repo: v.get("repo").trim(), key: v.get("key").trim() }, !!v.get("keep"), (a, m) => confirm(`The repository already holds a journal with ${a} trades. Use it and drop the ${m} trades in this browser?`))) { if (!Store.data) await Store.replace(EMPTY(), "Start journal"); toast("Connected"); render("tab"); return; } }
    catch (x) { er.textContent = x.message; }
    if (b.isConnected) { b.disabled = false; b.textContent = "Connect"; }
  }
});
$("#dlg").addEventListener("cancel", e => { const f = $("form.tf", e.target); if (e.target.id !== "dlg" || !f || !f._t) return; if (JSON.stringify(gather(f)) !== f._was && !confirm("Close without saving this trade?")) e.preventDefault(); });
$("#dlg").addEventListener("close", () => render());
addEventListener("hashchange", () => render("tab")); let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(curve, 150); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("#dlg").open && Store.conf) Store.dirty ? Store.retry() : Store.refresh(); });
addEventListener("beforeunload", e => { if (Store.conf && Store.dirty) e.preventDefault(); });
(async () => { render("tab"); await prices(); if (!$("#dlg").open) render(); if (Store.conf) Store.dirty ? Store.retry() : Store.refresh(); })();
