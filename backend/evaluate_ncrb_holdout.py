"""Replay the district evaluation without replacing production forecasts or models."""
import json

import pandas as pd

import train_hybrid_ensemble as ensemble


def evaluate():
    panel = pd.read_csv(ensemble.DATA_DIR / "ncrb_district_2017_2022.csv")
    frame = ensemble.build_enriched_causal_features(panel).dropna(subset=["lag1_log_total"])
    train = frame[frame.year <= 2021].copy().reset_index(drop=True)
    test = frame[frame.year == 2022].copy().reset_index(drop=True)
    regression = ensemble.run_regression_pipeline(train, test)["metrics"]
    classification = ensemble.run_classification_pipeline(train, test)["metrics"]
    binary = ensemble.run_binary_pipeline(train, test)["metrics"]
    return {
        "training_rows": len(train),
        "test_rows": len(test),
        "regression": regression["selected_test_metrics"],
        "persistence": next(row for row in regression["comparison_table"] if row["kind"] == "baseline"),
        "classification": classification["selected_test_metrics"],
        "binary": binary,
    }


if __name__ == "__main__":
    print(json.dumps(evaluate(), indent=2, default=str))
