# NSE Signal Lab

> **Unfinished · Research only**
>
> Independent student project exploring NSE equity signals. No strategy here has cleared the research criteria for live use. The bot sends Telegram messages and records paper outcomes. It places no orders.

An unfinished quantitative research project exploring machine learning, intraday stock forecasting, backtesting and Telegram-based alerts for Indian equity markets.

Can recent prices and trading volume predict the next move well enough to cover costs? This project combines a Google Apps Script alert bot with five Python notebooks. The latest experiment tested 100 stocks against simple forecasts, including a prediction of zero price change.

## What the tests found

The two-hour model got the direction right **51.99%** of the time. Its average gross directional return was only **+0.0197%**. Deducting the assumed **0.34%** round-trip cost left **−0.3203%** per forecast. Zero price change also produced a lower prediction error at all four horizons.

| Forecast horizon | Observations | Direction correct | Gross mean | Mean after 0.34% |
| --- | ---: | ---: | ---: | ---: |
| 30 minutes | 243,830 | 50.79% | +0.0034% | −0.3366% |
| 60 minutes | 219,447 | 51.51% | +0.0081% | −0.3319% |
| 120 minutes | 170,681 | 51.99% | +0.0197% | −0.3203% |
| Next session | 267,112 | 49.03% | +0.0313% | −0.3087% |

The reserved historical window ran from 30 December 2025 through 29 December 2026. Observations overlap across stocks and times. These means score individual predictions. They do not represent account returns. Earlier experiments used these dates, so fresh forward evidence is still missing.

[Forecast decisions](results/forecast/Decision.csv) · [Methods and timing](results/forecast/Protocol.txt) · [Uncertainty estimates](results/forecast/Uncertainty.csv)

## Earlier experiments

- [V18 corrected study](results/v18/summary.csv) averaged +0.190% net in its filtered sample of 178 positions. Only [two of eight quarters](results/v18/quarters.csv) were positive, five had no positions and profit factor was 1.148. The sample fell short of the 500-position and 1.20 profit factor thresholds. Overnight short execution remains unverified.
- [V19 intraday study](results/v19/Historical.csv) compared three exits on the same 266 positions. The selected fixed-target control averaged −0.286% net and failed [all six historical checks](results/v19/Checks.csv).
- [F1 forecast study](notebooks/NSE-Forecast-Study.ipynb) removed stops and profit targets to isolate prediction quality. All four horizons failed. The V19 and F1 experiments remain separate from the bot.

## Check the results offline

Use Python 3.11+ and Node.js 18+ from the repository root. The checks require no broker account, Telegram credentials or candle downloads. Run Python with assertions enabled.

```sh
python -m pip install -r requirements.txt
python tests/smoke.py
python audit/verify.py
```

The smoke test checks notebook syntax, public data hygiene and the bot's offline tests. The audit checks the frozen symbol mapping, reconciles aggregate tables, recomputes the block bootstrap intervals and verifies the recorded decisions. It writes reports to `output/`. Recreating the original price series and model fits requires a separate private candle cache.

## Explore the project

| Component | Purpose |
| --- | --- |
| [Telegram bot](bot/Code.gs) | V18 scanner, guest access, separate paper reviews and a 15-session daily replay |
| [Bot setup](docs/Bot.md) | Private Apps Script configuration and offline tests |
| [Notebook guide](docs/Research.md) | Reproduce the study using a private cache or review the archived notebooks |
| [Results](results/) | Aggregate tables, assumptions and study decisions |

**Open work** includes a genuinely prospective evaluation, realistic fills and a capital-constrained portfolio test. No live profitability has been demonstrated. This project has no affiliation with the exchange or any broker.
