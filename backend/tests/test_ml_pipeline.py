"""ML pipeline integrity, date parsing, and leakage prevention tests."""

from __future__ import annotations

import json
import os

import pandas as pd

from config import Config


def test_processed_dataset_date_parsing_fixed():
    df = pd.read_csv(Config.DATASET_PATH, low_memory=False)
    assert len(df) == 40980
    base = df[df["is_synthetic_extension"] == 0]
    syn = df[df["is_synthetic_extension"] == 1]
    assert len(base) == 40160
    assert len(syn) == 820

    # Prior broken parser dumped ~27,947 rows into 2022; fixed counts are ~8,760/full year
    yr_counts = base["year"].value_counts().to_dict()
    assert 8700 <= yr_counts[2020] <= 8800
    assert 8700 <= yr_counts[2021] <= 8800
    assert 8700 <= yr_counts[2022] <= 8800
    assert 8700 <= yr_counts[2023] <= 8800
    assert 5000 <= yr_counts[2024] <= 5200

    # Dehradun violent rate should no longer be artificially skewed to ~0.189
    diff = abs(base["is_violent"].mean() - syn["is_violent"].mean())
    assert diff < 0.08


def test_model_bundle_and_metrics_integrity():
    assert os.path.exists(Config.MODEL_PATH)
    assert os.path.exists(Config.METRICS_PATH)

    with open(Config.METRICS_PATH, "r", encoding="utf-8") as fh:
        metrics = json.load(fh)

    forbidden_leakage = {
        "Police Deployed",
        "Case Closed",
        "Date Case Closed",
        "Weapon Used",
        "Victim Age",
        "Victim Gender",
        "Crime Description",
        "Crime Domain",
        "Crime Code",
        "Report Number",
    }
    used = set(metrics["feature_columns"])
    assert len(used.intersection(forbidden_leakage)) == 0
    assert metrics["dataset_audit"]["legacy_date_parse_failures_fixed"] == 24320
    assert metrics["volume_forecast_benchmark"]["candidates"][0]["r2"] > 0.35
    assert os.path.getsize(Config.MODEL_PATH) < 2 * 1024 * 1024  # Compact bundle (<2 MB)
