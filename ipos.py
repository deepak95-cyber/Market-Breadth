"""IPO page data: NSE issue calendar, subscription, and how recent listings are trading."""
import datetime as dt, io, json, re, time
from pathlib import Path
import pandas as pd

HERE = Path(__file__).parent
WINDOW = 60          # days after listing a stock stays on the page
NEAR_HIGH = 10       # "strong": within this % of its high since listing
SITE = "https://www.nseindia.in"
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))


class Nse:
    """Reads the same public feeds NSE's own IPO page uses. If NSE says no, we stop and use the saved list."""
    def __init__(self):
        import requests
        self.s = requests.Session()
        self.s.headers.update({"User-Agent": "Mozilla/5.0 (personal market breadth research)", "Accept": "*/*",
                               "Accept-Language": "en-US,en;q=0.9", "Referer": SITE + "/market-data/all-upcoming-issues-ipo"})
        self.s.get(SITE + "/market-data/all-upcoming-issues-ipo", timeout=30)

    def __call__(self, path):
        time.sleep(0.6)
        r = self.s.get(SITE + "/api/" + path, timeout=40)
        r.raise_for_status()
        return r.json()


def day(x):
    d = pd.to_datetime(str(x).title(), format="%d-%b-%Y", errors="coerce")
    return None if pd.isna(d) else d.date().isoformat()


def num(x):
    m = re.search(r"\d[\d,]*\.?\d*(?:E\d+)?", str(x or ""))
    return float(m.group().replace(",", "")) if m else None


def band(text):
    n = [float(v.replace(",", "")) for v in re.findall(r"\d[\d,]*(?:\.\d+)?", str(text or ""))]
    return (n[0], n[-1]) if n else (None, None)


def issue(sym, name, kind, start, end, rng, price=None, listed=None, lot=None):
    lo, hi = band(rng)
    return {"symbol": sym, "name": name, "sme": kind == "SME", "start": start, "end": end, "lo": lo, "hi": hi,
            "issue": price, "listed": listed, "lot": lot, "size": None, "sub": None, "asof": None}


def saved():
    d = pd.read_csv(HERE / "ref/ipo_saved.csv", dtype=str, keep_default_na=False)
    return [issue(r.symbol, r.name_, r.type, r.start, r.end, r.range, num(r.issue), r.listed or None,
                  int(r.lot) if r.lot else None) for r in d.rename(columns={"name": "name_"}).itertuples()]


def live(nse):
    out = {}
    for r in nse("public-past-issues"):
        if r.get("securityType") in ("Equity", "SME"):
            x = issue(r["symbol"], r.get("company") or r.get("companyName"), r["securityType"], day(r.get("ipoStartDate")),
                      day(r.get("ipoEndDate")), r.get("priceRange"), num(r.get("issuePrice")), day(r.get("listingDate")))
            if x["end"]:
                out.setdefault(x["symbol"], x)
    for path in ("all-upcoming-issues?category=ipo", "ipo-current-issue"):
        for r in nse(path):
            kind = "SME" if "SME" in (r.get("series"), r.get("segment")) else "Equity"
            if kind == "Equity" and r.get("series") not in ("EQ", None):
                continue                                  # bonds and trusts
            x = issue(r["symbol"], r.get("companyName"), kind, day(r.get("issueStartDate")), day(r.get("issueEndDate")), r.get("issuePrice"))
            if not x["end"]:
                continue
            shares = num(r.get("issueSize"))
            x["size"] = round(shares * x["hi"] / 1e7) if shares and x["hi"] else None
            t = num(r.get("noOfTotalMeantcons")) or num(r.get("noOfTime"))
            x["sub"] = {"Total": round(t, 2)} if t is not None else None
            out[x["symbol"]] = x
    return list(out.values())


def details(nse, x):
    """Lot size and category-wise subscription for an open issue."""
    d = nse(f"ipo-detail?symbol={x['symbol']}&series={'SME' if x['sme'] else 'EQ'}")
    for i in (d.get("issueInfo") or {}).get("dataList") or []:
        if str(i.get("title")).strip().lower() in ("bid lot", "lot size", "minimum order quantity") and num(i.get("value")):
            x["lot"] = int(num(i["value"])); break
    cat = d.get("activeCat") or {}
    rows, key = (cat.get("dataList"), "noOfTotalMeant") if cat.get("dataList") else (d.get("bidDetails") or [], "noOfTime")
    sub = {}
    for r in rows:
        n = {"1": "QIB", "2": "NII", "3": "Retail"}.get(str(r.get("srNo"))) or ("Total" if r.get("category") == "Total" else None)
        if n and num(r.get(key)) is not None:
            sub[n] = round(num(r[key]), 2)
    if sub:
        x["sub"] = {**(x["sub"] or {}), **sub}
    m = re.search(r"\d{1,2}-\w{3}-\d{4} \d\d:\d\d", str(cat.get("updateTime")))
    x["asof"] = m.group() if m else None


def add_days(iso, n, holidays):
    d = dt.date.fromisoformat(iso)
    while n:
        d += dt.timedelta(days=1)
        n -= d.weekday() < 5 and d.isoformat() not in holidays
    return d.isoformat()


def load_prices(eod, issues, bhavs):
    """Daily bars since listing for each issue, main board or SME."""
    out = {}
    for x in issues:
        s, frames = x["symbol"], []
        for suffix in ("", "_sme"):
            f = Path(eod) / "daily" / f"{s.lower()}{suffix}.csv"
            if f.exists():
                frames.append(pd.read_csv(f, usecols=["Date", "Open", "High", "Low", "Close"]))
        for iso, b in bhavs:
            r = b[b.s == s]
            if len(r):
                frames.append(r[["Open", "High", "Low", "Close"]].head(1).assign(Date=iso))
        if frames:
            d = pd.concat(frames).drop_duplicates("Date", keep="last").sort_values("Date")
            d = d[d.Date >= x["listed"]] if x["listed"] else d
            if len(d):
                out[s] = d
    return out


def bands(get, today):
    for i in range(7):
        raw = get(f"https://nsearchives.nseindia.com/content/equities/sec_list_{today - dt.timedelta(days=i):%d%m%Y}.csv")
        if raw:
            d = pd.read_csv(io.BytesIO(raw), dtype=str); d.columns = d.columns.str.strip()
            return {str(a).strip(): int(float(b)) for a, b in zip(d["Symbol"], d["Band"]) if re.fullmatch(r"\s*\d+(\.0+)?\s*", str(b))}
    return {}


def results(nse, today):
    q = f"corporate-board-meetings?index=equities&from_date={today:%d-%m-%Y}&to_date={today + dt.timedelta(days=45):%d-%m-%Y}"
    out = {}
    for r in nse(q):
        d = day(r.get("bm_date"))
        if d and re.search("result", f"{r.get('bm_purpose')} {r.get('bm_desc')}", re.I):
            out[r["bm_symbol"]] = min(d, out.get(r["bm_symbol"], d))
    return out


def build(eod, cls, stocks, last_day, bhavs=(), online=False, get=None, nse=None, now=None, issues_out=None):
    now = now or dt.datetime.now(IST)
    today, note, feed = now.date(), None, None
    def attempt(what, fn, default):
        try:
            return fn()
        except Exception as e:
            print(f"  IPO page: {what} not available: {e!r}"[:200]); return default
    issues = None
    if online:
        feed = nse or attempt("NSE site", Nse, None)
        issues = feed and attempt("issue calendar", lambda: live(feed), None)
    source = "live" if issues else "saved"
    issues = issues or saved()
    if issues_out is not None:
        issues_out.extend(issues)
    try:
        hol = {dt.datetime.strptime(k, "%d-%b-%Y").date().isoformat() for k in json.loads((Path(eod) / "meta.json").read_text())["holidays"]}
    except Exception:
        hol = set()
    t = today.isoformat()
    cal, pending = [], []
    for x in issues:
        x["expected"] = x["listed"] or add_days(x["end"], 3, hol)
        if x["end"] >= t:
            if source == "live" and x["start"] <= t:
                attempt(x["symbol"] + " detail", lambda: details(feed, x), None)
            cal.append(x)
        elif t <= x["expected"] or (not x["listed"] and add_days(x["expected"], 3, hol) >= t):
            pending.append(x)
    floor = (dt.date.fromisoformat(last_day) - dt.timedelta(days=WINDOW)).isoformat()
    recent = [x for x in issues if x["listed"] and floor <= x["listed"] <= last_day]
    px = load_prices(eod, recent, bhavs)
    circuit = attempt("circuit limits", lambda: bands(get, today), {}) if online and get else {}
    due = attempt("results dates", lambda: results(feed, today), {}) if source == "live" else {}
    # Leading industries: median 60-session gain of liquid stocks, top ten
    k, g = stocks["gains"].index(60), {}
    for r in stocks["rows"]:
        if r[9][k] is not None:
            g.setdefault(stocks["industries"][r[2]], []).append(r[9][k])
    lead = sorted((i for i in g if len(g[i]) >= 5), key=lambda i: -pd.Series(g[i]).median())[:10]
    info = cls.set_index("symbol").industry.to_dict()
    rows = []
    for x in recent:
        d = px.get(x["symbol"])
        if d is None:
            continue
        c, first, top = float(d.Close.iloc[-1]), float(d.Close.iloc[0]), float(d.High.max())
        below, vs = 100 * (1 - c / top), 100 * (c / first - 1)
        state = "avoid" if c < first else "strong" if below <= NEAR_HIGH and len(d) > 1 else "watch"
        ind = info.get(x["symbol"], "")
        rows.append({"symbol": x["symbol"], "name": x["name"], "sme": x["sme"], "listed": x["listed"], "industry": ind,
                     "lead": ind in lead, "issue": x["issue"], "close": round(c, 2), "days": len(d), "state": state,
                     "chg": round(100 * (c / float(d.Close.iloc[-2]) - 1), 2) if len(d) > 1 else None,
                     "vsIssue": round(100 * (c / x["issue"] - 1), 1) if x["issue"] else None, "vsListing": round(vs, 1),
                     "below": round(below, 1), "band": circuit.get(x["symbol"]), "results": due.get(x["symbol"]),
                     "spark": [round(float(v), 2) for v in d.Close]})
    print(f"IPO page: {source} calendar, {len(cal)} open or upcoming, {len(rows)} recent listings")
    return {"made": now.isoformat(timespec="minutes"), "prices": last_day, "source": source, "window": WINDOW, "near": NEAR_HIGH,
            "holidays": sorted(hol), "lead": lead, "calendar": cal, "listings": pending, "recent": rows}
