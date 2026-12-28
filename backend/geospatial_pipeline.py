"""
Geospatial Crime Analysis Pipeline for CrimeSafe AI.

Provides fast BallTree geodesic radius queries, vectorized Haversine distances,
cached reverse/forward geocoding (Nominatim + offline spatial centroid fallback),
authentic local crime-type breakdowns, and data-coverage boundary evaluation.
"""

from __future__ import annotations

import logging
import math
import os
import threading
from typing import Any

import numpy as np
import pandas as pd
import requests
from cachetools import TTLCache
from sklearn.neighbors import BallTree

from config import Config

logger = logging.getLogger(__name__)

EARTH_RADIUS_KM = 6371.0

INDIA_BOUNDS = {
    "min_lat": 6.5,
    "max_lat": 37.5,
    "min_lon": 68.0,
    "max_lon": 97.5,
}


def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in kilometers between two decimal-degree points."""
    p1_lat, p1_lon, p2_lat, p2_lon = map(math.radians, [lat1, lon1, lat2, lon2])
    dlat = p2_lat - p1_lat
    dlon = p2_lon - p1_lon
    a = math.sin(dlat / 2.0) ** 2 + math.cos(p1_lat) * math.cos(p2_lat) * math.sin(dlon / 2.0) ** 2
    c = 2.0 * math.asin(min(1.0, math.sqrt(a)))
    return EARTH_RADIUS_KM * c


def haversine_vectorized(
    lat: float, lon: float, lats_arr: np.ndarray, lons_arr: np.ndarray
) -> np.ndarray:
    """Vectorized great-circle distance in km from a single point to arrays of points."""
    p1_lat = math.radians(lat)
    p1_lon = math.radians(lon)
    p2_lat = np.radians(lats_arr)
    p2_lon = np.radians(lons_arr)
    dlat = p2_lat - p1_lat
    dlon = p2_lon - p1_lon
    a = np.sin(dlat / 2.0) ** 2 + math.cos(p1_lat) * np.cos(p2_lat) * np.sin(dlon / 2.0) ** 2
    a = np.clip(a, 0.0, 1.0)
    return EARTH_RADIUS_KM * 2.0 * np.arcsin(np.sqrt(a))


class GeospatialPipeline:
    def __init__(self, dataset_path: str | None = None) -> None:
        if dataset_path is None:
            dataset_path = Config.DATASET_PATH
            if not os.path.exists(dataset_path):
                dataset_path = Config.RAW_DATASET_PATH

        self.dataset_path = dataset_path
        self.df: pd.DataFrame | None = None
        self.tree: BallTree | None = None
        self.coords_rad: np.ndarray | None = None
        self.localities_centroids: list[dict[str, Any]] = []
        self._centroid_lats: np.ndarray | None = None
        self._centroid_lons: np.ndarray | None = None
        self._lock = threading.RLock()
        self._reverse_cache: TTLCache = TTLCache(maxsize=2048, ttl=3600)
        self._search_cache: TTLCache = TTLCache(maxsize=512, ttl=3600)
        self._load_and_index()

    def reload(self, dataset_path: str | None = None) -> None:
        with self._lock:
            if dataset_path:
                self.dataset_path = dataset_path
            self._reverse_cache.clear()
            self._search_cache.clear()
            self._load_and_index()

    def _load_and_index(self) -> None:
        """Load dataset and build BallTree spatial index."""
        try:
            if not os.path.exists(self.dataset_path):
                logger.error("Dataset file not found: %s", self.dataset_path)
                return

            df = pd.read_csv(self.dataset_path, low_memory=False)
            if "Latitude" not in df.columns or "Longitude" not in df.columns:
                logger.warning("Latitude/Longitude missing in dataset; spatial index disabled.")
                return

            df = df.dropna(subset=["Latitude", "Longitude"]).reset_index(drop=True)
            df["Latitude"] = pd.to_numeric(df["Latitude"], errors="coerce")
            df["Longitude"] = pd.to_numeric(df["Longitude"], errors="coerce")
            df = df.dropna(subset=["Latitude", "Longitude"]).reset_index(drop=True)

            if "is_synthetic_extension" not in df.columns:
                df["is_synthetic_extension"] = 0

            coords_rad = np.radians(df[["Latitude", "Longitude"]].to_numpy(dtype=np.float64))
            self.tree = BallTree(coords_rad, metric="haversine")
            self.coords_rad = coords_rad
            self.df = df

            if {"Locality", "City_Clean", "District", "State"}.issubset(df.columns):
                loc_grp = (
                    df.groupby(["City_Clean", "District", "Locality", "State"])
                    .agg(lat=("Latitude", "mean"), lon=("Longitude", "mean"), count=("Latitude", "count"))
                    .reset_index()
                )
                self.localities_centroids = loc_grp.to_dict("records")
                self._centroid_lats = loc_grp["lat"].to_numpy(dtype=np.float64)
                self._centroid_lons = loc_grp["lon"].to_numpy(dtype=np.float64)
            else:
                self.localities_centroids = []
                self._centroid_lats = None
                self._centroid_lons = None

            logger.info("Geospatial index ready: %d records indexed.", len(df))
        except Exception as exc:
            logger.exception("Failed to initialize GeospatialPipeline: %s", exc)

    @staticmethod
    def validate_coordinates(lat: Any, lon: Any) -> tuple[bool, str]:
        """Validate numeric range and finite bounds for latitude/longitude."""
        try:
            lat_f = float(lat)
            lon_f = float(lon)
        except (ValueError, TypeError):
            return False, "Coordinates must be valid numerical values."

        if not (math.isfinite(lat_f) and math.isfinite(lon_f)):
            return False, "Coordinates must be finite numbers (NaN/Inf rejected)."
        if not (-90.0 <= lat_f <= 90.0):
            return False, f"Latitude {lat_f} is out of valid range [-90, 90]."
        if not (-180.0 <= lon_f <= 180.0):
            return False, f"Longitude {lon_f} is out of valid range [-180, 180]."

        is_in_india = (
            INDIA_BOUNDS["min_lat"] <= lat_f <= INDIA_BOUNDS["max_lat"]
            and INDIA_BOUNDS["min_lon"] <= lon_f <= INDIA_BOUNDS["max_lon"]
        )
        return True, "Valid" if is_in_india else "Outside Indian Geographic Coverage"

    def find_nearest_indexed_locality(self, lat: float, lon: float) -> dict[str, Any] | None:
        if not self.localities_centroids or self._centroid_lats is None or self._centroid_lons is None:
            return None
        dists = haversine_vectorized(lat, lon, self._centroid_lats, self._centroid_lons)
        idx = int(np.argmin(dists))
        res = dict(self.localities_centroids[idx])
        res["distance_km"] = float(dists[idx])
        return res

    def reverse_geocode(self, lat: Any, lon: Any) -> dict[str, Any]:
        """Convert coordinates to locality/district/city/state/country with caching and offline fallback."""
        is_valid, msg = self.validate_coordinates(lat, lon)
        if not is_valid:
            return {"success": False, "error": msg, "consistent": False}

        lat_f = float(lat)
        lon_f = float(lon)
        cache_key = f"{lat_f:.4f},{lon_f:.4f}"
        with self._lock:
            if cache_key in self._reverse_cache:
                return dict(self._reverse_cache[cache_key])

        resolved: dict[str, Any] = {
            "city": "Unknown",
            "district": "Unknown",
            "state": "Unknown",
            "locality": "Unknown",
            "country": "Unknown",
            "display_name": f"{lat_f:.4f}, {lon_f:.4f}",
            "source": "offline",
        }
        nominatim_ok = False

        if Config.ENABLE_EXTERNAL_GEOCODER:
            try:
                headers = {"User-Agent": "CrimeSafe-AI-PublicSafety/3.0 (research-platform)"}
                resp = requests.get(
                    "https://nominatim.openstreetmap.org/reverse",
                    params={"lat": lat_f, "lon": lon_f, "format": "json", "zoom": 16},
                    headers=headers,
                    timeout=3.0,
                )
                if resp.status_code == 200:
                    data = resp.json()
                    addr = data.get("address", {})
                    resolved["country"] = addr.get("country", "India")
                    resolved["state"] = addr.get("state", "Unknown")
                    resolved["district"] = (
                        addr.get("state_district")
                        or addr.get("county")
                        or addr.get("district")
                        or addr.get("city_district")
                        or "Unknown"
                    )
                    resolved["city"] = (
                        addr.get("city")
                        or addr.get("town")
                        or addr.get("municipality")
                        or addr.get("village")
                        or resolved["district"]
                    )
                    resolved["locality"] = (
                        addr.get("suburb")
                        or addr.get("neighbourhood")
                        or addr.get("residential")
                        or addr.get("road")
                        or resolved["city"]
                    )
                    resolved["display_name"] = data.get("display_name", resolved["display_name"])
                    resolved["source"] = "nominatim"
                    nominatim_ok = True
            except Exception as exc:
                logger.debug("Reverse geocode fallback triggered (%s)", exc)

        nearest_loc = self.find_nearest_indexed_locality(lat_f, lon_f)
        if nearest_loc:
            dist_km = nearest_loc["distance_km"]
            if not nominatim_ok or resolved["city"] == "Unknown":
                resolved["city"] = str(nearest_loc["City_Clean"]).title()
                resolved["district"] = str(nearest_loc["District"])
                resolved["state"] = str(nearest_loc["State"])
                resolved["locality"] = str(nearest_loc["Locality"])
                resolved["country"] = "India"
                resolved["display_name"] = (
                    f"{resolved['locality']}, {resolved['district']}, {resolved['city']}, India"
                )
                resolved["source"] = "offline_spatial_index"

            resolved["distance_to_district_center_km"] = round(dist_km, 2)
            resolved["consistent"] = bool(dist_km < 80.0)
        else:
            resolved["consistent"] = nominatim_ok and (resolved["country"] == "India")

        resolved["success"] = True
        resolved["latitude"] = lat_f
        resolved["longitude"] = lon_f

        with self._lock:
            self._reverse_cache[cache_key] = dict(resolved)
        return resolved

    def search_places(self, query: str, limit: int = 6) -> list[dict[str, Any]]:
        """Search indexed Indian localities first, then Nominatim (if enabled)."""
        q = query.strip()
        if len(q) < 2:
            return []

        q_lower = q.lower()
        cache_key = f"{q_lower}:{limit}"
        with self._lock:
            if cache_key in self._search_cache:
                return list(self._search_cache[cache_key])

        matches: list[dict[str, Any]] = []
        for loc in self.localities_centroids:
            label = f"{loc['Locality']}, {loc['City_Clean'].title()}, {loc['State']}"
            if (
                q_lower in str(loc["Locality"]).lower()
                or q_lower in str(loc["City_Clean"]).lower()
                or q_lower in str(loc["District"]).lower()
                or q_lower in str(loc["State"]).lower()
            ):
                matches.append(
                    {
                        "name": label,
                        "locality": str(loc["Locality"]),
                        "city": str(loc["City_Clean"]).title(),
                        "state": str(loc["State"]),
                        "latitude": round(float(loc["lat"]), 6),
                        "longitude": round(float(loc["lon"]), 6),
                        "source": "indexed_locality",
                        "record_count": int(loc["count"]),
                    }
                )
        matches.sort(key=lambda m: m["record_count"], reverse=True)
        results = matches[:limit]

        if len(results) < limit and Config.ENABLE_EXTERNAL_GEOCODER:
            try:
                resp = requests.get(
                    "https://nominatim.openstreetmap.org/search",
                    params={
                        "q": q,
                        "format": "json",
                        "countrycodes": "in",
                        "limit": limit - len(results),
                    },
                    headers={"User-Agent": "CrimeSafe-AI-PublicSafety/3.0 (research-platform)"},
                    timeout=3.0,
                )
                if resp.status_code == 200:
                    for item in resp.json():
                        results.append(
                            {
                                "name": item.get("display_name", q),
                                "locality": item.get("name", q),
                                "city": "",
                                "state": "",
                                "latitude": round(float(item["lat"]), 6),
                                "longitude": round(float(item["lon"]), 6),
                                "source": "nominatim",
                                "record_count": 0,
                            }
                        )
            except Exception as exc:
                logger.debug("Place search Nominatim fallback: %s", exc)

        with self._lock:
            self._search_cache[cache_key] = list(results)
        return results

    def analyze_location(
        self, lat: Any, lon: Any, radii_km: tuple[float, ...] = (0.5, 1.0, 3.0, 5.0)
    ) -> dict[str, Any]:
        """Compute multi-scale BallTree incident counts, density, offense breakdown & coverage."""
        if self.tree is None or self.df is None:
            return {"success": False, "is_sufficient": False, "error": "Spatial index is not loaded."}

        is_valid, msg = self.validate_coordinates(lat, lon)
        if not is_valid:
            return {"success": False, "is_sufficient": False, "error": msg}

        lat_f = float(lat)
        lon_f = float(lon)
        query_rad = np.radians([[lat_f, lon_f]])

        max_radius = max(radii_km)
        indices = self.tree.query_radius(query_rad, r=max_radius / EARTH_RADIUS_KM)[0]

        counts_by_radius: dict[str, int] = {}
        violent_by_radius: dict[str, int] = {}
        density_per_km2: dict[str, float] = {}
        nearest_incidents: list[dict[str, Any]] = []
        crime_type_breakdown: dict[str, float] = {}
        category_breakdown: dict[str, int] = {}
        synthetic_count = 0

        if len(indices) == 0:
            dist_rad, _ = self.tree.query(query_rad, k=1)
            nearest_distance_km = round(float(dist_rad[0][0] * EARTH_RADIUS_KM), 3)
            for r_km in radii_km:
                key = f"{int(r_km * 1000)}m" if r_km < 1.0 else f"{int(r_km)}km"
                counts_by_radius[key] = 0
                violent_by_radius[key] = 0
                density_per_km2[key] = 0.0
        else:
            nearby_df = self.df.iloc[indices].copy()
            dists = haversine_vectorized(
                lat_f,
                lon_f,
                nearby_df["Latitude"].to_numpy(dtype=np.float64),
                nearby_df["Longitude"].to_numpy(dtype=np.float64),
            )
            nearby_df["dist_km"] = dists
            nearest_distance_km = round(float(dists.min()), 3)
            synthetic_count = int((nearby_df["is_synthetic_extension"] == 1).sum())

            for r_km in radii_km:
                key = f"{int(r_km * 1000)}m" if r_km < 1.0 else f"{int(r_km)}km"
                mask = dists <= r_km
                count = int(mask.sum())
                area = math.pi * (r_km**2)
                counts_by_radius[key] = count
                density_per_km2[key] = round(count / area, 2) if area > 0 else 0.0
                if "is_violent" in nearby_df.columns:
                    violent_by_radius[key] = int(nearby_df.loc[mask, "is_violent"].sum())
                else:
                    violent_by_radius[key] = 0

            # Authentic local crime category breakdown from BallTree neighborhood
            if "Category_Normalized" in nearby_df.columns:
                cat_counts = nearby_df["Category_Normalized"].value_counts()
                category_breakdown = {str(k): int(v) for k, v in cat_counts.items()}
                tot = max(1, int(cat_counts.sum()))
                crime_type_breakdown = {str(k): round(float(v) / tot, 3) for k, v in cat_counts.items()}
            elif "Crime Description" in nearby_df.columns:
                desc_counts = nearby_df["Crime Description"].value_counts().head(6)
                tot = max(1, len(nearby_df))
                crime_type_breakdown = {str(k).title(): round(float(v) / tot, 3) for k, v in desc_counts.items()}

            # Top 10 nearest incidents for map pins
            top_nearby = nearby_df.nsmallest(10, "dist_km")
            for _, row in top_nearby.iterrows():
                nearest_incidents.append(
                    {
                        "latitude": float(row["Latitude"]),
                        "longitude": float(row["Longitude"]),
                        "description": str(row.get("Crime Description", "Reported Incident")).title(),
                        "category": str(row.get("Category_Normalized", "")),
                        "district": str(row.get("District", "")),
                        "locality": str(row.get("Locality", "")),
                        "is_violent": bool(row.get("is_violent", 0)),
                        "is_synthetic": bool(row.get("is_synthetic_extension", 0)),
                        "distance_km": round(float(row["dist_km"]), 3),
                        "year": int(row.get("year", 0)) if pd.notna(row.get("year")) else None,
                    }
                )

        count_5km = counts_by_radius.get("5km", 0)
        count_3km = counts_by_radius.get("3km", 0)
        count_1km = counts_by_radius.get("1km", 0)

        if count_5km == 0 or nearest_distance_km > 8.0:
            coverage = "INSUFFICIENT"
            is_sufficient = False
            insufficient_message = "Insufficient historical crime data for a reliable localized estimate."
        elif count_3km < 5:
            coverage = "LOW"
            is_sufficient = True
            insufficient_message = None
        elif count_1km >= 15 or count_3km >= 40:
            coverage = "HIGH"
            is_sufficient = True
            insufficient_message = None
        else:
            coverage = "MODERATE"
            is_sufficient = True
            insufficient_message = None

        return {
            "success": True,
            "latitude": lat_f,
            "longitude": lon_f,
            "is_sufficient": is_sufficient,
            "data_coverage": coverage,
            "insufficient_message": insufficient_message,
            "nearest_crime_distance_km": nearest_distance_km,
            "counts_by_radius": counts_by_radius,
            "violent_by_radius": violent_by_radius,
            "density_per_km2": density_per_km2,
            "crime_type_breakdown": crime_type_breakdown,
            "category_counts_5km": category_breakdown,
            "synthetic_extension_in_5km": synthetic_count,
            "nearest_incidents": nearest_incidents,
            "total_incidents_in_5km": count_5km,
        }


geospatial_pipeline = GeospatialPipeline()
