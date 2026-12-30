"""Market status: the block at the top of the Breadth page. Every rule is here and in the page's Method section.
The call is a caution gauge, not a forecast: see the test results in the Method section.

  call    how much new risk the market supports, from the market read, recent breakouts and the index trend
  moves   liquid stocks up or down 4% or more in a session, last 20 sessions
  hold    strong stocks that rose while the market fell
  ipo     recent listings against the rest of the main board, for each of the last ten sessions
  flow    traded value in rising and falling stocks, and the state of each size group
"""
import numpy as np
import pandas as pd

MOVE = .04                 # a big day: 4% or more
FLOW_MIN = 1e8            # money flow: median traded value over 20 sessions, in rupees
HOLDS = 40                 # below this share of recent breakouts still working, the call drops one step
CALLS = ["none", "small", "select", "normal", "full"]


def _r(x, d=1):
    return None if x is None or pd.isna(x) else round(float(x), d)


def breakouts(p, i):
    """First 3-month highs of the last five sessions before today, and how many still close above the level they broke."""
    H, C, liq = p["H"].iloc[:i + 1], p["C"].iloc[i], p["liq"].iloc[:i + 1]
    level = H.shift(1).rolling(63, min_periods=60).max()
    hit = (H > level) & liq
    fresh = hit & ~(hit.shift(1, fill_value=False).rolling(10, min_periods=1).max() > 0)
    n = ok = 0
    for k in range(1, 6):
        s = fresh.columns[fresh.iloc[i - k]]
        n, ok = n + len(s), ok + int((C[s] > level.iloc[i - k][s]).sum())
    return n, ok


def look(p, i, syms):
    """Medians for a set of stocks as of session i. Liquid stocks only."""
    C, H, liq = p["C"], p["H"], p["liq"].iloc[i]
    s = [x for x in syms if liq.get(x, False)]
    c, w = C.iloc[i][s], C.iloc[i - 19:i + 1][s]
    m20 = w.mean().where(w.count() >= 19)
    top = H.iloc[max(0, i - 251):i + 1][s].max()
    return {"n": len(s), "w1": 100 * (c / C.iloc[i - 5][s] - 1).median(), "m1": 100 * (c / C.iloc[i - 21][s] - 1).median(),
            "a20": 100 * (c > m20)[m20.notna()].mean(), "near": 100 * (c >= .85 * top).mean()}


def compare(a, b):
    """Four tests, one point each. A lead smaller than the margin counts as level."""
    out = []
    for k, margin in (("w1", .5), ("m1", 1), ("a20", 3), ("near", 3)):
        d = a[k] - b[k]
        out.append(0 if pd.isna(d) or abs(d) < margin else 1 if d > 0 else -1)
    return out


def segments(p, sets):
    """Four size groups: how their stocks did, and how much of the money they drew. Stocks trading Rs 10 crore or more a day."""
    C, val = p["C"], p["C"] * p["V"]
    i = len(C) - 1
    ok = val.fillna(0).iloc[-20:].median() >= FLOW_MIN
    c, m20 = C.iloc[i], C.iloc[i - 19:i + 1].mean()
    rows, total = [], {}
    for name, index, syms in sets:
        s = [x for x in dict.fromkeys(syms) if x in C.columns and ok[x]]
        total[name] = val[s].sum(axis=1)
        rows.append({"name": name, "index": index, "n": len(s), "w1": 100 * (c[s] / C.iloc[i - 5][s] - 1).median(),
                     "m1": 100 * (c[s] / C.iloc[i - 21][s] - 1).median(), "a20": 100 * (c[s] > m20[s]).mean()})
    t = pd.DataFrame(total)
    now, before = t.iloc[-5:].sum(), t.iloc[-25:-5].sum()
    for r in rows:
        k = r["name"]
        r["share"] = 100 * now[k] / now.sum()
        r["chg"] = r["share"] - 100 * before[k] / before.sum()
        r["times"] = (now[k] / 5) / (before[k] / 20)
        r["up"] = bool(r["a20"] > 50 and r["m1"] > 0)
    for key in ("w1", "m1", "a20", "chg"):          # 3, 2, 1 and 0 points for first to last on each of the four measures
        for pts, r in enumerate(sorted(rows, key=lambda r: r[key])):
            r["pts"] = r.get("pts", 0) + pts
    all20 = 100 * (c[ok[ok].index] > m20[ok[ok].index]).mean()
    return [{k: v if isinstance(v, (str, bool, int)) else _r(v, 2 if k == "times" else 1) for k, v in r.items()} for r in rows], _r(all20, 0), int(ok.sum())


def build(p, groups, sets, small, read):
    C, V, liq = p["C"], p["V"], p["liq"]
    i = len(C) - 1
    ch1, day = C.iloc[i] / C.iloc[i - 1] - 1, C.index[i]
    n, ok = breakouts(p, i)
    held = 100 * ok / n if n else None
    ema = small.ewm(span=20, adjust=False).mean()
    above = bool(small.iloc[-1] > ema.iloc[-1])
    level = read - (held is not None and n >= 10 and held < HOLDS)
    if not above:
        level = min(level, 2)                       # below its 20-day average, never more than selective

    names = [s for s in C.columns if liq.iloc[i].get(s, False)]
    c, m50, top = C.iloc[i][names], C.iloc[i - 49:i + 1][names].mean(), p["H"].iloc[i - 251:i + 1][names].max()
    w1, m3 = 100 * (c / C.iloc[i - 5][names] - 1), c / C.iloc[i - 63][names] - 1
    pick = w1[(w1 > 0) & (ch1[names] > -.01) & (c > m50) & (c >= .9 * top) & (m3.rank(pct=True) >= .8)].sort_values(ascending=False)

    ipo = [s for s in groups.get("ipo", []) if s in C.columns]
    main = [s for s in C.columns if s not in set(ipo)]
    duel = []
    for j in range(i - 9, i + 1):
        a, b = look(p, j, ipo), look(p, j, main)
        t = compare(a, b)
        duel.append({"d": C.index[j], "t": t, "s": sum(t)})
    a, b = look(p, i, ipo), look(p, i, main)

    money = (C * V).where(liq)
    move = C.pct_change(fill_method=None)
    rising = 100 * money.where(move > 0).sum(axis=1) / money.where(move.notna()).sum(axis=1)
    total = money.sum(axis=1)
    flow, all20, nflow = segments(p, sets)
    big = move.iloc[-20:].where(liq.iloc[-20:])
    moves = {"d": list(C.index[-20:]), "u": [int(x) for x in (big >= MOVE).sum(axis=1)], "n": [int(x) for x in (big <= -MOVE).sum(axis=1)]}
    return {"date": day, "call": CALLS[max(0, int(level))], "read": int(read), "breakouts": n, "held": _r(held, 0), "indexUp": above, "moves": moves,
            "hold": [{"s": s, "w1": _r(x)} for s, x in pick.head(8).items()], "holdN": len(pick),
            "ipo": {"days": duel, "a": {k: _r(v) for k, v in a.items()}, "b": {k: _r(v) for k, v in b.items()}},
            "flow": {"up": _r(rising.iloc[-1], 0), "up5": _r(rising.iloc[-5:].mean(), 0), "up20": _r(rising.iloc[-20:].mean(), 0),
                     "value": _r(100 * (total.iloc[-5:].mean() / total.iloc[-25:-5].mean() - 1), 0), "sets": flow, "a20": all20, "n": nflow}}
