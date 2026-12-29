#!/usr/bin/env python3
"""Build the breadth board's data files from NSE end-of-day prices.

  python build.py --eod PATH_TO/eod2_data [--topup] [--out site/data]

--eod    a clone of https://github.com/BennyThadikaran/eod2_data (split and
         bonus adjusted NSE history, refreshed weekly)
--topup  also download the NSE daily files for the sessions after that clone,
         so the board is current to the last close
Writes series.json (market-wide history) and stocks.json (latest snapshot).
"""
import argparse, datetime as dt, io, json, time, zipfile
from pathlib import Path
import numpy as np
import pandas as pd
import ipos
import sectors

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
IPO_COUNT = 100            # Nifty IPO follows the last 100 main-board IPOs
ALL = INDICES | sectors.INDEX_FILES
UA = {"User-Agent": "Mozilla/5.0 (personal market breadth research)"}


# ---------- loading ----------
def load(eod, cls):
    daily = Path(eod) / "daily"
    idx = {}
    for k, name in ALL.items():
        if not (daily / f"{name}.csv").exists():
            continue
        d = pd.read_csv(daily / f"{name}.csv", usecols=["Date", "Open", "High", "Low", "Close"])
        idx[k] = d.drop_duplicates("Date", keep="last").set_index("Date").tail(BARS + 5)
    frames = []
    for sym in cls.symbol:
        f = daily / f"{sym.lower()}.csv"
        if f.exists():
            d = pd.read_csv(f, usecols=["Date", "High", "Low", "Close", "Volume"]).tail(BARS + 5)
            d["s"] = sym
            frames.append(d)
    return pd.concat(frames, ignore_index=True), idx


def fetch(url):
    import requests
    for i in range(3):
        try:
            r = requests.get(url, headers=UA, timeout=40)
            if r.status_code == 404:
                return None
            r.raise_for_status()
            return r.content
        except requests.RequestException as e:
            if i == 2:
                print("  could not fetch", url, e)
                return None
            time.sleep(4 * (i + 1))


def parse_all(raw):
    """Every company bar in the bhavcopy, SME included, for the IPO page."""
    z = zipfile.ZipFile(io.BytesIO(raw))
    b = pd.read_csv(z.open(z.namelist()[0]))
    b = b[b.SctySrs.isin(["EQ", "BE", "BZ", "SM", "ST", "SZ"])]
    return pd.DataFrame({"s": b.TckrSymb, "Open": b.OpnPric, "High": b.HghPric, "Low": b.LwPric, "Close": b.ClsPric})


def parse_bhav(raw, day):
    """NSE UDiFF bhavcopy (zip) -> rows like the history files."""
    z = zipfile.ZipFile(io.BytesIO(raw))
    b = pd.read_csv(z.open(z.namelist()[0]))
    b = b[b.SctySrs.isin(["EQ", "BE", "BZ"])].drop_duplicates("TckrSymb")
    return pd.DataFrame({"Date": day, "High": b.HghPric, "Low": b.LwPric, "Close": b.ClsPric,
                         "Volume": b.TtlTradgVol, "s": b.TckrSymb})


def parse_indices(raw, day):
    d = pd.read_csv(io.BytesIO(raw))
    d.columns = d.columns.str.strip()
    d["k"] = d["Index Name"].str.strip().str.lower()
    d = d.set_index("k")
    out = {}
    for k, name in ALL.items():
        if name in d.index:
            r = d.loc[name]
            v = pd.to_numeric(r[["Open Index Value", "High Index Value", "Low Index Value", "Closing Index Value"]], errors="coerce")
            if pd.notna(v.iloc[3]):
                out[k] = pd.DataFrame([v.fillna(v.iloc[3]).tolist()], columns=["Open", "High", "Low", "Close"], index=pd.Index([day], name="Date"))
    return out


def topup(px, idx, today=None, get=fetch, bhavs=None):
    base = "https://nsearchives.nseindia.com/content"
    day = dt.date.fromisoformat(idx["nifty"].index[-1])
    today = today or dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30))).date()
    while day < today:
        day += dt.timedelta(days=1)          # weekends too: NSE runs a few special sessions
        iso = day.isoformat()
        ix = get(f"{base}/indices/ind_close_all_{day:%d%m%Y}.csv")
        raw = ix and get(f"{base}/cm/BhavCopy_NSE_CM_0_0_0_{day:%Y%m%d}_F_0000.csv.zip")
        if not ix or not raw:
            continue
        try:
            new, inew = parse_bhav(raw, iso), parse_indices(ix, iso)
        except Exception as e:
            print("  skipped", iso, "unreadable file:", e)
            continue
        if "nifty" not in inew:
            continue
        # A split or bonus shows up as a jump against yesterday. History is
        # re-adjusted in the next weekly refresh, so leave the stock out until then.
        last = px.drop_duplicates("s", keep="last").set_index("s").Close
        ratio = new.Close / new.s.map(last)
        jump = (ratio < 0.7) | (ratio > 1.45)
        dropped = set(new.s[jump])
        if dropped:
            print("  held out until re-adjusted:", ", ".join(sorted(dropped)))
            px = px[~px.s.isin(dropped)]
        px = pd.concat([px, new[~jump & new.s.isin(set(px.s))]], ignore_index=True)
        for k, v in inew.items():
            idx[k] = pd.concat([idx[k], v])
        if bhavs is not None:
            bhavs.append((iso, parse_all(raw)))
        print("  added", iso, len(new), "stocks")
    return px, idx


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


def caps(panel, first, get=None, issues=None):
    """What is happening inside each size group on the last session."""
    snap = sectors.snapshot({**panel, "liq": panel["C"].notna()}, len(panel["C"]) - 1)
    liquid = sectors.snapshot(panel, len(panel["C"]) - 1).rs       # RS is ranked among liquid stocks, as elsewhere
    c = panel["C"].iloc[-1]
    m200 = panel["C"].rolling(200, min_periods=190).mean().iloc[-1]
    ref = pd.read_csv(HERE / "ref/index_members.csv")
    def group(key, label, index, syms):
        d = snap.reindex([s for s in dict.fromkeys(syms) if s in snap.index])
        rs, long = liquid.reindex(d.index).dropna(), m200.reindex(d.index).dropna()
        pct = lambda x: round(100 * float(x.mean())) if len(x) else None
        return {"key": key, "name": label, "index": index, "n": len(d), "rs": round(float(rs.median())) if len(rs) >= len(d) / 2 else None,
                "a50": pct(d.a50.dropna()), "a200": pct(c.reindex(long.index) > long) if len(long) >= len(d) / 4 else None, "near": pct(d.below <= 10)}
    out = []
    for label, key, index, file in SIZES:
        syms = ref[ref["index"] == index].symbol.tolist()
        raw = get and get(f"https://nsearchives.nseindia.com/content/indices/{file}.csv")
        if raw:
            try:
                live = pd.read_csv(io.BytesIO(raw)).Symbol.str.strip().tolist()
                syms = live if len(live) >= .8 * len(syms) else syms
            except Exception as e:
                print("  member list for", index, "not read:", e)
        out.append(group(key, label, index, syms))
    day = panel["C"].index[-1]
    listed = {x["symbol"]: x["listed"] for x in issues or [] if x["listed"] and not x["sme"] and x["listed"] <= day}
    if len([s for s in listed if s in snap.index]) < IPO_COUNT:     # saved list is short: use first trading dates instead
        listed = {**first, **listed}
    recent = sorted((s for s in listed if s in snap.index), key=lambda s: listed[s], reverse=True)[:IPO_COUNT]
    out.append(group("ipo", "IPO", "Nifty IPO", recent))
    return out


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--eod", required=True)
    a.add_argument("--out", default=str(HERE / "site/data"))
    a.add_argument("--topup", action="store_true")
    a = a.parse_args()
    cls = pd.read_csv(HERE / "ref/classification.csv", keep_default_na=False).drop_duplicates("symbol")
    px, idx = load(a.eod, cls)
    bhavs = []
    if a.topup:
        px, idx = topup(px, idx, bhavs=bhavs)
    series, stocks, panel = compute(px, idx, cls)
    series["built"] = dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes")
    issues = []
    try:                                     # the IPO page must never stop the breadth page
        ipo = ipos.build(a.eod, cls, stocks, stocks["date"], bhavs, a.topup, fetch, issues_out=issues)
    except Exception as e:
        ipo = None
        print("IPO page not rebuilt:", repr(e))
    try:
        sect = sectors.build(panel, cls, idx)
    except Exception as e:
        sect = None
        print("Sector pages not rebuilt:", repr(e))
    try:
        first = px.groupby("s").Date.min()
        edge = series["dates"][0]
        series["caps"] = caps(panel, first[first > edge].to_dict(), fetch if a.topup else None, issues)
        print("Size groups:", [(g["name"], g["n"], g["rs"], g["a50"], g["a200"], g["near"]) for g in series["caps"]])
    except Exception as e:
        print("Size groups not built:", repr(e))
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    (out / "series.json").write_text(json.dumps(series, separators=(",", ":"), allow_nan=False))
    if sect:
        (out / "sectors.json").write_text(json.dumps(sect, separators=(",", ":"), allow_nan=False))
    if ipo:
        (out / "ipos.json").write_text(json.dumps(ipo, separators=(",", ":"), allow_nan=False))
    body = ",\n".join(json.dumps(r, separators=(",", ":"), allow_nan=False) for r in stocks.pop("rows"))
    (out / "stocks.json").write_text(json.dumps(stocks)[:-1] + ',"rows":[\n' + body + "\n]}")
    print("Built to", series["dates"][-1], "·", series["u"]["liquid"]["n"][-1], "liquid ·", series["u"]["all"]["n"][-1], "all stocks")


if __name__ == "__main__":
    main()
