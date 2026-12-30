# NSE Breadth Board

A market breadth dashboard for Indian stocks that updates itself after each close.

## Put it online

1. Create a new GitHub repository and upload everything in this folder, including the hidden `.github` folder.
2. In the repository, open Settings, then Pages, and set Source to **GitHub Actions**.
3. Open the Actions tab, choose **Update breadth board** and press **Run workflow**.

The address appears on the finished run. It then rebuilds at 20:15 and 23:00 IST on weekdays.

Each run saves the new session into `history/` as a commit, so run `git pull --rebase` before you push changes of your own.

## Run it on your own computer

    pip install pandas numpy requests
    python build.py --update
    python -m http.server -d site

Then open http://localhost:8000.

## Where things are

| File | What it does |
|---|---|
| `build.py` | Every calculation. The liquidity cut, windows and market read rule are near the top. |
| `history.py` | The price store: downloads from NSE, splits and bonuses, renamed companies. |
| `history/` | The prices themselves. Written by the daily run. |
| `ref/classification.csv` | Stocks covered and their NSE industry. New listings count in breadth as "Not yet classified" until you add a line here. |
| `ipos.py` | The IPO page: NSE's issue calendar and subscription, and the strong, watch and avoid rule. |
| `ipo_base.py`, `site/ipobase.js`, `site/ipobase.css` | IPO Base Setup, the first section of the IPO page. Rules are at the top of `ipo_base.py`. |
| `ref/index_members.csv` | Nifty 50, Midcap 150 and Smallcap 250 members, used only when NSE's lists cannot be read. |
| `ref/ipo_saved.csv` | Issue list used only when NSE's feed cannot be read. |
| `site/index.html`, `site/app.js` | The Breadth tab. |
| `leaders.py` | The Top 7 industries and their strongest sub-sectors. Score weights and label rules are near the top. |
| `ref/parts.csv` | Finer groups for those two sections, such as API & CDMO. Add or move a stock here. |
| `site/screener.html`, `site/screener.js` | The Screener tab: industry clusters, momentum, 52-week highs, RS rating. |
| `sectors.py` | Sectors and Sub-sectors: scores, leaders, rotation. The rules are near the top. |
| `site/sectors.html`, `site/subsectors.html`, `site/sectors.js`, `site/base.css` | The Sectors and Sub-sectors tabs. |
| `site/ipos.html`, `site/ipos.js` | The IPOs tab. |

## Data

Nothing outside this repository is needed except NSE itself.

- `history/base.xz` holds prices to 24 December 2026, already adjusted for splits and bonuses. It was seeded once from the open eod2_data archive and is never downloaded again.
- `history/days/` holds one raw NSE file for each session since. About 60 KB a day, 15 MB a year.
- `history/actions.csv` holds splits, bonuses and consolidations from NSE's corporate actions feed. They are applied when prices are read, so a wrong or missing one is fixed by editing one line. `factor` is what older prices are multiplied by: 0.5 for a 1:1 bonus, 0.2 for a split from Rs 10 to Rs 2.
- `history/checked.csv` lists every move above 45% or below 30% in one session and what NSE says about it. If NSE cannot be asked, the stock is left out until it can. Demergers, rights and dividends are not adjusted.

If NSE is down, the run stops at the last good session and the next run fetches what is missing. NSE data has its own terms of use, so check them before you publish it widely or charge for it.

## Journal

`site/journal.html` is a private trading journal on a public page. No trades are in this repository: the
page reads and writes `journal.json` in a separate **private** repository, using an access key that you
paste once per device and that stays in that browser. It refuses to save to a public repository.
`site/data/quotes.json` holds the last close of every NSE stock, which the journal uses to value open trades.
Never commit a journal file or an access key here.

## Menu

`site/nav.js` and `site/nav.css` draw the sidebar on every page. To add a page, add it to the list at the top of `nav.js` and load both files in the new page as the others do.

`site/library.html`, `library.css` and `library.js` are the Trading library. The text is original to this board. The light or dark choice in the sidebar is kept in the browser and applies to every page.

`status.py`, `site/status.js` and `site/status.css` make the Market status block on the Breadth page. Rules and thresholds are in `status.py`.
