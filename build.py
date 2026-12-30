#!/usr/bin/env python3
"""Build the breadth board's data files from NSE end-of-day prices.

  python build.py [--update] [--out site/data]

Reads the board's own price store in history/. --update first downloads any
sessions missing from it, straight from NSE, along with splits and bonuses.
Writes series.json (market-wide history) and stocks.json (latest snapshot).
"""
import argparse, datetime as dt, io, json
from pathlib import Path
import numpy as np
import pandas as pd
import history
import ipo_base
import ipos
import leaders
import sectors
import status

HERE = Path(__file__).parent
SESSIONS = 1250            # history shown, about five years
BARS = SESSIONS + 270      # plus warm-up for 252-day windows
MIN_TURNOVER = 5e7         # "liquid": median daily traded value over 50 sessions, in rupees
HI_WINDOWS = {"1m": 21, "3m": 63, "6m": 126, "52w": 252}
GAINS = [1, 5, 10, 20, 30, 60, 90, 125, 180, 250]
INDICES = {"nifty": "nifty 50", "mid": "nifty midcap 100", "small": "nifty smallcap 100",
           "n500": "nifty 500", "vix": "india vix",
           "mid150": "nifty midcap 150", "small250": "nifty smallcap 250", "ipo": "nifty ipo"}
SIZES = [("Large", "nifty", "Nifty 50", "ind_nifty50list"), ("Mid", "mid150", "Nifty Midcap 150", "ind_niftymidcap150list"),
         ("Small", "small250", "Nifty Smallcap 250", "ind_niftysmallcap250list")]
FLOW = [("Large", "Nifty 100", "ind_nifty100list"), ("Mid", "Nifty Midcap 150", "ind_niftymidcap150list"),      # money flow groups
        ("Small", "Nifty Smallcap 250", "ind_niftysmallcap250list"), ("Micro", "Nifty Microcap 250", "ind_niftymicrocap250_list")]
IPO_COUNT = 100            # Nifty IPO follows the last 100 main-board IPOs
ALL = INDICES | sectors.INDEX_FILES


# ---------- loading ----------
UNSORTED = "Not yet classified"


def load(cls):
    """Prices and indices from history/, and the stock list with new listings added."""
    h = history.load(BARS + 5)
    idx = {k: h["index"][n].tail(BARS + 5) for k, n in ALL.items() if n in h["index"]}
    cls = cls.assign(symbol=cls.symbol.map(h["renamed"]).fillna(cls.symbol)).drop_duplicates("symbol")
    px = h["px"][~h["px"].s.str.endswith(".SM")]
    fresh = sorted(set(px.s) - set(cls.symbol) - h["known"] - set(h["renamed"].values()))
    names = history.table("new_names.csv", ["symbol", "name"]).set_index("symbol").name.to_dict()
    new = pd.DataFrame([{"symbol": s, "name": names.get(s, s), "sector": UNSORTED, "industry": UNSORTED, "basic": UNSORTED} for s in fresh], columns=cls.columns)
    cls = pd.concat([cls, new], ignore_index=True)
    return px[px.s.isin(set(cls.symbol))].reset_index(drop=True), idx, cls, h


# ---------- calculation ----------
def read_label(net1, net6, a50, a50_prev):
    """The board's own rule. Four checks, one point each way."""
    s = np.sign(net1) + np.sign(net6) + np.where(a50 >= 55, 1, np.where(a50 <= 45, -1, 0)) \
        + np.where(a50 - a50_prev >= 2, 1, np.where(a50 - a50_prev <= -2, -1, 0))
    return np.select([s >= 3, s >= 1, s > -1, s > -3], [4, 3, 2, 1], 0).astype(int)


def compute(px, idx, cls):
    days = idx["nifty"].index[-BARS:]
    px = px[px.Date.isin(set(days))].drop_duplicates(["s", "Date"], keep="last")
    W = {c: px.pivot(index="Date", columns="s", values=c).reindex(days) for c in ["High", "Low", "Close", "Volume"]}
    H, L, C, V = W["High"], W["Low"], W["Close"], W["Volume"]
    traded = C.notna()
    Cf = C.ffill(limit=5)

    # Windows count a stock's own bars; min_periods allows a few untraded days.
    hi, lo = {}, {}
    for k, n in HI_WINDOWS.items():
        need = int(n * 0.95)
        hi[k] = (H > H.shift(1).rolling(n, min_periods=need).max()) & traded
        lo[k] = (L < L.shift(1).rolling(n, min_periods=need).min()) & traded
    ma = {n: Cf.rolling(n, min_periods=int(n * 0.95)).mean() for n in (20, 50, 200)}
    ch20 = Cf / Cf.shift(20) - 1
    ch1 = Cf / Cf.shift(1) - 1
    turn = (C * V).fillna(0).rolling(50, min_periods=15).median()

    universes = {"liquid": traded & (turn >= MIN_TURNOVER), "all": traded}
    keep = days[-SESSIONS:]
    out = {"dates": list(keep), "index": {}, "u": {}}
    for k in INDICES:
        d = idx[k].reindex(days)
        out["index"][k] = {c[0].lower(): [None if pd.isna(x) else round(float(x), 2) for x in d[c].loc[keep]]
                           for c in (["Open", "High", "Low", "Close"] if k in ("small", "nifty", "n500") else ["Close"])}
        if k in ("small", "nifty", "n500"):
            for n in (10, 20, 50, 200):     # EMAs, and a simple 200-day average
                e = d.Close.rolling(200, min_periods=1).mean() if n == 200 else d.Close.ewm(span=n, adjust=False).mean()
                out["index"][k][f"e{n}"] = [round(float(x), 1) for x in e.loc[keep]]
    for u, m in universes.items():
        r = {"n": m.sum(axis=1)}
        for k in HI_WINDOWS:
            r[f"h{k}"] = (hi[k] & m).sum(axis=1)
            r[f"l{k}"] = (lo[k] & m).sum(axis=1)
        for n in (20, 50, 200):
            ok = m & ma[n].notna()
            r[f"a{n}"] = 100 * ((Cf > ma[n]) & ok).sum(axis=1) / ok.sum(axis=1)
        r["tu"] = ((ch20 >= .25) & m).sum(axis=1)
        r["td"] = ((ch20 <= -.25) & m).sum(axis=1)
        r["adv"] = ((ch1 > 0) & m).sum(axis=1)
        r["dec"] = ((ch1 < 0) & m).sum(axis=1)
        r = pd.DataFrame(r)
        r["read"] = read_label(r.h1m - r.l1m, r.h6m - r.l6m, r.a50, r.a50.shift(5))
        r = r.loc[keep]
        out["u"][u] = {c: ([round(float(x), 1) for x in r[c]] if c[0] == "a" and c != "adv" else [int(x) for x in r[c]]) for c in r}

    # ---------- latest snapshot ----------
    t = days[-1]
    # RS: last year split into quarters, the latest counting double, ranked 1 to 99.
    q = [Cf.loc[t] / Cf.shift(n).loc[t] - 1 for n in (63, 126, 189, 252)]
    q = pd.concat(q, axis=1, keys=range(4))
    liq = universes["liquid"].loc[t]
    have = q[0].notna() & liq
    score = (q.fillna({1: 0, 2: 0, 3: 0}) @ np.array([.4, .2, .2, .2]))[have & q[3].notna()]
    rs = np.ceil(score.rank(pct=True) * 99).clip(1, 99)
    h252 = H.rolling(252, min_periods=1).max().loc[t]
    info = cls.set_index("symbol")
    inds = sorted(info.industry.unique())
    rows = []
    for s in C.columns[liq.reindex(C.columns).fillna(False)]:
        c = Cf.at[t, s]
        fl = sum(b for b, k in ((1, "1m"), (2, "3m"), (4, "6m"), (8, "52w")) if hi[k].at[t, s])
        fd = sum(b for b, k in ((1, "1m"), (2, "3m"), (4, "6m"), (8, "52w")) if lo[k].at[t, s])
        g = [None if (len(days) <= n or pd.isna(p := Cf[s].iloc[-1 - n])) else round(float(100 * (c / p - 1)), 1) for n in GAINS]
        rows.append([s, info.at[s, "name"], inds.index(info.at[s, "industry"]), round(float(c), 2), fl, fd,
                     round(float(100 * (h252[s] - c) / h252[s]), 2), None if s not in rs.index else int(rs[s]),
                     round(float(turn.at[t, s]) / 1e7, 1), g])
    stocks = {"date": t, "industries": inds, "gains": GAINS,
              "cols": ["symbol", "name", "industry", "close", "highs", "lows", "belowHigh", "rs", "turnoverCr", "gain"], "rows": rows}
    panel = {"C": Cf, "H": H, "L": L, "V": V, "liq": universes["liquid"]}
    return out, stocks, panel


def members(index, file, get=None, seen={}):
    """Current members of an index from NSE, or the saved list when NSE cannot be read."""
    if index in seen:
        return seen[index]
    ref = pd.read_csv(HERE / "ref/index_members.csv")
    syms = ref[ref["index"] == index].symbol.tolist()
    raw = get and get(f"https://nsearchives.nseindia.com/content/indices/{file}.csv")
    if raw:
        try:
            live = pd.read_csv(io.BytesIO(raw)).Symbol.str.strip().tolist()
            syms = live if len(live) >= .8 * len(syms) else syms
        except Exception as e:
            print("  member list for", index, "not read:", e)
    seen[index] = syms
    return syms


def caps(panel, first, get=None, issues=None):
    """What is happening inside each size group on the last session."""
    snap = sectors.snapshot({**panel, "liq": panel["C"].notna()}, len(panel["C"]) - 1)
    liquid = sectors.snapshot(panel, len(panel["C"]) - 1).rs       # RS is ranked among liquid stocks, as elsewhere
    c = panel["C"].iloc[-1]
    m200 = panel["C"].rolling(200, min_periods=190).mean().iloc[-1]
    def group(key, label, index, syms):
        panel.setdefault("groups", {})[key] = list(syms)
        d = snap.reindex([s for s in dict.fromkeys(syms) if s in snap.index])
        rs, long = liquid.reindex(d.index).dropna(), m200.reindex(d.index).dropna()
        pct = lambda x: round(100 * float(x.mean())) if len(x) else None
        return {"key": key, "name": label, "index": index, "n": len(d), "rs": round(float(rs.median())) if len(rs) >= len(d) / 2 else None,
                "a50": pct(d.a50.dropna()), "a200": pct(c.reindex(long.index) > long) if len(long) >= len(d) / 4 else None, "near": pct(d.below <= 10)}
    out = []
    for label, key, index, file in SIZES:
        out.append(group(key, label, index, members(index, file, get)))
    day = panel["C"].index[-1]
    listed = {x["symbol"]: x["listed"] for x in issues or [] if x["listed"] and not x["sme"] and x["listed"] <= day}
    if len([s for s in listed if s in snap.index]) < IPO_COUNT:     # saved list is short: use first trading dates instead
        listed = {**first, **listed}
    recent = sorted((s for s in listed if s in snap.index), key=lambda s: listed[s], reverse=True)[:IPO_COUNT]
    out.append(group("ipo", "IPO", "Nifty IPO", recent))
    return out


def quotes(h, limits, day):
    """Last close, day change and circuit limit for every stock, for the Journal page."""
    px = h["px"].sort_values("Date").drop_duplicates(["s", "Date"], keep="last")
    px = px[px.Date >= (dt.date.fromisoformat(day) - dt.timedelta(days=30)).isoformat()]
    rows = {}
    for s, c in px.groupby("s").Close:
        s = s.removesuffix(".SM")
        rows[s] = [round(float(c.iloc[-1]), 2), round(float(100 * (c.iloc[-1] / c.iloc[-2] - 1)), 2) if len(c) > 1 else None, limits.get(s)]
    return {"date": day, "bands": bool(limits), "renamed": {k: v for k, v in h["renamed"].items() if v in rows}, "q": rows}


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--out", default=str(HERE / "site/data"))
    a.add_argument("--update", action="store_true")
    a = a.parse_args()
    if a.update:
        history.update()
    ref = pd.read_csv(HERE / "ref/classification.csv", keep_default_na=False).drop_duplicates("symbol")
    px, idx, cls, everything = load(ref)
    series, stocks, panel = compute(px, idx, cls)
    series["built"] = dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes")
    issues = []
    try:                                     # the IPO page must never stop the breadth page
        ipo = ipos.build(everything["px"], cls, stocks, stocks["date"], a.update, history.fetch, issues_out=issues)
    except Exception as e:
        ipo = None
        print("IPO page not rebuilt:", repr(e))
    try:
        limits = ipos.bands(history.fetch, dt.date.fromisoformat(stocks["date"])) if a.update else {}
    except Exception as e:
        limits = {}
        print("Circuit limits not read:", repr(e))
    if ipo:
        try:
            names = {**cls.set_index("symbol")["name"].to_dict(), **{q["symbol"]: q["name"] for q in issues if q["name"]}}
            ipo["base"] = ipo_base.build(everything, idx["nifty"].Close, names, limits)
        except Exception as e:
            print("IPO base section not built:", repr(e))
    try:
        known = cls[cls.sector != UNSORTED]
        sect = sectors.build(panel, known, idx)
        sect["industries"] = leaders.build(panel, known, limits)
    except Exception as e:
        sect = None
        print("Sector pages not rebuilt:", repr(e))
    try:
        first = px.groupby("s").Date.min()
        edge = series["dates"][0]
        series["caps"] = caps(panel, first[first > edge].to_dict(), history.fetch if a.update else None, issues)
        print("Size groups:", [(g["name"], g["n"], g["rs"], g["a50"], g["a200"], g["near"]) for g in series["caps"]])
    except Exception as e:
        print("Size groups not built:", repr(e))
    try:
        sets = [(name, index, members(index, file, history.fetch if a.update else None)) for name, index, file in FLOW]
        now = status.build(panel, panel.get("groups", {}), sets, idx["small"].Close, series["u"]["liquid"]["read"][-1])
        print("Status:", now["call"], "· breakouts holding", now["held"], "of", now["breakouts"], "· IPO score", now["ipo"]["days"][-1]["s"])
    except Exception as e:
        now = None
        print("Market status not built:", repr(e))
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    (out / "quotes.json").write_text(json.dumps(quotes(everything, limits, stocks["date"]), separators=(",", ":"), allow_nan=False))
    (out / "series.json").write_text(json.dumps(series, separators=(",", ":"), allow_nan=False))
    if now:
        (out / "status.json").write_text(json.dumps(now, separators=(",", ":"), allow_nan=False))
    else:
        (out / "status.json").unlink(missing_ok=True)      # better no status than an old one
    if sect:
        (out / "sectors.json").write_text(json.dumps(sect, separators=(",", ":"), allow_nan=False))
    if ipo:
        (out / "ipos.json").write_text(json.dumps(ipo, separators=(",", ":"), allow_nan=False))
    body = ",\n".join(json.dumps(r, separators=(",", ":"), allow_nan=False) for r in stocks.pop("rows"))
    (out / "stocks.json").write_text(json.dumps(stocks)[:-1] + ',"rows":[\n' + body + "\n]}")
    print("Built to", series["dates"][-1], "·", series["u"]["liquid"]["n"][-1], "liquid ·", series["u"]["all"]["n"][-1], "all stocks")


if __name__ == "__main__":
    main()
