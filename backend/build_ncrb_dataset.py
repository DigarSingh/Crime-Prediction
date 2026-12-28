"""
ETL Pipeline for Authentic Official NCRB District-Level Crime Datasets.

Sources (read-only inside ../DataSets/):
  1. archive (2): NCRB_Crime_Analysis_2017_2022_with_25Crime_categories_Districtwise.csv
     -> Harmonizes spelling splits by (year, state_code, district_code) and outputs
        backend/data/ncrb_district_2017_2022.csv
  2. archive (3): 01_District_wise_crimes_committed_IPC_{2001_2012,2013,2014}.csv
     -> Drops TOTAL / ZZ TOTAL summary rows, harmonizes core columns, and outputs
        backend/data/ncrb_ipc_2001_2014.csv
     (Note: archive (4) is an exact MD5 duplicate of archive (3) and is skipped.)
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

import pandas as pd

if sys.stdout and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
DATASETS_DIR = BASE_DIR.parent / "DataSets"
OUT_DIR = BASE_DIR / "data"

CATEGORY_COLS_2017_2022 = [
    "murder_homicide",
    "rape_sexual_violence",
    "attempted_rape",
    "assault_modesty",
    "kidnapping_abduction",
    "kidnapping_ransom",
    "human_trafficking",
    "crimes_against_children",
    "pocso_crimes",
    "cruelty_domestic_violence",
    "dowry_crimes",
    "acid_attack",
    "suicide_abetment",
    "hurt_grievous_hurt",
    "juvenile_crimes",
    "cybercrime",
    "cyber_fraud",
    "identity_privacy_crimes",
    "cyber_harassment_threats",
    "online_sexual_obscene_crimes",
    "cheating_fraud",
    "theft_property_crimes",
    "forgery_counterfeiting",
    "immoral_traffic_prostitution",
    "other_ipc_special_laws",
]

VIOLENT_COLS = [
    "murder_homicide",
    "rape_sexual_violence",
    "attempted_rape",
    "kidnapping_abduction",
    "kidnapping_ransom",
    "human_trafficking",
    "acid_attack",
    "hurt_grievous_hurt",
]

WOMEN_CHILD_COLS = [
    "rape_sexual_violence",
    "attempted_rape",
    "assault_modesty",
    "crimes_against_children",
    "pocso_crimes",
    "cruelty_domestic_violence",
    "dowry_crimes",
    "immoral_traffic_prostitution",
]

CYBER_FINANCIAL_COLS = [
    "cybercrime",
    "cyber_fraud",
    "identity_privacy_crimes",
    "cyber_harassment_threats",
    "online_sexual_obscene_crimes",
    "cheating_fraud",
    "forgery_counterfeiting",
]


def _normalize_name(name: str) -> str:
    text = str(name or "").strip()
    text = re.sub(r"\s+", " ", text)
    return text.title()


def _canonical_key(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", str(name or "").lower())


def build_ncrb_2017_2022() -> pd.DataFrame:
    src = DATASETS_DIR / "archive (2)" / "NCRB_Crime_Analysis_2017_2022_with_25Crime_categories_Districtwise.csv"
    if not src.exists():
        raise FileNotFoundError(f"NCRB 2017-2022 dataset not found: {src}")

    df = pd.read_csv(src)
    print(f"Loaded NCRB 2017-2022 raw: {df.shape[0]:,} rows, {df.shape[1]} cols")

    for col in CATEGORY_COLS_2017_2022:
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0.0).clip(lower=0.0)

    df["state_name_clean"] = df["state_name"].map(_normalize_name)
    df["district_name_clean"] = df["district_name"].map(_normalize_name)

    # Canonicalize names per (state_code, district_code) choosing the cleanest/most frequent form
    # This cleanly merges spelling splits like 'S.A.S Nagar' + 'Sas Nagar', 'Bara Banki' + 'Barabanki'
    def pick_canonical(series: pd.Series) -> str:
        counts = series.value_counts()
        top_count = counts.iloc[0]
        tied = [str(k) for k, v in counts.items() if v == top_count]
        # Prefer names without dots or extra abbreviations
        tied.sort(key=lambda s: ("." in s, -len(s)))
        return tied[0]

    state_map = df.groupby("state_code")["state_name_clean"].agg(pick_canonical).to_dict()
    dist_map = df.groupby(["state_code", "district_code"])["district_name_clean"].agg(pick_canonical).to_dict()

    agg_dict = {col: "sum" for col in CATEGORY_COLS_2017_2022}
    agg_dict["registration_circles"] = "nunique"

    grouped = (
        df.groupby(["year", "state_code", "district_code"], as_index=False)
        .agg(agg_dict)
        .rename(columns={"registration_circles": "n_registration_circles"})
    )
    grouped["state_name"] = grouped["state_code"].map(state_map)
    grouped["district_name"] = [
        dist_map[(sc, dc)] for sc, dc in zip(grouped["state_code"], grouped["district_code"])
    ]
    grouped["state_key"] = grouped["state_name"].map(_canonical_key)
    grouped["district_key"] = grouped["district_name"].map(_canonical_key)

    # Recompute rollups
    grouped["total_crimes"] = grouped[CATEGORY_COLS_2017_2022].sum(axis=1)
    grouped["violent_total"] = grouped[VIOLENT_COLS].sum(axis=1)
    grouped["women_child_total"] = grouped[WOMEN_CHILD_COLS].sum(axis=1)
    grouped["cyber_financial_total"] = grouped[CYBER_FINANCIAL_COLS].sum(axis=1)
    grouped["property_total"] = grouped["theft_property_crimes"]

    grouped = grouped.sort_values(["state_code", "district_code", "year"]).reset_index(drop=True)

    # Ensure integer counts where exact
    for col in CATEGORY_COLS_2017_2022 + [
        "total_crimes",
        "violent_total",
        "women_child_total",
        "cyber_financial_total",
        "property_total",
    ]:
        grouped[col] = grouped[col].round().astype(int)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / "ncrb_district_2017_2022.csv"
    grouped.to_csv(out_path, index=False)
    print(
        f"Saved clean NCRB 2017-2022 panel: {out_path} "
        f"({len(grouped):,} district-year rows, {grouped['state_name'].nunique()} states/UTs, "
        f"{grouped[['state_code', 'district_code']].drop_duplicates().shape[0]} districts)"
    )
    return grouped


def build_ncrb_2001_2014() -> pd.DataFrame:
    arch3 = DATASETS_DIR / "archive (3)"
    f01 = arch3 / "01_District_wise_crimes_committed_IPC_2001_2012.csv"
    f13 = arch3 / "01_District_wise_crimes_committed_IPC_2013.csv"
    f14 = arch3 / "01_District_wise_crimes_committed_IPC_2014.csv"

    parts: list[pd.DataFrame] = []
    for path in (f01, f13):
        if not path.exists():
            continue
        df = pd.read_csv(path)
        dist_upper = df["DISTRICT"].astype(str).str.upper().str.strip()
        df = df[~dist_upper.isin({"TOTAL", "ZZ TOTAL", "DELHI UT TOTAL"})].copy()
        part = pd.DataFrame(
            {
                "year": pd.to_numeric(df["YEAR"], errors="coerce"),
                "state_name": df["STATE/UT"].map(_normalize_name),
                "district_name": df["DISTRICT"].map(_normalize_name),
                "murder": pd.to_numeric(df.get("MURDER", 0), errors="coerce").fillna(0),
                "rape": pd.to_numeric(df.get("RAPE", 0), errors="coerce").fillna(0),
                "kidnapping": pd.to_numeric(df.get("KIDNAPPING & ABDUCTION", 0), errors="coerce").fillna(0),
                "robbery": pd.to_numeric(df.get("ROBBERY", 0), errors="coerce").fillna(0),
                "burglary": pd.to_numeric(df.get("BURGLARY", 0), errors="coerce").fillna(0),
                "theft": pd.to_numeric(df.get("THEFT", 0), errors="coerce").fillna(0),
                "riots": pd.to_numeric(df.get("RIOTS", 0), errors="coerce").fillna(0),
                "cheating": pd.to_numeric(df.get("CHEATING", 0), errors="coerce").fillna(0),
                "cruelty_domestic": pd.to_numeric(df.get("CRUELTY BY HUSBAND OR HIS RELATIVES", 0), errors="coerce").fillna(0),
                "total_ipc": pd.to_numeric(df.get("TOTAL IPC CRIMES", 0), errors="coerce").fillna(0),
            }
        )
        parts.append(part)

    if f14.exists():
        df14 = pd.read_csv(f14)
        dist_upper = df14["District"].astype(str).str.upper().str.strip()
        df14 = df14[~dist_upper.isin({"TOTAL", "ZZ TOTAL", "DELHI UT TOTAL"})].copy()
        part14 = pd.DataFrame(
            {
                "year": pd.to_numeric(df14["Year"], errors="coerce"),
                "state_name": df14["States/UTs"].map(_normalize_name),
                "district_name": df14["District"].map(_normalize_name),
                "murder": pd.to_numeric(df14.get("Murder", 0), errors="coerce").fillna(0),
                "rape": pd.to_numeric(df14.get("Rape", 0), errors="coerce").fillna(0),
                "kidnapping": pd.to_numeric(df14.get("Kidnapping & Abduction_Total", 0), errors="coerce").fillna(0),
                "robbery": pd.to_numeric(df14.get("Robbery", 0), errors="coerce").fillna(0),
                "burglary": pd.to_numeric(df14.get("Criminal Trespass/Burglary", df14.get("Burglary", 0)), errors="coerce").fillna(0),
                "theft": pd.to_numeric(df14.get("Theft", 0), errors="coerce").fillna(0),
                "riots": pd.to_numeric(df14.get("Riots", 0), errors="coerce").fillna(0),
                "cheating": pd.to_numeric(df14.get("Cheating", 0), errors="coerce").fillna(0),
                "cruelty_domestic": pd.to_numeric(df14.get("Cruelty by Husband or his Relatives", 0), errors="coerce").fillna(0),
                "total_ipc": pd.to_numeric(df14.get("Total Cognizable IPC crimes", 0), errors="coerce").fillna(0),
            }
        )
        parts.append(part14)

    if not parts:
        raise FileNotFoundError("No NCRB 2001-2014 files found in archive (3).")

    hist = pd.concat(parts, ignore_index=True)
    hist = hist.dropna(subset=["year"])
    hist["year"] = hist["year"].astype(int)
    hist["state_key"] = hist["state_name"].map(_canonical_key)
    hist["district_key"] = hist["district_name"].map(_canonical_key)

    num_cols = ["murder", "rape", "kidnapping", "robbery", "burglary", "theft", "riots", "cheating", "cruelty_domestic", "total_ipc"]
    # Harmonize any spelling variants within same year+state_key+district_key
    hist = (
        hist.groupby(["year", "state_key", "district_key"], as_index=False)
        .agg(
            state_name=("state_name", "first"),
            district_name=("district_name", "first"),
            **{c: (c, "sum") for c in num_cols},
        )
        .sort_values(["state_key", "district_key", "year"])
        .reset_index(drop=True)
    )
    for c in num_cols:
        hist[c] = hist[c].round().astype(int)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / "ncrb_ipc_2001_2014.csv"
    hist.to_csv(out_path, index=False)
    print(
        f"Saved clean NCRB 2001-2014 IPC panel: {out_path} "
        f"({len(hist):,} district-year rows, {hist['year'].min()}-{hist['year'].max()})"
    )
    return hist


if __name__ == "__main__":
    build_ncrb_2017_2022()
    build_ncrb_2001_2014()
