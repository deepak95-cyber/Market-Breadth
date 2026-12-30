"""Two sections: industries ranked by score, and the strongest parts inside the top 7.

The definitions follow the layout and rules that TradeMatrix shows publicly. It does not
publish the weights of its score, so WEIGHTS is a fit to what its page showed for one day.
"""
from pathlib import Path
import numpy as np
import pandas as pd

HERE = Path(__file__).parent
TOP, MIN_GROUP, MIN_PART = 7, 5, 3
WEIGHTS = {"leaders": .20, "m1": .25, "near": .35, "setup": .20}     # percentile ranks across industries
PART = {"rs": .5, "a50": .3, "m1": .2}
NEAR = 15               # "near 52W high": close within this % of the highest close in a year
PARENT = {"Pharma & Healthcare": "Pharma & Health", "Hospitals & Diagnostics": "Pharma & Health", "Defence & Aerospace": "Industrials",
          "Industrial Products & Machinery": "Industrials", "Construction & Infrastructure": "Industrials", "Transport & Logistics": "Industrials",
          "Commercial Services": "Industrials", "Power & Utilities": "Utilities", "Auto & Auto Parts": "Consumer", "Textiles & Apparel": "Consumer",
          "Consumer Durables": "Consumer", "Retail & E-commerce": "Consumer", "Hotels, Travel & Leisure": "Consumer", "Media & Entertainment": "Consumer",
          "Education & Consumer Services": "Consumer", "Chemicals": "Materials", "Metals & Mining": "Materials", "Cement & Building Materials": "Materials",
          "Paper & Forest Products": "Materials", "Banks": "Financials", "NBFC & Finance": "Financials", "Capital Markets": "Financials", "Insurance": "Financials",
          "IT Software": "IT", "IT Services": "IT", "IT Hardware": "IT", "Telecom": "Telecom", "Oil, Gas & Coal": "Energy", "Realty": "Realty"}
SECTOR = {"Healthcare": "Pharma & Healthcare", "Automobile and Auto Components": "Auto & Auto Parts", "Textiles": "Textiles & Apparel", "Chemicals": "Chemicals",
          "Capital Goods": "Industrial Products & Machinery", "Construction": "Construction & Infrastructure", "Construction Materials": "Cement & Building Materials",
          "Metals & Mining": "Metals & Mining", "Forest Materials": "Paper & Forest Products", "Power": "Power & Utilities", "Utilities": "Power & Utilities",
          "Oil, Gas & Consumable Fuels": "Oil, Gas & Coal", "Realty": "Realty", "Telecommunication": "Telecom", "Consumer Durables": "Consumer Durables",
          "Media, Entertainment & Publication": "Media & Entertainment", "Diversified": "Diversified"}
INDUSTRY = {"Banks": "Banks", "Capital Markets": "Capital Markets", "Insurance": "Insurance", "Finance": "NBFC & Finance", "Fintech": "NBFC & Finance",
            "IT - Software": "IT Software", "IT - Services": "IT Services", "IT - Hardware": "IT Hardware", "Retailing": "Retail & E-commerce",
            "Leisure Services": "Hotels, Travel & Leisure", "Other Consumer Services": "Education & Consumer Services", "Commercial Services & Supplies": "Commercial Services",
            "Engineering Services": "Commercial Services", "Transport Services": "Transport & Logistics", "Transport Infrastructure": "Transport & Logistics",
            "Agricultural, Commercial & Construction Vehicles": "Auto & Auto Parts"}
BASIC = {"Aerospace & Defense": "Defence & Aerospace", "Explosives": "Defence & Aerospace", "Ship Building & Allied Services": "Defence & Aerospace",
         "Hospital": "Hospitals & Diagnostics", "Healthcare Service Provider": "Hospitals & Diagnostics"}


def groups(cls):
    """Industry and sub-sector for each stock: ref/parts.csv first, then NSE's own classification."""
    d = cls.set_index("symbol")
    g = d.basic.map(BASIC).fillna(d.industry.map(INDUSTRY)).fillna(d.sector.map(SECTOR)).fillna(d.industry)
    own = pd.read_csv(HERE / "ref/parts.csv", keep_default_na=False).set_index("symbol")
    own = own[own.index.isin(d.index)]
    g.update(own.group)
    part = d.basic.copy()
    part.update(own.part)
    return pd.DataFrame({"name": d["name"], "g": g, "part": part})


def snap(p, i, who):
    """One row per liquid stock as of session i. Everything is on closing prices."""
    C, V = p["C"].iloc[:i + 1], p["V"].iloc[:i + 1]
    c = C.iloc[-1]
    back = lambda n: 100 * (c / C.iloc[-1 - n] - 1)
    ma = lambda n: 100 * (c / C.iloc[-n:].mean().where(C.iloc[-n:].count() >= n * .95) - 1)
    q = pd.concat([c / C.iloc[-1 - n] - 1 for n in (63, 126, 189, 252)], axis=1, keys=range(4))
    share = np.array([.4, .2, .2, .2])          # younger stocks are rated on the quarters they have
    raw = ((q.fillna(0) @ share) / (q.notna() @ share)).where(q[0].notna())
    d = pd.DataFrame({"c": c, "d1": back(1), "w1": back(5), "m1": back(21), "high": 100 * (c / C.iloc[-252:].max() - 1), "s20": ma(20), "s50": ma(50),
                      "r10": 100 * (C.iloc[-10:].max() / C.iloc[-10:].min() - 1), "cr": c * V.iloc[-1] / 1e7,
                      "raw": raw})
    d = d[p["liq"].iloc[i] & c.notna()].join(who, how="inner")
    d["rs"] = np.ceil(d.raw.rank(pct=True) * 99).clip(1, 99)
    up = d.s50 > 0
    tight = up & (d.r10 <= 8)
    ext = ~tight & (d.s20 >= 10)
    pull = up & ~tight & ~ext & d.s20.between(-5, 3) & (d.high <= -3)
    d["tag"] = np.where(tight, "tight", np.where(ext, "extended", np.where(pull, "pullback", "")))
    d["a50"], d["near"], d["setup"], d["lead"] = up, d.high >= -NEAR, tight | pull, up & (d.rs >= 80)
    return d


def score(d):
    g = d.groupby("g")
    r = pd.DataFrame({"n": g.size(), "leaders": g.lead.sum(), "m1": g.m1.mean(), "near": g.near.sum(), "setup": g.setup.mean()})
    r = r[r.n >= MIN_GROUP].astype(float)
    r["score"] = sum(w * 100 * r[k].rank(pct=True) for k, w in WEIGHTS.items())
    return r.sort_values(["score", "m1"], ascending=False)


def build(p, cls, bands=None):
    who, N, bands = groups(cls), len(p["C"]) - 1, bands or {}
    x = lambda v, n=1: None if pd.isna(v) else round(float(v), n)
    snaps = {b: snap(p, N - b, who) for b in (0, 1, 5, 10)}
    ranks = {b: score(s) for b, s in snaps.items()}
    order = {b: list(r.index) for b, r in ranks.items()}
    d = snaps[0]
    def stock(s, q):
        return {"s": s, "n": q["name"], "rs": None if pd.isna(q.rs) else int(q.rs), "ckt": bands.get(s, 0 if bands else None), "tag": q.tag,
                "d1": x(q.d1), "w1": x(q.w1), "high": x(q.high), "cr": x(q.cr)}
    pick = lambda t, by, n: [stock(s, q) for s, q in t.sort_values([by, "m1"], ascending=False, na_position="last").head(n).iterrows()]
    size = d.groupby(["g", "part"]).size()
    k = d.sort_values("rs", ascending=False, na_position="last").groupby(["g", "part"]).head(5).groupby(["g", "part"])     # judged on its five strongest stocks
    parts = pd.DataFrame({"n": size, "rs": k.rs.mean(), "a50": 100 * k.a50.mean(), "m1": k.m1.median()})
    parts = parts[(parts.n >= MIN_PART) & parts.rs.notna()]
    parts["score"] = PART["rs"] * parts.rs + PART["a50"] * parts.a50 + PART["m1"] * 100 * parts.m1.rank(pct=True)
    out = []
    for i, (g, r) in enumerate(ranks[0].head(TOP).iterrows()):
        m = d[d.g == g]
        a50 = 100 * m.a50.mean()
        weeks = next((j for j, b in enumerate((0, 5, 10)) if g not in order[b][:TOP]), 3)
        sub = parts.loc[g].sort_values(["score", "m1"], ascending=False).head(3) if g in parts.index.get_level_values(0) else parts.iloc[:0]
        out.append({"name": g, "parent": PARENT.get(g, "Other"), "score": int(round(r.score)), "was": order[1].index(g) + 1 if g in order[1] else None, "weeks": weeks,
                    "n": len(m), "lead": int(m.lead.sum()), "near": int(m.near.sum()), "setup": int(m.setup.sum()),
                    "d1": x(m.d1.mean()), "w1": x(m.w1.mean()), "m1": x(m.m1.mean()),
                    "support": "most of the group is in an uptrend" if a50 >= 65 else "part of the group is in an uptrend" if a50 >= 40 else "only the leaders are moving",
                    "stocks": pick(m[m.near], "w1", 8),
                    "parts": [{"name": n, "n": int(q.n), "score": int(round(q.score)), "m1": x(q.m1), "stocks": pick(m[m.part == n], "rs", 3)} for n, q in sub.iterrows()]})
    print("Industries:", ", ".join(f"{o['name']} {o['score']:.0f}" for o in out))
    return out
