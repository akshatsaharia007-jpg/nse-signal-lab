# Reproducing the experiments

**Unfinished research.** For an offline review, start with the [results audit](../README.md#check-the-results-offline). The notebooks below are archived Google Colab workflows. Review them before granting access to a private Drive. The local requirements file covers the offline audit only.

## With an existing V18 cache

Open [NSE-Forecast-Study.ipynb](../notebooks/NSE-Forecast-Study.ipynb) in a private Colab session. Set `CACHE_FOLDER` to your own monthly parquet files. The default is `/content/drive/MyDrive/Private-NSE-V18/candles`. Run the cells in order. This workflow reads cached historical candles. The study uses the original stock mapping, a ten-minute delay and a fixed exclusive end date of 30 December 2026.

The [manifest](../results/forecast/Manifest.json) records the original versions, seed, features and mapping identifier. The fit window ends before 30 December 2024. The following year screens the models. The final historical year checks the frozen forecasts. The [protocol](../results/forecast/Protocol.txt) defines eligible observations, baselines and uncertainty checks. Each aggregate table retains its original units. The daily sums feed the uncertainty calculations.

## Building a separate private cache

[NSE-V18-1-Recovery.ipynb](../notebooks/NSE-V18-1-Recovery.ipynb) checks monthly checkpoints and can request missing data from Upstox. The archive fixes the original cutoff instead of moving it with the run date. Check your provider access and permitted uses before starting. Enter credentials only in the hidden prompt of your own trusted runtime. Partial or revised historical coverage can change the sample. The cache and generated ZIPs must remain private.

## Earlier notebooks

1. [V18 strategy audit](../notebooks/V18-1-Strategy-Audit.ipynb) takes the original private trainer ZIP and checks the historical research thresholds.
2. [V18 cache research](../notebooks/V18-Cache-Research.ipynb) reruns the corrected ATR calculation and explores alternatives. The published [V18 summaries](../results/v18/) come from this follow-up.
3. [V19 intraday](../notebooks/NSE-V19-Intraday.ipynb) compares same-day exits. Its optional paper recorder is an experimental template. Leave it undeployed. The historical checks failed.

The public archive omits account state, candle files, individual positions, paper logs and generated deployment packages. It retains model parameters used by the source bot and public instrument identifiers. Keep new outputs outside the repository and review every staged change before publishing.
