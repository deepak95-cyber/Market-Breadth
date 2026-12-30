"""Sectors and Sub-sectors pages: group strength, leaders, rotation and NSE sector indices."""
import numpy as np
import pandas as pd

BENCH = "nifty midsmallcap 400"
NAMES = {"Auto": "nifty auto", "Bank": "nifty bank", "Private bank": "nifty private bank", "PSU bank": "nifty psu bank",
         "Financial services": "nifty financial services", "Capital markets": "nifty capital markets", "NBFC": "nifty nbfc",
         "Insurance": "nifty insurance", "Pharma": "nifty pharma", "Healthcare": "nifty healthcare index", "Hospitals": "nifty hospitals",
         "IT": "nifty it", "FMCG": "nifty fmcg", "Consumer durables": "nifty consumer durables", "Consumer services": "nifty consumer services",
         "Retail": "nifty retail", "Metal": "nifty metal", "Chemicals": "nifty chemicals", "Cement": "nifty cement", "Energy": "nifty energy",
         "Oil and gas": "nifty oil & gas", "Power": "nifty power", "Realty": "nifty realty", "Construction": "nifty construction",
         "Capital goods": "nifty capital goods", "Defence": "nifty india defence", "Media": "nifty media", "Telecom": "nifty telecommunications",
         "Infrastructure": "nifty infrastructure", "PSE": "nifty pse"}
INDEX_FILES = {f"s:{k}": v for k, v in NAMES.items()} | {"s:bench": BENCH}
MIN_STOCKS = 3
TOP = 7


def snapshot(p, i):
    """One row per liquid stock as of session i."""
    C, H, L, V, liq = p["C"], p["H"], p["L"], p["V"], p["liq"]
    c = C.iloc[i]
    g = lambda n: 100 * (c / C.iloc[i - n] - 1)
    m = {n: C.iloc[i - n + 1:i + 1].mean().where(C.iloc[i - n + 1:i + 1].count() >= n * .95) for n in (20, 50, 200)}
    top = H.iloc[i - 251:i + 1].max()
    q = [c / C.iloc[i - n] - 1 for n in (63, 126, 189, 252)]
    s = .4 * q[0] + .2 * q[1].fillna(0) + .2 * q[2].fillna(0) + .2 * q[3]
    d = pd.DataFrame({"c": c, "d1": g(1), "w1": g(5), "m1": g(21), "m3": g(63), "below": 100 * (1 - c / top),
                      "a50": (c > m[50]).where(m[50].notna()), "cr": c * V.iloc[i] / 1e7})
    d["up"] = (c > m[50]) & (m[50] > m[200])
    keep = liq.iloc[i] & c.notna()
    d["rs"] = np.ceil(s[keep & s.notna()].rank(pct=True) * 99).clip(1, 99)
    r10 = 100 * (H.iloc[i - 9:i + 1].max() - L.iloc[i - 9:i + 1].min()) / c
    h20 = 100 * (1 - c / H.iloc[i - 19:i + 1].max())
    d["leader"] = (d.rs >= 80) & (c > m[50]) & (d.below <= 25)
    d["tag"] = np.where(~d.leader, "", np.where(r10 <= 8, "tight", np.where((h20 >= 5) & ((c / m[20] - 1).abs() <= .03), "pullback", "")))
    return d[keep]


def rank(d, key):
    """Score each group 0 to 100: the average of four parts."""
    g = d.groupby(key)
    r = pd.DataFrame({"n": g.size(), "a50": 100 * g.a50.mean(), "near": 100 * g.below.agg(lambda x: (x <= 15).mean()),
                      "m1": g.m1.median(), "m3": g.m3.median()})
    r = r[r.n >= MIN_STOCKS].astype(float)
    r["score"] = (r.a50 + r.near + 100 * r.m1.rank(pct=True) + 100 * r.m3.rank(pct=True)) / 4
    return r.sort_values(["score", "m1"], ascending=False)


def x(v, n=1):
    return None if v is None or pd.isna(v) else round(float(v), n)


def rotation(idx, days):
    """Relative strength against the benchmark, and its rate of change. An open approximation of an RRG."""
    out = {}
    base = idx["s:bench"].Close.reindex(days)
    for mode in ("daily", "weekly"):
        rows = {}
        for k in NAMES:
            if f"s:{k}" not in idx:
                continue
            rs = (idx[f"s:{k}"].Close.reindex(days) / base).ffill(limit=2)
            if pd.isna(rs.iloc[-1]):
                continue
            if mode == "weekly":
                t = pd.to_datetime(rs.index); rs = rs.groupby([t.isocalendar().year.values, t.isocalendar().week.values]).last()
                n, m, smooth = 26, 6, 3
            else:
                n, m, smooth = 50, 10, 5
            ratio = 100 * rs.ewm(span=smooth, adjust=False).mean() / rs.rolling(n).mean()
            mom = 100 * ratio / ratio.rolling(m).mean()
            pts = pd.concat([ratio, mom], axis=1).dropna().tail(6)
            if len(pts) == 6:
                rows[k] = [[x(a, 2), x(b, 2)] for a, b in pts.values]
        out[mode] = rows
    return out


def indices(idx, days):
    rows = []
    for k in NAMES:
        if f"s:{k}" not in idx:
            continue
        c = idx[f"s:{k}"].Close.reindex(days).ffill(limit=2)
        if len(c.dropna()) < 260 or pd.isna(c.iloc[-1]):
            continue
        f = lambda e: [100 * (c.iloc[e] / c.iloc[e - n] - 1) for n in (1, 5, 21, 63, 250)] + [100 * (1 - c.iloc[e] / c.iloc[e - 251:len(c) + e + 1].max())]
        rows.append([k, f(-1), f(-2)])
    if not rows:
        return []
    def score(j):
        t = pd.DataFrame([r[j] for r in rows]).rank(pct=True)
        return (100 * (t[2] + t[3] + t[4] + 1 - t[5] + 1 / len(t)) / 4).values
    now, was = score(1), score(2)
    order, prev = np.argsort(-now, kind="stable"), {i: n + 1 for n, i in enumerate(np.argsort(-was, kind="stable"))}
    return [{"name": rows[i][0], "score": x(now[i], 0), "was": prev[i], "v": [x(v) for v in rows[i][1]]} for i in order]


def build(p, cls, idx):
    days = p["C"].index
    info = cls.set_index("symbol")
    N = len(days) - 1
    snaps = {b: snapshot(p, N - b).join(info[["name", "sector", "industry", "basic"]], how="inner") for b in (0, 1, 5, 10, 15)}
    d = snaps[0]
    ranks = {b: list(rank(s, "sector").index) for b, s in snaps.items()}
    r = rank(d, "sector")
    def stock(s, q):
        return {"s": s, "n": q["name"], "c": x(q.c, 2), "d1": x(q.d1), "w1": x(q.w1), "m1": x(q.m1), "below": x(q.below), "cr": x(q.cr),
                "rs": None if pd.isna(q.rs) else int(q.rs), "tag": q.tag, "lead": bool(q.leader), "b": q.basic}
    def best(t, n):
        return [stock(s, q) for s, q in t.sort_values(["rs", "m1"], ascending=False, na_position="last").head(n).iterrows()]
    parts, before = rank(d, ["sector", "basic"]), rank(snaps[1], ["sector", "basic"])
    out = []
    for i, (k, g) in enumerate(r.iterrows()):
        m = d[d.sector == k]
        weeks = 0
        for b in (0, 5, 10, 15):
            if k in ranks[b][:TOP]: weeks += 1
            else: break
        up = 100 * m.up.mean()
        sub = []
        old = before.loc[k] if k in before.index.get_level_values(0) else None
        for b, h in (parts.loc[k].iterrows() if k in parts.index.get_level_values(0) else ()):
            t = m[m.basic == b]
            y = [] if old is None or b not in old.index else [q["s"] for q in best(snaps[1][(snaps[1].sector == k) & (snaps[1].basic == b)], 3)]
            names = best(t, len(t))
            for q in names[:3]:
                q["new"] = bool(y) and q["s"] not in y
            sub.append({"name": b, "n": int(h.n), "score": x(h.score, 0), "a50": x(h.a50, 0), "near": x(h.near, 0), "m1": x(h.m1), "m3": x(h.m3), "stocks": names})
        leaders = m[m.leader].sort_values("rs", ascending=False)
        out.append({"name": k, "n": int(g.n), "score": x(g.score, 0), "was": ranks[5].index(k) + 1 if k in ranks[5] else None, "weeks": weeks,
                    "d1": x(m.d1.median()), "w1": x(m.w1.median()), "m1": x(g.m1), "m3": x(g.m3), "a50": x(g.a50, 0), "near": int((m.below <= 15).sum()),
                    "up": x(up, 0), "leaders": [[s, q.tag, int(q.rs)] for s, q in leaders.iterrows()], "best": best(m, 5), "subs": sub})
    find = [[s, q["name"], q.sector, q.basic, x(q.c, 2), None if pd.isna(q.rs) else int(q.rs), x(q.below), x(q.m1), q.tag] for s, q in d.sort_index().iterrows()]
    print(f"Sectors: {len(out)} sectors, {sum(len(o['subs']) for o in out)} sub-sectors, leading: {', '.join(r.index[:3])}")
    return {"date": days[-1], "top": TOP, "stocks": len(d), "sectors": out, "find": find, "rrg": rotation(idx, days), "indices": indices(idx, days)}
