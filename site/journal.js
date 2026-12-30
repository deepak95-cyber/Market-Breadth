"use strict";
const $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)];
const h = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ok = x => typeof x === "number" && isFinite(x), sum = a => a.reduce((x, y) => x + y, 0), avg = a => a.length ? sum(a) / a.length : null;
const nf = (x, d = 0) => ok(x) ? Math.abs(x).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }) : "–";
const rs = (x, d = 0) => ok(x) ? (x < -(.5 / 10 ** d) ? "−" : "") + "₹" + nf(x, d) : "–";
const sg = (x, f) => ok(x) ? (x > 0 ? "+" : "") + f : "–", prs = x => sg(x, rs(x));
const pc = (x, d = 2, sign = true) => ok(x) ? (x < -(.5 / 10 ** d) ? "−" : sign && x > 0 ? "+" : "") + nf(x, d) + "%" : "–";
const rr = x => ok(x) ? (x < 0 ? "−" : "") + nf(x, 1) + "R" : "–", col = x => ok(x) && x ? (x > 0 ? "up" : "dn") : "";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dd = s => s ? `${+s.slice(8)} ${MON[+s.slice(5, 7) - 1]}${s.slice(0, 4) === today().slice(0, 4) ? "" : " " + s.slice(2, 4)}` : "–", mm = m => `${MON[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
const today = () => new Date(Date.now() + 330 * 6e4).toISOString().slice(0, 10);       // date in India
const gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const TINY = .5;      // a stop closer than this % makes the R multiple meaningless
const EMPTY = () => ({ v: 1, trades: [], capital: { start: 0, flows: {}, charges: {} }, limits: { day: 4, week: 15, month: 45, risk: 3 }, lists: {}, rules: [], obs: "" });
const TABS = [["dash", "Dashboard"], ["open", "Open positions"], ["plan", "Trade planner"], ["log", "Trade log"], ["size", "Position sizer"], ["rules", "Rules"], ["data", "Data"]];
let Q = { q: {}, renamed: {}, date: null }, phase = null, year = "all", unit = "pct", flt = { q: "", st: "", setup: "", m: "" }, plan = { sym: "", e: null, sl: null }, sizer = { risk: .4, alloc: 10 }, toastT;
const toast = m => { const t = $("#toast"); t.textContent = m; t.style.display = "block"; clearTimeout(toastT); toastT = setTimeout(() => t.style.display = "none", 3500); };
const quote = s => Q.q[s] || Q.q[Q.renamed[s]];

/* ---------- calculations (same definitions as the original sheet) ---------- */
function calc(t) {
  const s = t.side === "S" ? -1 : 1, adds = t.adds || [], ex = t.exits || [];
  const qty = (t.qty || 0) + sum(adds.map(a => a.q || 0)), cost = (t.entry || 0) * (t.qty || 0) + sum(adds.map(a => (a.p || 0) * (a.q || 0))), av = qty ? cost / qty : null;
  const sold = sum(ex.map(e => e.q || 0)), got = sum(ex.map(e => (e.p || 0) * (e.q || 0))), open = qty - sold;
  const k = t.opt ? null : quote(t.sym), cmp = k ? k[0] : t.cmp || null, px = open > 0 ? cmp ?? av : 0;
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
  if (t.sym && !t.opt && Q.date && !c.known && c.open > 0) w.push("The board has no price for this symbol. Check the spelling, or enter a current price below.");
  return [e, w];
}
let V;                                     // everything the page shows, worked out once per change
function work() {
  const D = Store.data, T = D.trades.map(calc).sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.no || 1e9) - (b.no || 1e9) || (a.id < b.id ? -1 : 1));
  T.forEach((t, i) => t.n = i + 1);
  const C = D.capital, seen = [...T.map(t => t.month), ...Object.keys(C.flows).filter(k => C.flows[k]), ...Object.keys(C.charges).filter(k => C.charges[k])].filter(Boolean).sort(), months = [];
  if (seen.length) for (let m = seen[0], last = [seen.at(-1), today().slice(0, 7)].sort()[1]; m <= last;) { months.push(m); const [y, k] = m.split("-").map(Number); m = k === 12 ? `${y + 1}-01` : `${y}-${String(k + 1).padStart(2, "0")}`; }
  let cap = C.start || 0; const M = [], curve = []; let idx = 1;
  for (const m of months) {
    const l = T.filter(t => t.month === m), add = C.flows[m] || 0, start = cap + add, pl = sum(l.map(t => t.pl)), ch = C.charges[m] || 0, i0 = idx; let run = 0;
    l.forEach((t, i) => { t.pf = start > 0 ? 100 * t.pl / start : null; t.alloc = start > 0 ? 100 * t.cost / start : null; run += t.pl; idx = i0 * (1 + (start > 0 ? (run - (i === l.length - 1 ? ch : 0)) / start : 0)); curve.push({ t, idx }); });
    if (!l.length && start > 0) idx = i0 * (1 - ch / start);
    cap = start + pl - ch; M.push({ m, add, start, pl, ch, net: start > 0 ? 100 * (pl - ch) / start : null, end: cap, n: l.length, win: l.filter(t => t.pl > 0).length, i0, idx });
  }
  if (!M.length) cap = C.start || 0;
  V = { D, T, M, curve, cap, open: T.filter(t => t.open > 0) };
}
const closed = l => l.filter(t => t.open <= 0);
function stats(l) {
  const c = closed(l), w = c.filter(t => t.pl > 0), x = c.filter(t => t.pl < 0), r = c.filter(t => ok(t.R) && !t.tiny);
  return { n: c.length, w: w.length, x: x.length, win: c.length ? 100 * w.length / c.length : null, up: avg(w.map(t => t.move)), dn: avg(x.map(t => t.move)), R: avg(r.map(t => t.R)), pl: sum(c.map(t => t.pl)), days: avg(c.map(t => t.days)), alloc: avg(l.map(t => t.alloc).filter(ok)) };
}
const kp = a => `<div class="kp">${a.map(([k, v, s, c]) => `<div>${k}<b class="${c || ""}">${v}</b>${s || ""}</div>`).join("")}</div>`;
const table = (head, rows, none) => rows.length ? `<div class="scroll"><table><thead><tr>${head.map(x => `<th class="${x[1] || ""}">${x[0]}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>` : `<p>${none}</p>`;
const link = t => `<td class="name"><button data-edit="${h(t.id)}">${h(t.sym)}</button></td>`;

/* ---------- sections ---------- */
function dash() {
  const yrs = [...new Set(V.M.map(m => m.m.slice(0, 4)))]; if (year !== "all" && !yrs.includes(year)) year = "all";
  const inY = m => year === "all" || m.startsWith(year), T = V.T.filter(t => inY(t.month)), M = V.M.filter(m => inY(m.m)), s = stats(T), c = closed(T);
  if (!V.T.length) return `<section><h2>No trades yet</h2><p>Add your first trade, or import a journal file from the Data tab.</p><button class="go" data-add>Add trade</button></section>`;
  const base = M[0]?.i0 || 1, last = M.at(-1)?.idx || 1, ret = 100 * (last / base - 1), peak = Math.max(base, ...V.curve.filter(p => inY(p.t.month)).map(p => p.idx)), ddn = 100 * (last / peak - 1);
  const by = (a, f) => a.length ? a.reduce((x, y) => f(y) > f(x) ? y : x) : null, best = by(c, t => t.move), worst = by(c, t => -t.move), l10 = stats(c.slice(-10));
  const yes = stats(T.filter(t => t.plan === true)), no = stats(T.filter(t => t.plan === false)), fees = sum(M.map(m => m.ch));
  const group = (k, l = T) => { const g = {}; l.forEach(t => (t[k] || "").split(",").map(x => x.trim()).filter(Boolean).forEach(x => (g[x] = g[x] || []).push(t))); return Object.entries(g).map(([n, a]) => ({ a, ...stats(a), n })).sort((a, b) => b.a.length - a.a.length); };
  const mini = (title, k) => { const g = group(k); return `<div><h3>${title}</h3>${table([["", "name"], ["Trades"], ["P/L"]], g.map(x => `<tr><td class="name">${h(x.n)}</td><td>${x.a.length}</td><td class="${col(x.pl)}">${prs(x.pl)}</td></tr>`), "Nothing tagged yet.")}</div>`; };
  return `<section>${yrs.length > 1 ? `<div class="row"><div class="seg" role="group" aria-label="Year">${["all", ...yrs].map(y => `<button data-year="${y}" aria-pressed="${y === year}">${y === "all" ? "All years" : y}</button>`).join("")}</div></div>` : ""}
  ${kp([["Closed trades", s.n, `${s.w} won, ${s.x} lost`], ["Win rate", pc(s.win, 1, false), "Your target: above 40%"], ["Average win", pc(s.up, 1), best && best.pl > 0 ? `Best: ${h(best.sym)} ${pc(best.move, 1)}` : "", "up"], ["Average loss", pc(s.dn, 1), worst && worst.pl < 0 ? `Worst: ${h(worst.sym)} ${pc(worst.move, 1)}` : "", "dn"], ["Average R", rr(s.R), "Reward against planned risk"], ["Drawdown", pc(ddn, 2), "From the highest point"]])}
  <div class="hd"><h2>Growth</h2><div class="seg" role="group" aria-label="Unit"><button data-unit="pct" aria-pressed="${unit === "pct"}">%</button><button data-unit="rs" aria-pressed="${unit === "rs"}">₹</button></div></div><p>${unit === "pct" ? `Return after each trade, compounded month by month so added capital does not count as profit: ${pc(ret, 1)}${fees ? " after charges" : " before charges"}.` : `Running profit and loss in rupees: ${prs(sum(T.map(t => t.pl)) - (fees || 0))}${fees ? " after charges" : " before charges"}.`}</p><div class="ch" id="curve"></div></section>
  <section><h2>Month by month</h2><p>A trade belongs to the month you entered it, as in your sheet. Type capital added (negative if withdrawn) and the actual charges from your broker statement; everything else follows.</p>
  ${table([["Month", "name"], ["Added ₹"], ["Starting"], ["Trades"], ["Won"], ["P/L"], ["Charges ₹"], ["Net"], ["Final"]], M.map(m => `<tr><td class="name">${mm(m.m)}</td><td><input type="number" step="any" data-flow="${m.m}" value="${m.add || ""}" placeholder="0" aria-label="Capital added in ${mm(m.m)}"></td><td>${rs(m.start)}</td><td>${m.n}</td><td>${m.n ? m.win : "–"}</td><td class="${col(m.pl)}">${prs(m.pl)}</td><td><input type="number" step="any" min="0" data-charge="${m.m}" value="${m.ch || ""}" placeholder="0" aria-label="Charges in ${mm(m.m)}"></td><td class="${col(m.net)}">${pc(m.net)}</td><td>${rs(m.end)}</td></tr>`))}
  <div class="row" style="margin-top:14px"><label>Capital at the very start (₹)<input type="number" step="any" id="cap0" value="${V.D.capital.start || ""}"></label></div></section>
  <section><h2>By setup</h2>${(g => { const mx = Math.max(...g.map(x => Math.abs(x.pl)), 1); return table([["Setup", "name"], ["Trades"], ["Win rate"], ["Average win"], ["Average loss"], ["P/L"]], g.map(x => `<tr><td class="name">${h(x.n)}</td><td>${x.a.length}</td><td>${pc(x.win, 0, false)}</td><td>${pc(x.up, 1)}</td><td>${pc(x.dn, 1)}</td><td class="${col(x.pl)}"><span class="mb"><i style="width:${100 * Math.abs(x.pl) / mx}%${x.pl < 0 ? ";background:var(--dn)" : ""}"></i></span>${prs(x.pl)}</td></tr>`), "No setups recorded."); })(group("setup"))}</section>
  <section><h2>Your process</h2><div class="two"><div><h3>Did you follow the plan?</h3>${table([["", "name"], ["Trades"], ["Win rate"], ["Average R"], ["P/L"]], [["Followed", yes], ["Not followed", no], ["Last 10 closed", l10]].map(([n, x]) => `<tr><td class="name">${n}</td><td>${x.n}</td><td>${pc(x.win, 0, false)}</td><td>${rr(x.R)}</td><td class="${col(x.pl)}">${prs(x.pl)}</td></tr>`))}<p>Average holding ${nf(s.days, 1)} days. Average position ${pc(s.alloc, 1, false)} of capital.</p></div>
  <div><h3>Notes to yourself</h3><textarea id="obs" aria-label="Notes to yourself" style="min-height:150px">${h(V.D.obs)}</textarea><div class="row" style="margin-top:8px"><button data-obs>Save notes</button></div></div>${mini("What went wrong", "grow")}${mini("What went well", "prof")}${mini("Why you sold", "trig")}</div></section>`;
}
function streak() { let n = 0; for (const t of closed(V.T).filter(t => t.pl).sort((a, b) => a.end < b.end ? -1 : a.end > b.end ? 1 : a.n - b.n).reverse()) { if (t.pl < 0) n++; else break; } return n; }
function bandText(t) {
  if (!t.known || !Q.bands) return "–"; const seen = Store.memo("bands") || {}, s = seen[t.sym], now = t.band;
  if (!s || s.b !== now) { seen[t.sym] = { b: now, was: s ? s.b : undefined, on: Q.date }; Store.memo("bands", seen); }
  const w = (seen[t.sym] || {}).was, f = b => b ? b + "%" : "None"; return w !== undefined && w !== now ? `${f(w)} → <b>${f(now)}</b>` : f(now);
}
function openTab() {
  const O = V.open, inv = sum(O.map(t => t.av * t.open)), heat = sum(O.map(t => t.heat)), un = sum(O.map(t => t.un)), L = V.D.limits, hp = V.cap > 0 ? 100 * heat / V.cap : 0, n = streak(), nd = today();
  const mon = new Date(nd); mon.setUTCDate(mon.getUTCDate() - (mon.getUTCDay() + 6) % 7); const wk = mon.toISOString().slice(0, 10);
  const cnt = [["Today", V.T.filter(t => t.date === nd).length, L.day], ["This week", V.T.filter(t => t.date >= wk && t.date <= nd).length, L.week], ["This month", V.T.filter(t => t.month === nd.slice(0, 7)).length, L.month]], over = cnt.some(c => c[1] > c[2]), bare = O.filter(t => t.noStop);
  return `<section>${n >= 5 ? `<div class="note bad"><b>${n} losses in a row</b>Your rule: stop opening trades for at least two trading days and review the market before the next entry.</div>` : n >= 3 ? `<div class="note bad"><b>${n} losses in a row</b>Your rule: halve the size of new entries until a trade works.</div>` : ""}
  ${kp([["Open positions", O.length, ""], ["Invested", rs(inv), V.cap > 0 ? pc(100 * inv / V.cap, 1, false) + " of capital" : ""], ["Open risk", rs(heat), pc(hp, 2, false) + " of capital"], ["Unrealised P/L", prs(un), Q.date ? "At the close of " + dd(Q.date) : "", col(un)], ["Risk limit", bare.length ? "Unknown" : hp > L.risk ? "Over" : "Within", bare.length ? `${bare.length} without a stop loss` : `Your cap: ${L.risk}%`, bare.length || hp > L.risk ? "dn" : "up"]])}
  <h2>Open positions</h2><p>Prices are the board's closing prices, updated after the market closes. Click a stock to add an exit or move the stop.</p>
  ${table([["Stock", "name"], ["Bought"], ["Open"], ["Average"], ["Close"], ["Day"], ["Stop"], ["Trailing"], ["Value"], ["Open risk"], ["% of capital"], ["P/L"], ["Circuit limit"]], O.map(t => `<tr>${link(t)}<td>${nf(t.qty)}</td><td>${nf(t.open)}</td><td>${nf(t.av, 2)}</td><td>${nf(t.cmp, 2)}</td><td class="${col(t.chg)}">${pc(t.chg)}</td><td>${nf(t.sl, 2)}</td><td>${t.tsl ? nf(t.tsl, 2) : "–"}</td><td>${rs(t.av * t.open)}</td><td>${t.noStop ? "No stop" : rs(t.heat)}</td><td>${V.cap > 0 ? pc(100 * t.heat / V.cap, 2, false) : "–"}</td><td class="${col(t.un)}">${prs(t.un)}</td><td>${bandText(t)}</td></tr>`), "You have no open positions.")}</section>
  <section><h2>Trading pace</h2><p>${over ? "You are over your own limit. Slow down before the next entry." : "Within your limits."} Change the limits in the Data tab.</p>${kp(cnt.map(([k, v, m]) => [k, `${v} of ${m}`, "new trades", v > m ? "dn" : ""]))}</section>`;
}
const STEP = { 10: "Watch momentum", 15: "Move stop to breakeven (2R)", 20: "Sell 1/3 or 1/2 (4R)", 25: "Trail with the 10 EMA", 30: "Book 75% of profits", 40: "Runner, major exit", 50: "Final exit or consolidation zone" };
function planTab() {
  const O = V.open.filter(t => t.slp > 0);
  return `<section><div class="two"><div><h2>Where open trades stand</h2><p>Position of the latest close between your stop and 6R.</p>${O.map(t => {
    const r = Math.abs(t.entry - t.sl), at = k => t.entry + t.s * r * k, x = ok(t.cmp) ? t.s * (t.cmp - t.entry) / r : null, pos = k => Math.max(0, Math.min(100, 100 * (k + 1) / 7));
    const say = x === null ? "No price" : x >= 6 ? "Past 6R: exit zone for the last part" : x >= 4 ? "Past 4R: book 1/3 or 1/2" : x >= 2 ? "Past 2R: move stop to breakeven" : x >= 0 ? "In profit, building" : x <= -1 ? "Stop loss hit: book the small loss" : "Below entry";
    return `<div class="rz"><div class="hd"><h3 style="margin:0">${h(t.sym)}</h3><button data-load="${h(t.id)}">Use in targets</button></div><p>${say}. Entry ${nf(t.entry, 2)}, close ${nf(t.cmp, 2)}, <b class="${col(x)}">${rr(x)}</b></p><div class="scale"><i style="width:${x === null ? 0 : pos(x)}%;background:var(${x < 0 ? "--dn" : "--up"})"></i>${[-1, 0, 2, 4, 6].map(k => `<u style="left:${pos(k)}%"></u>`).join("")}${[-1, 2, 4, 6].map(k => `<s style="left:${pos(k)}%">${k === -1 ? "SL" : k + "R"} ${nf(at(k), at(k) > 999 ? 0 : 1)}</s>`).join("")}${x === null ? "" : `<em style="left:${pos(x)}%"></em>`}</div></div>`;
  }).join("") || "<p>No open trades with a stop loss.</p>"}</div>
  <div><h2>Targets</h2><p>Enter a price and stop to see the reward at each level.</p><div class="row"><label>Stock<input id="ps" list="l-sym" value="${h(plan.sym)}" autocomplete="off" style="width:140px"></label><label>Entry ₹<input id="pe" type="number" step="any" value="${plan.e ?? ""}" style="width:120px"></label><label>Stop loss ₹<input id="px" type="number" step="any" value="${plan.sl ?? ""}" style="width:120px"></label></div><div id="pout"></div></div></div></section>`;
}
function planOut() {
  const { e, sl } = plan, el = $("#pout"); if (!el) return;
  if (!(e > 0) || !(sl > 0)) return el.innerHTML = ""; if (sl >= e) return el.innerHTML = `<p class="err">The stop loss must be below the entry price.</p>`;
  const r = e - sl;
  el.innerHTML = `<p>Risk is ₹${nf(r, 2)} a share, ${pc(100 * r / e, 2, false)} of the price.</p>${table([["Gain", "name"], ["Price"], ["Reward"], ["R"], ["Your plan", "l"]], [5, 8, 10, 15, 20, 25, 30, 40, 50].map(k => `<tr><td class="name">${k}%</td><td>${nf(e * (1 + k / 100), 2)}</td><td>${nf(e * k / 100, 2)}</td><td>${rr(e * k / 100 / r)}</td><td class="l">${STEP[k] || ""}</td></tr>`))}<h3 style="margin-top:22px">Price at each R</h3>${table([1, 2, 3, 4, 5, 6].map(k => [k + "R"]), [`<tr>${[1, 2, 3, 4, 5, 6].map(k => `<td>${nf(e + k * r, 2)}</td>`).join("")}</tr>`])}<div class="row" style="margin-top:14px"><a href="#size">Work out the quantity</a></div>`;
}
function logTab() {
  const u = k => [...new Set(V.T.map(t => t[k]).filter(Boolean))].sort(), sel = (k, all, l, f = x => x) => `<select data-f="${k}" aria-label="${all}"><option value="">${all}</option>${l.map(x => `<option value="${h(x)}"${flt[k] === x ? " selected" : ""}>${h(f(x))}</option>`).join("")}</select>`;
  return `<section><div class="hd"><h2>Trade log</h2><button data-csv>Download CSV</button></div><div class="row" style="margin-top:14px"><input type="search" data-f="q" value="${h(flt.q)}" placeholder="Find a stock or note" aria-label="Find a stock or note">${sel("st", "All trades", ["Open", "Closed", "Won", "Lost", "To check"])}${sel("setup", "All setups", u("setup"))}${sel("m", "All months", u("month").reverse(), mm)}</div><div id="lout"></div></section>`;
}
const doubt = t => t.flag || check(t)[1].find(x => x.startsWith("A pyramid") || x.startsWith("A date"));
function logOut() {
  const q = flt.q.trim().toLowerCase(), l = V.T.filter(t => (!q || (t.sym + " " + t.note + " " + t.setup).toLowerCase().includes(q)) && (!flt.setup || t.setup === flt.setup) && (!flt.m || t.month === flt.m) && (!flt.st || { Open: t.open > 0, Closed: t.open <= 0, Won: t.open <= 0 && t.pl > 0, Lost: t.open <= 0 && t.pl < 0, "To check": !!doubt(t) || t.open < 0 }[flt.st])).reverse();
  $("#lout").innerHTML = `<p>${l.length} trade${l.length === 1 ? "" : "s"}, total <b class="${col(sum(l.map(t => t.pl)))}">${prs(sum(l.map(t => t.pl)))}</b>. Click a stock to edit it.</p>` + table([["Stock", "name"], ["No."], ["Entered"], ["Setup", "l"], ["Entry"], ["Stop"], ["Qty"], ["Exit"], ["Move"], ["R"], ["P/L"], ["Of capital"], ["Days"], ["Plan"], ["Status", "l"]], l.map(t => `<tr>${link(t)}<td>${t.n}</td><td>${dd(t.date)}</td><td class="l">${h(t.setup || "–")}</td><td>${nf(t.av, 2)}</td><td>${nf(t.sl, 2)}</td><td>${nf(t.qty)}</td><td>${nf(t.out, 2)}</td><td class="${col(t.move)}">${pc(t.move, 1)}</td><td>${t.tiny ? `<small title="The stop was under ${TINY}% away">n/a</small>` : rr(t.R)}</td><td class="${col(t.pl)}">${prs(t.pl)}</td><td>${pc(t.pf)}</td><td>${t.days ?? "–"}</td><td>${t.plan === true ? "Yes" : t.plan === false ? "No" : "–"}</td><td class="l"><span class="tagx ${t.open > 0 ? "o" : ""}">${t.status}</span>${doubt(t) ? ` <span class="tagx w">Check</span>` : ""}${t.shots?.length ? ` <span class="tagx">Chart</span>` : ""}</td></tr>`), "No trades match.");
}
function sizeTab() {
  return `<section><h2>Position sizer</h2><p>How many shares to buy, by the most you want to lose or by a fixed share of capital.</p><div class="two"><div class="g" style="align-content:start"><label>Capital ₹<input data-z="cap" type="number" step="any" value="${sizer.cap ?? Math.round(V.cap)}"></label><label>Stock<input id="zs" list="l-sym" value="${h(plan.sym)}" autocomplete="off"></label><label>Entry ₹<input data-z="e" type="number" step="any" value="${plan.e ?? ""}"></label><label>Stop loss ₹<input data-z="sl" type="number" step="any" value="${plan.sl ?? ""}"></label><label>Risk (% of capital)<input data-z="risk" type="number" step="0.05" value="${sizer.risk}"></label><label>Allocation (% of capital)<input data-z="alloc" type="number" step="0.5" value="${sizer.alloc}"></label></div><div id="zout"></div></div></section>`;
}
function sizeOut() {
  const el = $("#zout"), cap = sizer.cap ?? V.cap, { e, sl } = plan; if (!el) return;
  if (!(e > 0) || !(sl > 0) || !(cap > 0)) return el.innerHTML = "<p>Enter capital, entry and stop loss.</p>"; if (sl >= e) return el.innerHTML = `<p class="err">The stop loss must be below the entry price.</p>`;
  const r = e - sl, a = Math.floor(cap * sizer.risk / 100 / r + 1e-9), b = Math.floor(cap * sizer.alloc / 100 / e + 1e-9);
  const card = (t, q) => `<div class="big">${t}<strong>${nf(q)} shares</strong>Costs ${rs(q * e)} (${pc(100 * q * e / cap, 1, false)} of capital). Loses ${rs(q * r)} at the stop (${pc(100 * q * r / cap, 2, false)}).<div class="row" style="margin:12px 0 0"><button data-buy="${q}"${q ? "" : " disabled"}>Log this trade</button></div></div>`;
  el.innerHTML = card(`Risking ${sizer.risk}% of capital`, a) + card(`Putting in ${sizer.alloc}% of capital`, b) + `<p>The stop is ${pc(100 * r / e, 2, false)} below the entry.${a * e > cap ? " The first quantity costs more than your capital." : ""}</p>`;
}
function rulesTab() {
  return `<section><div class="hd"><h2>Rules and playbook</h2><button data-rule="-1">Add a section</button></div><div class="row" style="margin-top:14px"><input type="search" id="rq" placeholder="Find a rule" aria-label="Find a rule"></div>${V.D.rules.map((r, i) => `<details class="rl"${i < 2 ? " open" : ""}><summary>${h(r.t)}<small>${r.items.length}</small></summary><ul>${r.items.map(x => `<li>${h(x)}</li>`).join("")}</ul><div class="row"><button data-rule="${i}">Edit section</button></div></details>`).join("") || "<p>No rules yet.</p>"}</section>`;
}
function dataTab() {
  const c = Store.conf, L = V.D.limits;
  return `<section class="set"><h2>Where it is saved</h2>${c ? `<p>In your private repository <a href="https://github.com/${h(c.owner)}/${h(c.repo)}" target="_blank" rel="noopener">${h(c.owner)}/${h(c.repo)}</a>. Every change is kept in its history, so an older version can always be restored.</p><p>To use the journal on another device, open this page there and connect with an access key.</p><div class="row"><button data-refresh>Check for changes</button><button data-out>Disconnect this device</button></div>` : `<div class="note bad"><b>Only in this browser</b>Clearing browser data would delete the journal. Connect a private repository to keep it safe and use it on other devices.</div>${connectForm()}`}</section>
  <section class="set"><h2>Backup</h2><p>The file holds all trades, capital, charges, notes and rules. Chart pictures stay in the repository.</p><div class="row"><button data-export>Download backup</button><button data-import>Import a journal file</button></div></section>
  <section class="set"><h2>Limits</h2><form id="lim" style="margin:14px 0 0;max-width:none"><div class="g"><label>Trades a day<input name="day" type="number" min="1" value="${L.day}"></label><label>Trades a week<input name="week" type="number" min="1" value="${L.week}"></label><label>Trades a month<input name="month" type="number" min="1" value="${L.month}"></label><label>Open risk (% of capital)<input name="risk" type="number" min="0.1" step="0.1" value="${L.risk}"></label></div><div class="row"><button>Save limits</button></div></form></section>`;
}
const connectForm = () => {
  const own = /^([\w-]+)\.github\.io$/.exec(location.hostname)?.[1] || "deepak95-cyber", u = `https://github.com/settings/personal-access-tokens/new?name=${encodeURIComponent("Breadth Board journal")}&contents=write&expires_in=365`;
  return `<ol><li><b>Create a private repository.</b> <a href="https://github.com/new?name=trading-journal-data&visibility=private" target="_blank" rel="noopener">Open GitHub's new repository page</a>, name it <b>trading-journal-data</b>, choose <b>Private</b> and create it.</li><li><b>Create an access key.</b> <a href="${h(u)}" target="_blank" rel="noopener">Open GitHub's access key page</a>. Under Repository access choose <b>Only select repositories</b> and pick trading-journal-data. Under Permissions, set <b>Contents</b> to <b>Read and write</b>. Generate it and copy the key.</li><li><b>Paste the key here.</b> It is kept in this browser and sent only to GitHub.</li></ol>
  <form id="conn"><label>GitHub user name<input name="owner" value="${h(own)}" autocomplete="off" spellcheck="false" required></label><label>Repository<input name="repo" value="trading-journal-data" autocomplete="off" spellcheck="false" required></label><label>Access key<input name="key" type="password" autocomplete="off" required></label><label class="ckb"><input name="keep" type="checkbox" checked> Stay connected on this device</label><p class="err" role="alert"></p><button class="go">Connect</button></form>`;
};
const welcome = () => `<section class="set"><h2>Connect your journal</h2><p>This page is public, but your trades are not on it. They live in a private GitHub repository that only you can open. You set this up once; it takes a few minutes.</p>${connectForm()}</section>
<section class="set"><h2>Try it first</h2><p>Import your journal file, or start empty, and keep it in this browser only. You can connect a repository later and nothing is lost.</p><div class="row"><button data-import>Import a journal file</button><button data-empty>Start empty</button></div></section>`;

/* ---------- growth chart ---------- */
function curve() {
  const el = $("#curve"); if (!el) return;
  const all = V.curve.filter(p => year === "all" || p.t.month.startsWith(year)); if (!all.length) return;
  const base = V.M.find(m => m.m === all[0].t.month).i0, ch = m => V.D.capital.charges[m] || 0; let run = 0;
  const y = [0, ...all.map((p, i) => { if (unit === "pct") return 100 * (p.idx / base - 1); run += p.t.pl; if (i === all.length - 1 || all[i + 1].t.month !== p.t.month) run -= ch(p.t.month); return run; })];
  const W = el.clientWidth, H = 280, L = 54, R = 10, T = 12, B = 26, lo = Math.min(...y), hi = Math.max(...y), raw = (hi - lo || 1) / 4, p10 = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].map(k => k * p10).find(k => k >= raw), a = Math.floor(lo / st) * st, b = Math.ceil(hi / st) * st || st;
  const X = i => L + (W - L - R) * i / (y.length - 1), Y = v => T + (H - T - B) * (b - v) / (b - a), f = v => unit === "pct" ? nf(v, st < 1 ? 1 : 0) + "%" : nf(v / 1000, st < 1000 ? 1 : 0) + "k", ticks = []; for (let v = a; v <= b + st / 1e6; v += st) ticks.push(Math.round(v * 1e6) / 1e6);
  const pts = y.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" "); let marks = "", lx = -99;
  all.forEach((p, i) => { if ((!i || all[i - 1].t.month !== p.t.month) && X(i + 1) - lx > 34) { lx = X(i + 1); marks += `<text x="${lx}" y="${H - 7}">${MON[+p.t.month.slice(5) - 1]}</text>`; } });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Growth after each trade, ending at ${unit === "pct" ? pc(y.at(-1), 1) : prs(y.at(-1))}">${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--${v ? "line" : "mute"})" stroke-width="1"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v < 0 ? "−" : ""}${f(v)}</text>`).join("")}${marks}<polygon points="${X(0)},${Y(0)} ${pts} ${X(y.length - 1)},${Y(0)}" fill="var(--up)" opacity=".1"/><polyline points="${pts}" fill="none" stroke="var(--up)" stroke-width="2" stroke-linejoin="round"/><g id="cur" style="display:none"><line y1="${T}" y2="${H - B}" stroke="var(--mute)"/><circle r="5" fill="var(--up)" stroke="var(--bg)" stroke-width="2"/></g></svg><div class="tip"></div>`;
  const svg = $("svg", el), tip = $(".tip", el), cur = $("#cur", el);
  svg.onpointermove = ev => { const i = Math.max(1, Math.min(y.length - 1, Math.round((ev.clientX - svg.getBoundingClientRect().left - L) / (W - L - R) * (y.length - 1)))), t = all[i - 1].t;
    cur.style.display = ""; $("line", cur).setAttribute("x1", X(i)); $("line", cur).setAttribute("x2", X(i)); $("circle", cur).setAttribute("cx", X(i)); $("circle", cur).setAttribute("cy", Y(y[i]));
    tip.innerHTML = `<b>${h(t.sym)}</b>, ${dd(t.date)}<br>This trade ${prs(t.pl)}<br>Running ${unit === "pct" ? pc(y[i], 1) : prs(y[i])}`; tip.style.display = "block"; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, X(i) - tip.offsetWidth / 2)) + "px"; };
  svg.onpointerleave = () => { cur.style.display = tip.style.display = "none"; };
}

/* ---------- trade form ---------- */
let F = null, F0 = "";                               // the trade being edited
const val = (n, v, x = "") => `<input name="${n}" value="${h(v ?? "")}" ${x}>`, num = 'type="number" step="any" min="0" inputmode="decimal"';
const leg = (k, x, i) => `<div class="leg" data-leg="${k}"><label>Price ₹${val("p", x.p, num)}</label><label>Quantity${val("q", x.q, num)}</label><label>Date${val("d", x.d, 'type="date"')}</label><button type="button" data-cut="${k}:${i}" aria-label="Remove">×</button></div>`;
function edit(t, isNew) {
  F = Store.copy(t); F.adds ||= []; F.exits ||= []; const d = $("#dlg"), pl = F.plan === true ? "y" : F.plan === false ? "n" : "", ls = (n, l, k) => `<label>${l}${val(n, F[n], `list="l-${k || n}" autocomplete="off"`)}</label>`;
  d.innerHTML = `<form id="tf" novalidate><div class="df"><h2 id="dt">${isNew ? "Add trade" : h(F.sym)}</h2>${F.flag ? `<div class="note bad"><b>To check</b>${h(F.flag)}<div class="row" style="margin:10px 0 0"><button type="button" data-unflag>I have checked this</button></div></div>` : ""}
  <div class="g"><label>Stock${val("sym", F.sym, 'list="l-sym" autocomplete="off" autocapitalize="characters" spellcheck="false"')}</label><label>Entry date${val("date", F.date, 'type="date"')}</label><label>Entry price ₹${val("entry", F.entry, num)}</label><label>Quantity${val("qty", F.qty, num)}</label><label>Stop loss ₹${val("sl", F.sl, num)}</label><label>Trailing stop ₹${val("tsl", F.tsl, num)}</label>${ls("setup", "Setup")}${ls("base", "Base duration")}</div>
  <h3>Exits</h3><div id="exits"></div><button type="button" data-leg-add="exits">Add exit</button>
  <h3>Pyramids</h3><div id="adds"></div><button type="button" data-leg-add="adds">Add pyramid</button>
  <h3>Review</h3><div class="g"><label>Plan followed?<select name="plan"><option value="">Not set</option><option value="y"${pl === "y" ? " selected" : ""}>Yes</option><option value="n"${pl === "n" ? " selected" : ""}>No</option></select></label>${ls("trig", "Exit reason")}${ls("prof", "What went well")}${ls("grow", "What went wrong")}</div><label style="margin-top:12px">Notes<textarea name="note">${h(F.note)}</textarea></label>
  ${isNew ? "" : `<h3>Charts</h3><div class="shots" id="shots"></div>${Store.conf ? `<label style="margin-top:8px">Add a chart picture<input type="file" id="shot" accept="image/*"></label>` : "<p>Connect a private repository to attach charts.</p>"}`}
  <details style="margin-top:18px"><summary style="cursor:pointer;font-weight:600">Short sale, option, or a stock without a board price</summary><div class="g" style="margin-top:12px"><label>Direction<select name="side"><option value="B">Buy first</option><option value="S"${F.side === "S" ? " selected" : ""}>Sell first (short)</option></select></label><label>Option (e.g. 1300 CE)${val("opt", F.opt)}</label><label>Current price ₹${val("cmp", F.cmp, num)}</label></div></details>
  <div class="live" id="live"></div><ul class="msg" id="msg"></ul></div><div class="act"><button class="go">${isNew ? "Add trade" : "Save"}</button><button type="button" data-close>Cancel</button>${isNew ? "" : '<button type="button" class="del" data-del>Delete trade</button>'}</div></form>`;
  d.dataset.new = isNew ? 1 : ""; legs(); live(); gather(); F0 = JSON.stringify(F); d.showModal(); d.scrollTop = 0; if (!isNew) shots();
}
const legs = () => { for (const k of ["exits", "adds"]) $("#" + k).innerHTML = F[k].map((x, i) => leg(k, x, i)).join(""); };
function gather() {
  const f = $("#tf"), v = n => f.elements[n].value.trim(), n = x => x === "" ? null : +x;
  Object.assign(F, { sym: v("sym").toUpperCase().replace(/^NSE:|\.NS$/g, ""), date: v("date"), entry: n(v("entry")), qty: n(v("qty")), sl: n(v("sl")), tsl: n(v("tsl")), setup: v("setup"), base: v("base"), plan: { y: true, n: false }[v("plan")] ?? null, trig: v("trig"), prof: v("prof"), grow: v("grow"), note: v("note"), side: v("side"), opt: v("opt"), cmp: n(v("cmp")) });
  for (const k of ["exits", "adds"]) F[k] = $$(`[data-leg=${k}]`).map(e => Object.fromEntries(["p", "q", "d"].map(x => { const y = $(`[name=${x}]`, e).value; return [x, x === "d" ? y : n(y)]; })));
}
function live(show) {
  const c = calc(F), m = V.M.find(x => x.m === c.month), start = m ? m.start : V.cap, [e, w] = check(F), any = F.entry && F.qty, risk = c.slp > 0 ? Math.abs(F.entry - F.sl) * F.qty : null;
  $("#live").innerHTML = any ? [["Cost", rs(c.cost)], ["Of capital", start > 0 ? pc(100 * c.cost / start, 1, false) : "–"], ["Stop", pc(c.slp, 2, false)], ["Risk at entry", ok(risk) ? rs(risk) + (start > 0 ? ` (${pc(100 * risk / start, 2, false)})` : "") : "–"], ["Still open", nf(Math.max(c.open, 0))], ["P/L", prs(c.pl), col(c.pl)], ["Move", pc(c.move, 1), col(c.move)], ["R", rr(c.R)]].map(([k, v, x]) => `<span>${k} <b class="${x || ""}">${v}</b></span>`).join("") : "<span>Fill in the entry to see cost, risk and P/L.</span>";
  const E = show || e.some(x => x.includes("sold but")) ? e : []; $("#msg").innerHTML = E.map(x => `<li class="e">${h(x)}</li>`).join("") + (any ? w : []).map(x => `<li>${h(x)}</li>`).join(""); return e;
}
async function shots() {
  const box = $("#shots"); if (!box || !Store.conf) return; const id = F.id; box.innerHTML = "";
  for (const p of F.shots || []) { const f = document.createElement("figure"); f.innerHTML = "<p>Loading chart…</p>"; box.append(f);
    Store.shot(p).then(b => { if (F?.id !== id) return; const i = new Image(); i.src = URL.createObjectURL(new Blob([b], { type: "image/jpeg" })); i.alt = "Chart for " + F.sym; i.onclick = () => i.classList.toggle("full"); const x = document.createElement("button"); x.type = "button"; x.textContent = "Remove"; x.style.marginTop = "6px"; x.onclick = () => { F.shots = F.shots.filter(y => y !== p); f.remove(); toast("Removed. Press Save to keep this."); }; f.replaceChildren(i, x); }).catch(e => f.innerHTML = `<p>${h(e.message)}</p>`); }
}
async function addShot(file) {
  const id = F.id; toast("Uploading chart…");
  try {
    const b = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = b.width * k; c.height = b.height * k; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height);
    const path = await Store.addShot(id, await new Promise(r => c.toBlob(r, "image/jpeg", .85)));
    await Store.change(D => { const t = D.trades.find(t => t.id === id); if (t) t.shots = [...(t.shots || []), path]; }, "Attach chart"); if (F?.id === id) { F.shots = [...(F.shots || []), path]; shots(); } toast("Chart added");
  } catch (e) { toast(e.status !== undefined ? e.message : "That picture could not be read."); }
}
function editRule(i) {
  const r = V.D.rules[i] || { t: "", items: [] }, d = $("#dlg");
  d.innerHTML = `<form id="rf" data-i="${i}"><div class="df"><h2 id="dt">${i < 0 ? "Add a section" : "Edit section"}</h2><label>Title<input name="t" value="${h(r.t)}" required></label><label style="margin-top:12px">Rules, one on each line<textarea name="x" style="min-height:320px">${h(r.items.join("\n"))}</textarea></label></div><div class="act"><button class="go">Save</button><button type="button" data-close>Cancel</button>${i < 0 ? "" : '<button type="button" class="del" data-delrule>Delete section</button>'}</div></form>`; d.showModal();
}
const blank = x => ({ id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), sym: "", date: today(), side: "B", opt: "", entry: null, sl: null, tsl: null, setup: "", base: "", qty: null, adds: [], exits: [], plan: null, trig: "", prof: "", grow: "", note: "", flag: "", ...x });
const close = () => { $("#dlg").close(); F = null; };

/* ---------- page ---------- */
const save = (name, text, type) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5e3); };
function csv() {
  const q = x => { x = x ?? ""; if (typeof x === "string" && /^[=+\-@\t]/.test(x)) x = "'" + x; return `"${String(x).replace(/"/g, '""')}"`; }, r = x => ok(x) ? Math.round(x * 100) / 100 : "", L = (a, i) => [a?.[i]?.p, a?.[i]?.q, a?.[i]?.d], ne = Math.max(3, ...V.T.map(t => t.exits?.length || 0)), na = Math.max(2, ...V.T.map(t => t.adds?.length || 0)), rep = (n, w) => Array.from({ length: n }, (_, i) => [`${w} ${i + 1} price`, `${w} ${i + 1} qty`, `${w} ${i + 1} date`]).flat();
  const rows = [["No", "Date", "Stock", "Option", "Side", "Entry", "Stop loss", "Trailing stop", "Setup", "Base", "Qty", ...rep(na, "Pyramid"), ...rep(ne, "Exit"), "Average entry", "Average exit", "Open qty", "Status", "Move %", "R", "P/L", "% of capital", "Days", "Plan followed", "Exit reason", "Went well", "Went wrong", "Notes"],
    ...V.T.map(t => [t.n, t.date, t.sym, t.opt, t.side, t.entry, t.sl, t.tsl, t.setup, t.base, t.qty0, ...Array.from({ length: na }, (_, i) => L(t.adds, i)).flat(), ...Array.from({ length: ne }, (_, i) => L(t.exits, i)).flat(), r(t.av), r(t.out), t.open, t.status, r(t.move), r(t.R), r(t.pl), r(t.pf), t.days, t.plan, t.trig, t.prof, t.grow, t.note])];
  save(`trades-${today()}.csv`, "\ufeff" + rows.map(x => x.map(q).join(",")).join("\r\n"), "text/csv");
}
function status() {
  const b = $("#sync"); b.hidden = !Store.data; if (!Store.data) return;
  const s = Store.conf ? Store.state : "wait"; b.dataset.s = s;
  b.textContent = !Store.conf ? "Only in this browser" : s === "wait" ? "Saving…" : s === "bad" ? (Store.dirty ? "Not saved to GitHub. Try again" : "GitHub not reached. Try again") : "Saved to GitHub";
  b.title = Store.error || (Store.saved ? "Last saved " + new Date(Store.saved).toLocaleString("en-IN") : ""); if (Store.error && status.last !== Store.error) toast(Store.error); status.last = Store.error;
}
function render(what) {
  status(); if (what === "status") return;
  const D = Store.data; $("#new").hidden = $("#jt").hidden = !D; $("#when").textContent = !D ? "Your trades, kept in a private repository." : Q.date ? `Prices to ${dd(Q.date)}` : "Prices could not be loaded";
  if (!D) { $("#head").innerHTML = ""; $("#main").innerHTML = welcome(); return; }
  D.capital = { start: 0, flows: {}, charges: {}, ...D.capital }; D.limits = { ...EMPTY().limits, ...D.limits }; D.rules ||= []; D.trades ||= []; D.lists ||= {};
  work(); const net = sum(V.M.map(m => m.pl - m.ch)), fees = sum(V.M.map(m => m.ch));
  $("#head").innerHTML = `<span>Capital <b>${rs(V.cap)}</b></span><span>Net P/L <b class="${col(net)}">${prs(net)}</b>${fees ? "" : " before charges"}</span>${phase ? `<span>Market phase <b class="${phase.up ? "up" : "dn"}">${phase.up ? "Green" : "Red"}</b>, Smallcap 100 ${phase.why}</span>` : ""}`;
  const tab = TABS.some(t => "#" + t[0] === location.hash) ? location.hash.slice(1) : "dash";
  $("#jt").innerHTML = TABS.map(([k, n]) => `<a href="#${k}"${k === tab ? ' aria-current="page"' : ""}>${n}${k === "log" ? ` (${V.T.length})` : ""}</a>`).join("");
  const jt = $("#jt"), on = $("[aria-current]", jt); jt.scrollLeft = on.offsetLeft - jt.offsetLeft - 40;
  const y = scrollY; $("#main").innerHTML = { dash, open: openTab, plan: planTab, log: logTab, size: sizeTab, rules: rulesTab, data: dataTab }[tab](); if (what !== "tab") scrollTo(0, y);
  ({ dash: curve, plan: planOut, log: logOut, size: sizeOut }[tab] || (() => {}))();
  const opt = l => [...new Set(l.filter(Boolean))].map(x => `<option value="${h(x)}">`).join(""), X = D.lists;
  for (const k of ["setup", "base", "prof", "grow", "trig"]) $("#l-" + k).innerHTML = opt([...(X[k] || []), ...(k === "base" ? ["<1 W", "1 W", "2 W", "3 W", "1 M", "2 M", ">3 M"] : []), ...V.T.map(t => t[k])]);
}
Store.onchange = w => { if (w !== "status" && $("#dlg").open && F) { work(); status(); return; } render(w); };

document.addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset, get = id => Store.data.trades.find(t => t.id === id);
  if (b.id === "new" || "add" in d) edit(blank(), true);
  else if (b.id === "sync") { if (Store.conf) Store.retry(); else location.hash = "data"; }
  else if (d.edit) edit(get(d.edit));
  else if (d.year) { year = d.year; render(); } else if (d.unit) { unit = d.unit; render(); }
  else if ("obs" in d) { const v = $("#obs").value; Store.change(D => D.obs = v, "Update notes"); toast("Notes saved"); }
  else if (d.load) { const t = get(d.load); plan = { sym: t.sym, e: t.entry, sl: t.sl }; render(); $("#pe").scrollIntoView({ block: "center" }); }
  else if (d.buy) edit(blank({ sym: plan.sym, entry: plan.e, sl: plan.sl, qty: +d.buy }), true);
  else if ("csv" in d) csv();
  else if (d.rule) editRule(+d.rule);
  else if ("close" in d) close();
  else if (d.legAdd) { gather(); const c = calc(F), last = d.legAdd === "exits" && c.open > 0 ? c.open : null; F[d.legAdd].push({ p: null, q: last, d: today() }); legs(); live(); $$(`[data-leg=${d.legAdd}]`).at(-1).querySelector("input").focus(); }
  else if (d.cut) { gather(); const [k, i] = d.cut.split(":"); F[k].splice(+i, 1); legs(); live(); }
  else if ("unflag" in d) { F.flag = ""; b.closest(".note").remove(); toast("Press Save to keep this."); }
  else if ("del" in d) { const t = F; if (confirm(`Delete the ${t.sym} trade of ${dd(t.date)}?`)) { close(); Store.change(D => D.trades = D.trades.filter(x => x.id !== t.id), `Delete ${t.sym}`); toast("Trade deleted"); } }
  else if ("delrule" in d) { const i = +$("#rf").dataset.i; if (confirm("Delete this section and its rules?")) { close(); Store.change(D => D.rules.splice(i, 1), "Update rules"); } }
  else if ("import" in d) $("#file").click();
  else if ("empty" in d) { Store.replace(EMPTY(), "Start journal"); location.hash = "data"; }
  else if ("export" in d) save(`trading-journal-${today()}.json`, JSON.stringify(Store.data, null, 1), "application/json");
  else if ("refresh" in d) { await Store.refresh(); toast(Store.error || "Up to date"); }
  else if ("out" in d && confirm(Store.dirty ? "Some changes have not reached GitHub and will be lost. Disconnect anyway?" : "Remove the journal and access key from this browser? Your trades stay in the repository.")) { Store.clear(); render("tab"); }
});
document.addEventListener("input", e => {
  const t = e.target, n = t.value === "" ? null : +t.value;
  if (t.closest("#tf") && t.id !== "shot") { gather(); live(); }
  else if (t.dataset.f) { flt[t.dataset.f] = t.value; logOut(); }
  else if (t.id === "ps" || t.id === "zs") plan.sym = t.value.trim().toUpperCase();
  else if (t.id === "pe") { plan.e = n; planOut(); } else if (t.id === "px") { plan.sl = n; planOut(); }
  else if (t.dataset.z) { const k = t.dataset.z; if (k === "e" || k === "sl") plan[k] = n; else sizer[k] = n; sizeOut(); }
  else if (t.id === "rq") { const q = t.value.trim().toLowerCase(); $$(".rl").forEach((r, i) => { let any = false; $$("li", r).forEach(l => { const m = !q || l.textContent.toLowerCase().includes(q); l.hidden = !m; any ||= m; }); r.hidden = !any; r.open = q ? any : i < 2; }); }
});
document.addEventListener("change", async e => {
  const t = e.target, d = t.dataset, n = t.value === "" ? 0 : +t.value;
  if (d.flow) Store.change(D => D.capital.flows[d.flow] = n, "Update capital"); else if (d.charge) Store.change(D => D.capital.charges[d.charge] = n, "Update charges"); else if (t.id === "cap0") Store.change(D => D.capital.start = n, "Update capital");
  else if (t.id === "shot" && t.files[0]) { addShot(t.files[0]); t.value = ""; }
  else if (t.id === "file" && t.files[0]) {
    const f = t.files[0]; let j; try { j = JSON.parse(await f.text()); } catch {} t.value = "";
    if (!j || !Array.isArray(j.trades) || !j.trades.every(x => x && typeof x.id === "string" && /^[\w-]+$/.test(x.id) && typeof x.sym === "string")) return toast("That is not a journal file. Choose the .json file from this journal.");
    if (Store.data?.trades.length && !confirm(`Replace the ${Store.data.trades.length} trades here with the ${j.trades.length} in this file?`)) return;
    Store.replace({ ...EMPTY(), ...j }, "Import journal"); location.hash = "dash"; toast(`${j.trades.length} trades imported`);
  }
});
document.addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target;
  if (f.id === "tf") {
    gather(); if (live(true).length) { $("#msg").scrollIntoView({ block: "center" }); return; }
    const t = F, isNew = !!$("#dlg").dataset.new; close();
    Store.change(D => { const i = D.trades.findIndex(x => x.id === t.id); if (i < 0) D.trades.push(t); else D.trades[i] = t; }, `${isNew ? "Add" : "Update"} ${t.sym}`); toast(isNew ? "Trade added" : "Trade saved");
  } else if (f.id === "rf") {
    const i = +f.dataset.i, r = { t: f.t.value.trim(), items: f.x.value.split("\n").map(x => x.trim()).filter(Boolean) }; close(); Store.change(D => i < 0 ? D.rules.push(r) : D.rules[i] = r, "Update rules");
  } else if (f.id === "lim") { const v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, +x])); if (Object.values(v).some(x => !(x > 0))) return toast("Limits must be above zero."); Store.change(D => D.limits = v, "Update limits"); toast("Limits saved"); }
  else if (f.id === "conn") {
    const b = $("button.go", f), er = $(".err", f), v = new FormData(f); b.disabled = true; b.textContent = "Connecting…"; er.textContent = "";
    try { if (await Store.connect({ owner: v.get("owner").trim(), repo: v.get("repo").trim(), key: v.get("key").trim() }, !!v.get("keep"), (a, m) => confirm(`The repository already holds a journal with ${a} trades. Use it and drop the ${m} trades in this browser?`))) { if (!Store.data) await Store.replace(EMPTY(), "Start journal"); toast("Connected"); render("tab"); return; } }
    catch (x) { er.textContent = x.message; }
    if (b.isConnected) { b.disabled = false; b.textContent = "Connect"; }
  }
});
$("#dlg").addEventListener("cancel", e => { if (e.target.id !== "dlg" || !F) return; gather(); if (JSON.stringify(F) !== F0 && !confirm("Close without saving this trade?")) e.preventDefault(); });
$("#dlg").addEventListener("close", () => { F = null; render(); });
addEventListener("hashchange", () => render("tab")); let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(curve, 150); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("#dlg").open && Store.conf) Store.dirty ? Store.retry() : Store.refresh(); });
addEventListener("beforeunload", e => { if (Store.conf && Store.dirty) e.preventDefault(); });
(async () => {
  const j = u => fetch(u, { cache: "no-cache" }).then(r => { if (!r.ok) throw 0; return r.json(); }); render();
  const [q, s] = await Promise.allSettled([j("data/quotes.json"), j("data/series.json")]);
  if (q.value) { Q = q.value; $("#l-sym").innerHTML = Object.keys(Q.q).map(x => `<option value="${h(x)}">`).join(""); }
  if (s.value) { const c = s.value.index.small.c.filter(ok), a = n => avg(c.slice(-n)), p = c.at(-1), g = 100 * (p / a(20) - 1), up = p > a(10) && p > a(20); phase = { up, why: up ? "is above its 10 and 20 day averages" : p < a(10) && p < a(20) ? "is below its 10 and 20 day averages" : `is below its ${p < a(10) ? 10 : 20} day average` }; if (g > 6) phase.why += `, ${pc(g, 1)} from the 20 day: watch for a reversal`; if (g < -6) phase.why += `, ${pc(g, 1)} from the 20 day: run RS scans`; }
  if (!$("#dlg").open) render(); if (Store.conf) Store.dirty ? Store.retry() : Store.refresh();
})();
