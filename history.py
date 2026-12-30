#!/usr/bin/env python3
"""The board's own price history. Everything after the base comes from NSE.

  history/base.xz        prices up to the base date, already adjusted for splits and bonuses
  history/index_base.csv.gz, symbols.csv     index levels, and each stock's ISIN, at the base date
  history/days/*.csv.gz  one raw NSE file per session since then, never edited
  history/index_days.csv index levels since then
  history/actions.csv    splits, bonuses and consolidations since then, from NSE
  history/checked.csv    big price jumps that were looked up, and what NSE says about them

`python history.py` fetches whatever is missing. Prices are adjusted when they are read,
so a late or corrected action needs one new line in actions.csv and nothing else.
"""
import datetime as dt, gzip, io, json, lzma, re, time, zipfile
from pathlib import Path
import numpy as np
import pandas as pd

HERE = Path(__file__).parent
ROOT = HERE / "history"
SITE = "https://nsearchives.nseindia.com/content"
UA = {"User-Agent": "Mozilla/5.0 (personal market breadth research)"}
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
JUMP = (0.7, 1.45)          # a one-session move outside this needs an explanation
OHLC = ["Open", "High", "Low", "Close"]


class Down(Exception):
    """NSE could not be reached. Different from a file that does not exist."""


def fetch(url, strict=False):
    import requests
    for i in range(3):
        try:
            r = requests.get(url, headers=UA, timeout=40)
            if r.status_code == 404:
                return None
            r.raise_for_status()
            return r.content
        except requests.RequestException as e:
            err = e
            time.sleep(4 * (i + 1))
    if strict:
        raise Down(f"{url}: {err}")
    print("  could not fetch", url, err)
    return None


# ---------- base file: small integers, split into byte planes, then compressed ----------
def save_base(path, close, high, low, vol):
    """Each argument is a table of sessions by stock, NaN where a stock did not trade."""
    miss = close.isna().values
    p = lambda d: np.rint(d * 100)
    c = p(close).ffill()
    exp = np.where(vol.fillna(0) > 0, np.floor(np.log10(np.maximum(vol.fillna(0), 1))) - 2, 0).clip(0)
    arrays = {"c": c.diff().fillna(c).fillna(0).values.astype("<i4"), "h": (p(high) - p(close)).fillna(0).values.astype("<i4"),
              "l": (p(close) - p(low)).fillna(0).values.astype("<i4"), "v": np.rint(vol.fillna(0) / 10 ** exp).values.astype("<i2"), "e": exp.astype("i1")}
    head = json.dumps({"dates": list(close.index), "symbols": list(close.columns)}).encode()
    blob = [len(head).to_bytes(4, "little"), head, np.packbits(miss).tobytes()]
    for a in arrays.values():
        a = np.ascontiguousarray(a.T)
        blob.append(a.view("u1").reshape(-1, a.itemsize).T.tobytes())
    Path(path).write_bytes(lzma.compress(b"".join(blob), preset=6))


def load_base(path):
    b = lzma.decompress(Path(path).read_bytes())
    n = int.from_bytes(b[:4], "little"); head = json.loads(b[4:4 + n]); at = 4 + n
    T, S = len(head["dates"]), len(head["symbols"]); k = (T * S + 7) // 8
    miss = np.unpackbits(np.frombuffer(b, "u1", k, at))[:T * S].reshape(T, S).astype(bool); at += k
    out = {}
    for name, t in (("c", "<i4"), ("h", "<i4"), ("l", "<i4"), ("v", "<i2"), ("e", "i1")):
        w = np.dtype(t).itemsize
        out[name] = np.ascontiguousarray(np.frombuffer(b, "u1", T * S * w, at).reshape(w, -1).T).view(t).reshape(S, T).T; at += T * S * w
    c = out["c"].astype("i8").cumsum(axis=0)
    r, s = np.nonzero(~miss)
    pick = lambda a: a[r, s]
    return pd.DataFrame({"Date": np.array(head["dates"], object)[r], "s": np.array(head["symbols"], object)[s], "High": pick(c + out["h"]) / 100,
                         "Low": pick(c - out["l"]) / 100, "Close": pick(c) / 100, "Volume": pick(out["v"].astype("f8") * 10.0 ** out["e"])}), head["dates"]


# ---------- NSE files ----------
def parse_bhav(raw):
    """Company shares only: no funds, bonds, trusts or rights entitlements. SME symbols end in .SM"""
    z = zipfile.ZipFile(io.BytesIO(raw))
    b = pd.read_csv(z.open(z.namelist()[0]))
    isin = b.ISIN.astype(str)
    b = b[b.SctySrs.isin(["EQ", "BE", "BZ", "SM", "ST", "SZ"]) & isin.str.startswith("INE") & (isin.str[7:9] == "01")]
    s = b.TckrSymb + np.where(b.SctySrs.isin(["SM", "ST", "SZ"]), ".SM", "")
    d = pd.DataFrame({"s": s, "isin": b.ISIN, "Open": b.OpnPric, "High": b.HghPric, "Low": b.LwPric, "Close": b.ClsPric, "Volume": b.TtlTradgVol})
    return d[d.Close > 0].drop_duplicates("s").sort_values("s")


def parse_indices(raw):
    d = pd.read_csv(io.BytesIO(raw)); d.columns = d.columns.str.strip()
    v = d[["Open Index Value", "High Index Value", "Low Index Value", "Closing Index Value"]].apply(pd.to_numeric, errors="coerce")
    v.columns = OHLC
    v = v.apply(lambda c: c.fillna(v.Close))
    v.insert(0, "name", d["Index Name"].str.strip().str.lower())
    return v.dropna().drop_duplicates("name")


def factor(subject):
    """Price multiplier for older bars, or 1 if the action does not change the share count."""
    t, f = " ".join(str(subject).lower().split()), 1.0
    m = re.search(r"bonus[^0-9]*(\d+)\s*:\s*(\d+)", t)
    if m and not re.search(r"debenture|preference|ncrps|ncd|warrant", t):
        a, b = int(m[1]), int(m[2])
        f *= b / (a + b)
    m = re.search(r"from\s*r[se]\.?\s*([\d.]+).*?\bto\s*r[se]\.?\s*([\d.]+)", t)
    if m and re.search(r"split|sub-?\s?division|consolidat", t) and float(m[1]) and float(m[2]):
        f *= float(m[2]) / float(m[1])
    return f


def day(x):
    d = pd.to_datetime(str(x).title(), format="%d-%b-%Y", errors="coerce")
    return None if pd.isna(d) else d.date().isoformat()


def table(name, cols):
    f = ROOT / name
    return pd.read_csv(f, dtype=str, keep_default_na=False) if f.exists() else pd.DataFrame(columns=cols)


def put(name, d):
    d.to_csv(ROOT / name, index=False, lineterminator="\n")


ACT = ["symbol", "ex", "factor", "subject"]


# ---------- daily update ----------
def update(today=None, get=fetch, nse=None):
    now = dt.datetime.now(IST)
    today = today or now.date()
    base = json.loads((ROOT / "state.json").read_text())
    (ROOT / "days").mkdir(exist_ok=True)       # git does not keep empty folders
    have = {f.name[:10] for f in (ROOT / "days").glob("*.csv.gz")}
    last = max(have | {base["base"]})
    d = max(dt.date.fromisoformat(base["base"]) + dt.timedelta(days=1), dt.date.fromisoformat(last) - dt.timedelta(days=7))
    added = []
    try:
        while d <= today:                       # weekends too: NSE runs a few special sessions
            iso = d.isoformat()
            if iso not in have:
                ix = get(f"{SITE}/indices/ind_close_all_{d:%d%m%Y}.csv", True)
                raw = ix and get(f"{SITE}/cm/BhavCopy_NSE_CM_0_0_0_{d:%Y%m%d}_F_0000.csv.zip", True)
                if ix and raw:
                    b, i = parse_bhav(raw), parse_indices(ix)
                    if len(b) < 1000 or "nifty 50" not in set(i.name):
                        raise ValueError(f"{iso}: file looks incomplete ({len(b)} stocks)")
                    old = table("index_days.csv", ["Date", "name"] + OHLC)
                    i.insert(0, "Date", iso)
                    put("index_days.csv", pd.concat([old[old.Date != iso], i.astype(str)]).sort_values(["Date", "name"], kind="stable"))
                    buf = io.BytesIO()
                    with gzip.GzipFile(fileobj=buf, mode="wb", mtime=0) as g:
                        g.write(b.to_csv(index=False, lineterminator="\n").encode())
                    (ROOT / "days" / f"{iso}.csv.gz").write_bytes(buf.getvalue())
                    added.append(iso)
                    print("  added", iso, len(b), "stocks")
            d += dt.timedelta(days=1)
    except (Down, ValueError, KeyError, zipfile.BadZipFile) as e:
        print("  stopped, will continue next run:", e)         # never skip a session and carry on
    if nse is None:
        try:
            from ipos import Nse
            nse = Nse()
        except Exception as e:
            print("  NSE site not available:", repr(e)[:150])
    if nse:
        actions(nse, base, today)
        holidays(nse)
    if added:
        names(get)
    print("History to", max({f.name[:10] for f in (ROOT / "days").glob("*.csv.gz")} | {base["base"]}), "·", len(added), "new sessions")
    return added


def add_actions(rows):
    if rows:
        d = pd.concat([table("actions.csv", ACT), pd.DataFrame(rows, columns=ACT)])
        put("actions.csv", d.drop_duplicates(["symbol", "ex", "factor"]).sort_values(["ex", "symbol"], kind="stable"))


def actions(nse, base, today):
    """Splits and bonuses by date, then a lookup for any large jump they do not explain."""
    start = max(base["base"], (dt.date.fromisoformat(base.get("actions_to", base["base"])) - dt.timedelta(days=10)).isoformat())
    a, ok = dt.date.fromisoformat(start), True
    for index, tail in (("equities", ""), ("sme", ".SM")):
        try:
            rows = []
            for r in nse(f"corporates-corporateActions?index={index}&from_date={a:%d-%m-%Y}&to_date={today:%d-%m-%Y}") or []:
                f, ex = factor(r.get("subject")), day(r.get("exDate"))
                if f != 1 and ex and ex > base["base"]:
                    rows.append([r["symbol"] + tail, ex, f"{f:.10g}", str(r["subject"]).strip()])
            add_actions(rows)
        except Exception as e:
            ok = False
            print(f"  {index} actions not available:", repr(e)[:150])
    if ok:
        base["actions_to"] = today.isoformat()
        (ROOT / "state.json").write_text(json.dumps(base) + "\n")
    done = table("checked.csv", ["symbol", "date", "move", "reason"])
    h = load(raw_jumps=True)
    seen, new = set(zip(done.symbol.map(h["renamed"]).fillna(done.symbol), done.date)), []
    for s, iso, ratio in jumps(h):
        if (s, iso) in seen:
            continue
        try:
            sme = s.endswith(".SM")
            found = nse(f"corporates-corporateActions?index={'sme' if sme else 'equities'}&symbol={s.replace('.SM', '').replace('&', '%26')}") or []
        except Exception as e:
            print("  could not look up", s, repr(e)[:120]); continue
        near = lambda x: x and abs((dt.date.fromisoformat(x) - dt.date.fromisoformat(iso)).days) <= 20
        close = [r for r in found if near(day(r.get("exDate")) or day(r.get("recDate")))]
        fix = [r for r in close if factor(r.get("subject")) != 1]
        f = float(np.prod([factor(r["subject"]) for r in fix])) if fix else 1
        if fix and abs(np.log(ratio / f)) < .35:      # some, like consolidations, carry no ex-date
            add_actions([[s, iso, f"{factor(r['subject']):.10g}", str(r["subject"]).strip()] for r in fix])
            why = "adjusted: " + "; ".join(str(r["subject"]).strip() for r in fix)
        else:
            why = "; ".join(str(r.get("subject")).strip() for r in close) or "no action listed, kept as a real move"
        new.append([s, iso, f"{ratio:.3f}", why])
        print(f"  {s} {iso} moved x{ratio:.2f}: {why}")
    if new:
        put("checked.csv", pd.concat([done, pd.DataFrame(new, columns=done.columns)]))


def names(get):
    """Company names for listings that are not in ref/classification.csv yet."""
    raw = get(f"{SITE}/equities/EQUITY_L.csv")
    if raw:
        d = pd.read_csv(io.BytesIO(raw), dtype=str, keep_default_na=False); d.columns = d.columns.str.strip()
        have = set(pd.read_csv(HERE / "ref/classification.csv", keep_default_na=False).symbol) | set(pd.read_csv(ROOT / "symbols.csv", keep_default_na=False).symbol)
        d = d[~d.SYMBOL.str.strip().isin(have)]
        put("new_names.csv", pd.DataFrame({"symbol": d.SYMBOL.str.strip(), "name": d["NAME OF COMPANY"].str.strip()}).sort_values("symbol"))


def holidays(nse):
    try:
        got = {day(r["tradingDate"]) for r in nse("holiday-master?type=trading")["CM"]} - {None}
        put("holidays.csv", pd.DataFrame({"date": sorted(got | set(table("holidays.csv", ["date"]).date))}))
    except Exception as e:
        print("  holiday list not available:", repr(e)[:120])


# ---------- reading ----------
def renames(days, known):
    """Old symbol -> new symbol, when the same ISIN carries on under another name."""
    first, last, isin = {}, {}, {}
    for s, i in known.items():
        isin.setdefault(i, []).append(s); first[s] = last[s] = ""
    for iso, b in days:
        for s, i in zip(b.s, b["isin"]):
            if s not in first:
                first[s] = iso
                isin.setdefault(i, []).append(s)
            last[s] = iso
    out = {}
    for names in isin.values():
        names = sorted(set(names), key=lambda s: (first[s], last[s]))
        for a, b in zip(names, names[1:]):
            if first[b] and last[a] < first[b]:
                out[a] = b
    for a in out:                               # follow chains of renames
        while out[a] in out:
            out[a] = out[out[a]]
    return out


def load(bars=None, raw_jumps=False):
    """Adjusted prices for every stock. Returns a dict: px, index, known, renamed, held."""
    state = json.loads((ROOT / "state.json").read_text())
    base, dates = load_base(ROOT / "base.xz")
    files = sorted((ROOT / "days").glob("*.csv.gz"))
    if bars:
        keep = set((dates + [f.name[:10] for f in files])[-bars:])
        base = base[base.Date.isin(keep)]
    days = [(f.name[:10], pd.read_csv(f, keep_default_na=False)) for f in files]
    known = pd.read_csv(ROOT / "symbols.csv", keep_default_na=False).set_index("symbol")["isin"].to_dict() if (ROOT / "symbols.csv").exists() else {}
    ren = renames(days, known)
    cols = ["Date", "s", "High", "Low", "Close", "Volume"]
    px = pd.concat([base] + [b.assign(Date=iso)[cols] for iso, b in days], ignore_index=True)
    if ren:
        px["s"] = px.s.map(ren).fillna(px.s)
        px = px.drop_duplicates(["s", "Date"], keep="last")
    act = table("actions.csv", ACT)
    act["symbol"] = act.symbol.map(ren).fillna(act.symbol)
    act["factor"] = act.factor.astype(float)
    for (s, ex), f in act[act.ex > state["base"]].groupby(["symbol", "ex"]).factor.prod().items():
        rows = px.index[px.s == s]
        d = px.loc[rows]
        before, after = d[d.Date < ex].sort_values("Date"), d[d.Date >= ex].sort_values("Date")
        if before.empty or after.empty:
            continue
        ratio = after.Close.iloc[0] / before.Close.iloc[-1]
        if abs(np.log(ratio / f)) > .35:
            print(f"  not applied, price did not move with it: {s} {ex} x{f:.3g}, moved x{ratio:.2f}"); continue
        px.loc[before.index, ["High", "Low", "Close"]] *= f
        px.loc[before.index, "Volume"] /= f
    out = {"px": px, "known": set(known), "renamed": ren, "days": [i for i, _ in days], "base": state["base"]}
    if raw_jumps:
        return out
    done = table("checked.csv", ["symbol", "date"])
    seen = set(zip(done.symbol.map(ren).fillna(done.symbol), done.date))
    out["held"] = sorted({s for s, iso, _ in jumps(out) if (s, iso) not in seen})
    if out["held"]:
        print("  held out until NSE explains the jump:", ", ".join(out["held"]))
        out["px"] = px[~px.s.isin(out["held"])]
    ix = pd.concat([pd.read_csv(ROOT / "index_base.csv.gz"), table("index_days.csv", ["Date", "name"] + OHLC).astype({c: float for c in OHLC})])
    out["index"] = {n: g.drop_duplicates("Date", keep="last").set_index("Date")[OHLC].sort_index() for n, g in ix.groupby("name")}
    return out


def jumps(h):
    if not h["days"]:
        return []
    d = h["px"]
    recent = d[d.s.isin(set(d.s[d.Date > h["base"]]))].sort_values(["s", "Date"], kind="stable")
    ratio = recent.Close / recent.groupby("s").Close.shift()
    hit = (recent.Date > h["base"]) & ((ratio < JUMP[0]) | (ratio > JUMP[1]))
    return list(zip(recent.s[hit], recent.Date[hit], ratio[hit]))


if __name__ == "__main__":
    update()
