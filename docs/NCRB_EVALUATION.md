# Registered cases and district forecasts

The state selector uses the 36 state and union territory rows in [Rajya Sabha answer 407, Annexure I, page 3](https://sansad.in/getFile/annex/269/AU407_UbEvYl.pdf?source=pqars#page=3), dated 3 December 2025. Arrays in `frontend/src/data/registeredCases.json` follow the year order 2021, 2022, 2023. The IPC and special and local law counts sum to the registered case count for each region and year. National totals are 6,096,310, 5,824,946 and 6,241,569.

Registered cases depend on reporting and recording practices. These state aggregates cannot validate the district forecasts. For that comparison, obtain 2023 district observations with matching boundaries and the same category definitions as the district training panel. Never rename an IPC-only or IPC + SLL total to the panel target.

## Historical holdout

Run `python evaluate_ncrb_holdout.py` from `backend` with the project environment. The script replays the model pipelines in memory. It uses 2017 history for lagged features, fits on 2,876 rows through 2021 and evaluates 733 rows in 2022. It leaves existing model and forecast files alone.

| 2022 district count metric | Ensemble | Previous year's count |
| --- | ---: | ---: |
| Mean absolute error | 623.6 | 722.6 |
| Root mean squared error | 1,548.7 | 2,094.2 |
| R² on original scale | 0.7832 | 0.6035 |
| Within 25% | 59.21% | 59.75% |
| Within 50% | 81.45% | 82.67% |

The ensemble reduced mean absolute error by 13.7%. The previous-year baseline put slightly more predictions within both percentage bands. The three-tier classifier achieved 81.86% accuracy and 0.8195 macro F1. The binary high-volume classifier achieved 74.53% precision and 79.40% recall. These numbers describe a single historical test year and do not establish present-day accuracy or risk for individual routes.
