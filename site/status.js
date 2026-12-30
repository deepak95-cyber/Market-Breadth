// Market status block on the Breadth page. Reads data/status.json; the rules are in status.py.
(async () => {
  const $ = i => document.getElementById(i), sec = $("status"); let D;
  try { const r = await fetch("data/status.json", { cache: "no-cache" }); if (!r.ok) throw 0; D = await r.json(); } catch { return; }      // the page works without it
  const h = s => String(s).replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";"), pc = (x, d = 1) => x == null ? "–" : `<span class="${x > 0 ? "up" : x < 0 ? "dn" : ""}">${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(d)}%</span>`, day = d => new Date(d + "T00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const READ = ["Broad weakness", "Soft", "Mixed", "Healthy, improving", "Broad strength"], CALL = {
    none: ["No new trades", "Look after what you hold and keep your watchlist ready.", "dn"], small: ["Small trades only", "One or two at a time, at half your normal size or less.", "dn"],
    select: ["Be selective", "Take only your best setups, and book profits sooner.", "mute"], normal: ["Normal size", "Good setups have the market behind them.", "up"], full: ["Full size on your best setups", "Strength is broad across the market.", "up"] }, [t, x, k] = CALL[D.call];
  sec.hidden = false; $("s-call").style.setProperty("--k", `var(--${k})`);
  $("s-call").innerHTML = `<div><strong>${t}</strong><p>${x}</p></div><dl><div><dt>Market read</dt><dd>${READ[D.read]}</dd></div><div><dt>Recent breakouts still holding</dt><dd>${D.breakouts ? `${D.held}% of ${D.breakouts}` : "None to judge"}</dd></div><div><dt>Smallcap 100</dt><dd>${D.indexUp ? "Above" : "Below"} its 20-day average</dd></div><div><dt>Close of</dt><dd>${day(D.date)}</dd></div></dl>`;

  /* big movers */
  const m = D.moves, N = m.d.length, u = m.u.at(-1), n = m.n.at(-1);
  $("s-mt").innerHTML = `On ${day(D.date)}, <b>${u}</b> stocks rose 4% or more and <b>${n}</b> fell 4% or more. ${n >= 2 * u && n > 20 ? "Heavy selling." : u >= 2 * n && u > 20 ? "Strong buying." : "Neither side dominates."}`;
  const draw = () => {
    const W = $("s-mv").clientWidth; if (!W) return; const H = 190, L = 34, top = 8, bot = 22, a = Math.max(20, ...m.u), b = Math.max(20, ...m.n), f = (H - top - bot) / (a + b), y0 = top + a * f, w = (W - L) / N;
    $("s-mv").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Stocks up 4 percent or more above the line and down 4 percent or more below it, last ${N} sessions">${m.d.map((d, i) => `<g data-i="${i}"><rect x="${L + i * w}" y="0" width="${w}" height="${H - bot}" fill="transparent"/><rect x="${L + i * w + 2}" y="${y0 - m.u[i] * f}" width="${Math.max(2, w - 4)}" height="${m.u[i] * f}" rx="2" fill="var(--up)"/><rect x="${L + i * w + 2}" y="${y0 + 1}" width="${Math.max(2, w - 4)}" height="${m.n[i] * f}" rx="2" fill="var(--dn)"/></g>`).join("")}<line x1="${L}" x2="${W}" y1="${y0}" y2="${y0}" stroke="var(--mute)"/><text x="${L - 6}" y="${top + 10}" text-anchor="end">${a}</text><text x="${L - 6}" y="${H - bot - 2}" text-anchor="end">${b}</text><text x="${L}" y="${H - 5}">${day(m.d[0])}</text><text x="${W}" y="${H - 5}" text-anchor="end">${day(m.d[N - 1])}</text></svg><div id="s-mr"></div>`;
    const say = i => $("s-mr").innerHTML = i == null ? "Up above the line, down below it. Point at a day to read it." : `${day(m.d[i])}: <b>${m.u[i]}</b> up, <b>${m.n[i]}</b> down`; say();
    const s = $("s-mv").firstChild; s.onpointermove = e => { const g = e.target.closest("[data-i]"); if (g) say(+g.dataset.i); }; s.onpointerleave = () => say();
  };
  draw(); new ResizeObserver(draw).observe(sec);

  /* money */
  const F = D.flow, side = F.up5 >= 55 ? "Buyers have the upper hand this week." : F.up5 <= 45 ? "Sellers have the upper hand this week." : "Buying and selling were even this week.", last = F.up <= 40 && F.up5 > 45 ? " The last session was clearly weaker." : F.up >= 60 && F.up5 < 55 ? " The last session was clearly stronger." : "";
  $("s-ft").innerHTML = `${side}${last} Rising stocks took <b>${F.up}%</b> of traded value on the last day and ${F.up5}% over five days. Trading was ${Math.abs(F.value) < 5 ? "about normal" : `${Math.abs(F.value)}% ${F.value > 0 ? "above" : "below"} normal`}.`;
  $("s-fl").innerHTML = `<thead><tr><th class="name">Size</th><th>1 week</th><th>1 month</th><th>Above 20-day</th><th>Share of money</th><th>Change</th></tr></thead><tbody>${F.sets.map(s => `<tr><td class="name">${s.name} <small>${s.n}</small></td><td>${pc(s.w1)}</td><td>${pc(s.m1)}</td><td>${s.a20}% <small>was ${s.was}%</small></td><td>${s.share.toFixed(0)}%</td><td>${pc(s.chg).replace("%", " pts")}</td></tr>`).join("")}</tbody>`;

  /* strong stocks */
  $("s-ht").innerHTML = D.hold.length ? `${D.holdN} strong stock${D.holdN === 1 ? "" : "s"} near a high rose over the past week. The top ${D.hold.length} by gain; click one for its chart.` : "No strong stock near a high rose over the past week. That is rare, and a sign of heavy selling.";
  $("s-hd").innerHTML = D.hold.map(s => `<a href="https://www.tradingview.com/chart/?symbol=${encodeURIComponent("NSE:" + s.s.replace(/[&-]/g, "_"))}" target="_blank" rel="noopener">${h(s.s)}<small>+${s.w1.toFixed(1)}%</small></a>`).join("");

  /* IPOs against the main board */
  const I = D.ipo, s = I.days.at(-1).s, a = I.a, b = I.b, t4 = I.days.at(-1).t, win = v => v > 0 ? "IPOs" : v < 0 ? "Main board" : "Level", c = f => I.days.filter(x => f(x.s)).length, fall = a.w1 < 0 && a.m1 < 0 && b.w1 < 0 && b.m1 < 0;
  $("s-it").innerHTML = `<b>${s >= 2 ? "IPOs are stronger." : s <= -2 ? "The main board is stronger." : "Neither is clearly stronger."}</b> ${s >= 2 ? "Between two equal setups, look at the IPO first." : s <= -2 ? "Between two equal setups, look at the older stock first." : "Go with the better chart."}${fall ? " Both are falling, so stronger only means falling less." : ""}`;
  $("s-ip").innerHTML = `<div class="scroll"><table><thead><tr><th class="name">Test</th><th>IPOs <small>${a.n}</small></th><th>Main board <small>${b.n}</small></th><th>Ahead</th></tr></thead><tbody>${[["1 week", pc(a.w1), pc(b.w1)], ["1 month", pc(a.m1), pc(b.m1)], ["Above 20-day average", Math.round(a.a20) + "%", Math.round(b.a20) + "%"], ["Within 15% of high", Math.round(a.near) + "%", Math.round(b.near) + "%"]].map((r, i) => `<tr><td class="name">${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${win(t4[i])}</td></tr>`).join("")}</tbody></table></div>
  <div class="dy" role="img" aria-label="Last ten sessions: IPOs stronger on ${c(x => x >= 2)}, main board on ${c(x => x <= -2)}">${I.days.map(d => `<i class="${d.s >= 2 ? "a" : d.s <= -2 ? "b" : ""}" title="${day(d.d)}: ${d.s >= 2 ? "IPOs" : d.s <= -2 ? "Main board" : "Level"}"></i>`).join("")}</div><div class="ky"><span>Last 10 sessions:</span><span><i class="a"></i>IPOs ${c(x => x >= 2)}</span><span><i class="b"></i>Main board ${c(x => x <= -2)}</span><span><i></i>Level ${c(x => Math.abs(x) < 2)}</span></div>`;
})();
