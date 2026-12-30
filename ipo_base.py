"""IPO Base Setup: young main-board listings that are building a quiet base, and their breakouts.

Rules follow the "How this works" tab of TradeMatrix's IPO Base page, on daily bars.
"""
import datetime as dt
import numpy as np
import pandas as pd

DAYS, SESSIONS = 60, 42         # what counts as a recent IPO
DEPTH = .25                     # deepest base, below the highest high since listing
QUIET = (10, 3)                 # lowest volume of this many sessions, longest window first
VALID = 5                       # sessions a quiet day stays live
STOP, TARGET, HOLD = .05, 2, 20 # 5% stop, 2R target, and a time exit in the backtest
VOLUME, CHASE, LIQUID = 2, .05, 5   # breakout volume multiple, "do not chase", rupees crore a day


def scan(g):
    """All trades and the live quiet day for one stock. g is its daily bars since listing."""
    H, L, C, V = (g[k].to_numpy(float) for k in ("High", "Low", "Close", "Volume"))
    R, top = (H - L) / C, np.maximum.accumulate(H)
    trades, live, seen = [], None, 0
    for i in range(min(len(g), SESSIONS)):
        if live:
            q = live["i"]
            if i - q > VALID:
                live = None
            elif H[i] > H[q]:
                trades.append({**live, "b": i, "vol": V[i] / V[max(0, i - 20):i].mean()})
                live = None
        w = next((w for w in range(QUIET[0], QUIET[1] - 1, -1) if i + 1 >= w and V[i] <= V[i - w + 1:i + 1].min()), 0)
        if i < 3 or not w or C[i] < (1 - DEPTH) * top[i]:
            continue
        calm = i < 5 or V[i - 4:i + 1].mean() < V[max(0, i - 19):i + 1].mean()
        if calm and R[i] < R[max(0, i - 10):i].mean():
            seen += not live
            live = {"i": i, "w": w, "entry": H[i], "stop": H[i] * (1 - STOP), "depth": 1 - C[i] / top[i], "no": seen}
    for t in trades:
        e, s = t["entry"], t["stop"]
        goal, b, t["out"], t["max"] = e + TARGET * (e - s), t["b"], "Open", 0.
        for j in range(b, len(g)):
            t["end"] = j
            if (C[j] if j == b else L[j]) <= s:             # the order of prices inside the breakout day is unknown
                t["out"], t["r"] = "Failed", (min(s, H[j]) - e) / (e - s)
                break
            t["max"] = max(t["max"], 100 * (H[j] / e - 1))
            if H[j] >= goal:
                t["out"], t["r"] = "Target hit", float(TARGET)
                break
            if j - b >= HOLD:
                t["out"], t["r"] = "Time exit", (C[j] - e) / (e - s)
                break
        else:
            t["r"] = (C[-1] - e) / (e - s)
    return trades, live


def group(rows, name, tests):
    out = []
    for label, f in tests:
        d = [t for t in rows if f(t)]
        done = [t for t in d if t["out"] != "Open"]
        out.append([label, len(d), len(done), round(100 * sum(t["r"] > 0 for t in done) / len(done)) if done else None,
                    round(float(np.mean([t["r"] for t in done])), 2) if done else None])
    return {"name": name, "rows": out}


def build(h, nifty, names, bands):
    px = h["px"][~h["px"].s.str.endswith(".SM")]
    last = max(px.Date)
    year = (dt.date.fromisoformat(last) - dt.timedelta(days=365)).isoformat()
    first = px.groupby("s").Date.min()
    young = first[first >= year]
    young = young[~((young > h["base"]) & young.index.isin(h["known"]))]        # old companies the store does not cover
    x = lambda v, n=2: None if v is None or pd.isna(v) else round(float(v), n)
    recent = (dt.date.fromisoformat(last) - dt.timedelta(days=DAYS)).isoformat()
    stocks, lists, tests = [], [], []
    for s, g in px[px.s.isin(young.index)].sort_values("Date").groupby("s"):
        g = g.reset_index(drop=True)
        n, C, H, V, day = len(g), g.Close, g.High, g.Volume, list(g.Date)
        if day[-1] < (dt.date.fromisoformat(last) - dt.timedelta(days=10)).isoformat():
            continue                                         # no longer trading
        trades, live = scan(g)
        for t in trades:
            tests.append({"s": s, "q": day[t["i"]], "w": t["w"], "b": day[t["b"]], "age": t["b"] + 1, "entry": x(t["entry"]), "stop": x(t["stop"]),
                          "vol": x(t["vol"]), "out": t["out"], "max": x(t["max"], 1), "r": x(t["r"]), "depth": x(100 * t["depth"], 1)})
        drop = 1 - C.iloc[-1] / H.max()
        turn = (C * V).tail(20).mean() / 1e7
        lists.append([s, names.get(s, s), day[0], n, x(C.iloc[-1]), x(100 * (C.iloc[-1] / C.iloc[0] - 1), 1), x(100 * drop, 1), x(turn, 1)])
        if day[0] < recent or n > SESSIONS:
            continue
        t, i = trades[-1] if trades else None, n - 1
        ago = i - t["b"] if t else None
        if n < 3:
            state = "Watching"
        elif drop > DEPTH:
            state = "Failed"
        elif t and ago == 0 and t["out"] != "Failed":
            state = "Triggered"
        elif live:
            state = "Ready"
        elif t and t["out"] == "Open" and ago <= VALID:
            state = "Triggered"
        elif t and t["out"] == "Failed" and t["end"] == i:
            state = "Failed"
        else:
            state = "Forming"
        k = live if state == "Ready" else t if state in ("Triggered", "Failed") else None
        flags = []
        if state == "Triggered":
            if t["vol"] >= VOLUME: flags.append("Vol ✓")
            if C.iloc[-1] > t["entry"] * (1 + CHASE): flags.append(f"Chase +{100 * (C.iloc[-1] / t['entry'] - 1):.1f}%")
        for j in range(max(4, n - 3), n):                    # heavy red day after a sharp rally
            if C[j] < C[j - 1] and V[j] >= 2 * V[max(0, j - 20):j].mean() and C[max(0, j - 10):j].max() / C[max(0, j - 10):j].min() >= 1.15:
                flags.append("Caution"); break
        if turn < LIQUID: flags.append("Low liquidity")
        nf = nifty.reindex(day)
        stocks.append({"s": s, "n": names.get(s, s), "age": n, "state": state, "ago": ago if state == "Triggered" else None, "close": x(C.iloc[-1]),
                       "base": x(100 * drop, 1), "entry": x(k and k["entry"]), "stop": x(k and k["stop"]), "w": k and k["w"], "no": k and k["no"],
                       "vol": x(t["vol"]) if state == "Triggered" else None, "r": x(t["r"]) if state == "Triggered" else None,
                       "vdu": x(100 * V.iloc[-1] / V.iloc[max(0, n - 11):n - 1].mean(), 0) if n > 1 else None,
                       "rs": x(100 * (C.iloc[-1] / C.iloc[0] - nf.iloc[-1] / nf.iloc[0]), 1), "cr": x(turn, 1), "ckt": bands.get(s, 0 if bands else None), "flags": flags})
    order = ["Triggered", "Ready", "Forming", "Watching", "Failed"]
    stocks.sort(key=lambda q: (order.index(q["state"]), q["age"], q["s"]))
    tests.sort(key=lambda q: (q["b"], q["s"]), reverse=True)
    lists.sort(key=lambda q: q[2], reverse=True)
    done = [t for t in tests if t["out"] != "Open"]
    summary = {"n": len(tests), "done": len(done), "won": sum(t["r"] > 0 for t in done), "avg": x(np.mean([t["r"] for t in done])) if done else None,
               "groups": [group(tests, "By breakout volume", [("2x or more", lambda t: t["vol"] >= VOLUME), ("Below 2x", lambda t: t["vol"] < VOLUME)]),
                          group(tests, "By listing age", [("Day 4 to 10", lambda t: t["age"] <= 10), ("Day 11 to 21", lambda t: 10 < t["age"] <= 21), ("Day 22 or later", lambda t: t["age"] > 21)]),
                          group(tests, "By base depth", [("Under 10%", lambda t: t["depth"] < 10), ("10% to 25%", lambda t: t["depth"] >= 10)])]}
    print("IPO base:", ", ".join(f"{k} {sum(q['state'] == k for q in stocks)}" for k in order), "·", len(lists), "listed in a year ·", len(tests), "past signals")
    return {"date": last, "stocks": stocks, "young": lists, "tests": tests[:250], "sum": summary}
