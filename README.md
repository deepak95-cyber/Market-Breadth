# NSE Breadth Board

A market breadth dashboard for Indian stocks that updates itself after each close.

## Put it online

1. Create a new GitHub repository and upload everything in this folder, including the hidden `.github` folder.
2. In the repository, open Settings, then Pages, and set Source to **GitHub Actions**.
3. Open the Actions tab, choose **Update breadth board** and press **Run workflow**.

The address appears on the finished run. It then rebuilds at 20:15 and 23:00 IST on weekdays. GitHub pauses schedules on public repositories after 60 days without a commit; press Enable in the Actions tab to resume.

## Run it on your own computer

    pip install pandas numpy requests
    git clone --depth 1 https://github.com/BennyThadikaran/eod2_data
    python build.py --eod eod2_data --topup
    python -m http.server -d site

Then open http://localhost:8000.

## Where things are

| File | What it does |
|---|---|
| `build.py` | Every calculation. The liquidity cut, windows and market read rule are near the top. |
| `ref/classification.csv` | Stocks covered and their NSE industry. Add a line here for a new listing. |
| `ipos.py` | The IPO page: NSE's issue calendar and subscription, and the strong, watch and avoid rule. |
| `ref/index_members.csv` | Nifty 50, Midcap 150 and Smallcap 250 members, used only when NSE's lists cannot be read. |
| `ref/ipo_saved.csv` | Issue list used only when NSE's feed cannot be read. |
| `site/index.html`, `site/app.js` | The Breadth tab. |
| `sectors.py` | Sectors and Sub-sectors: scores, leaders, rotation. The rules are near the top. |
| `site/sectors.html`, `site/subsectors.html`, `site/sectors.js`, `site/base.css` | The Sectors and Sub-sectors tabs. |
| `site/ipos.html`, `site/ipos.js` | The IPOs tab. |

## Data

History comes from `eod2_data`, refreshed weekly and adjusted for splits and bonuses. `--topup` adds the sessions since then from NSE's daily bhavcopy and index files. A stock that jumps 45% up or 30% down in one of those sessions is held out until the weekly refresh, since it is usually a split. NSE data has its own terms of use, so check them before you publish it widely or charge for it.
