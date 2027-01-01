"""
Real-time API Integrations for CrimeSafe AI.
Integrates weather, events, news, and safe-route geometry scoring.

Paid APIs are strictly optional. When Google Maps / Mapbox keys are absent,
safe routing uses free OSRM routing (when enabled) or local geodesic corridor
sampling scored deterministically against active crime hotspots — zero randomness.
"""

from __future__ import annotations

import html
import logging
import math
import re
from datetime import datetime, timedelta
from typing import Any

import requests
from cachetools import TTLCache

from config import Config
from geospatial_pipeline import haversine_distance

logger = logging.getLogger(__name__)

weather_cache: TTLCache = TTLCache(maxsize=1000, ttl=Config.WEATHER_UPDATE_INTERVAL)
event_cache: TTLCache = TTLCache(maxsize=500, ttl=Config.EVENT_UPDATE_INTERVAL)
news_cache: TTLCache = TTLCache(maxsize=200, ttl=Config.NEWS_UPDATE_INTERVAL)


def _decode_google_polyline(encoded: str) -> list[tuple[float, float]]:
    """Decode Google encoded polyline string into list of (lat, lon) points."""
    points: list[tuple[float, float]] = []
    index = lat = lng = 0
    length = len(encoded)
    while index < length:
        shift = result = 0
        while True:
            b = ord(encoded[index]) - 63
            index += 1
            result |= (b & 0x1F) << shift
            shift += 5
            if b < 0x20:
                break
        lat += ~(result >> 1) if (result & 1) else (result >> 1)

        shift = result = 0
        while True:
            b = ord(encoded[index]) - 63
            index += 1
            result |= (b & 0x1F) << shift
            shift += 5
            if b < 0x20:
                break
        lng += ~(result >> 1) if (result & 1) else (result >> 1)
        points.append((lat / 1e5, lng / 1e5))
    return points


def _sample_corridor_points(
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    steps: int = 16,
    lateral_offset_km: float = 0.0,
) -> list[tuple[float, float]]:
    """Generate deterministic geodesic/offset waypoints between two coordinates."""
    pts: list[tuple[float, float]] = []
    dlat = dest_lat - origin_lat
    dlon = dest_lon - origin_lon
    norm = math.hypot(dlat, dlon) or 1e-9
    # Perpendicular unit offset (approx 111 km per degree)
    perp_lat = -dlon / norm
    perp_lon = dlat / norm
    deg_offset = lateral_offset_km / 111.0
    for i in range(steps + 1):
        t = i / steps
        arch = math.sin(math.pi * t) * deg_offset
        pts.append((origin_lat + dlat * t + perp_lat * arch, origin_lon + dlon * t + perp_lon * arch))
    return pts


def score_path_safety(
    waypoints: list[tuple[float, float]], crime_hotspots: list[dict[str, Any]]
) -> tuple[None, int, list[dict[str, Any]]]:
    """City centroids provide context only. They cannot measure road safety."""
    if not waypoints or not crime_hotspots:
        return None, 0, []

    stride = max(1, len(waypoints) // 25)
    sampled = waypoints[::stride]
    if sampled[-1] != waypoints[-1]:
        sampled.append(waypoints[-1])

    encountered: dict[str, dict[str, Any]] = {}

    for hs in crime_hotspots:
        h_lat = float(hs["lat"])
        h_lon = float(hs.get("lng", hs.get("lon", 0.0)))
        intensity = float(hs.get("intensity", 0.5))
        min_d = min(haversine_distance(p[0], p[1], h_lat, h_lon) for p in sampled)
        if min_d <= 5.0:
            key = f"{hs.get('city', 'Zone')}:{h_lat:.3f},{h_lon:.3f}"
            encountered[key] = {
                "city": hs.get("city", "Hotspot"),
                "distance_km": round(min_d, 2),
                "intensity": intensity,
            }

    nearby_list = sorted(encountered.values(), key=lambda x: x["distance_km"])
    return None, len(nearby_list), nearby_list[:5]


def road_steps(route: dict, google: bool = False) -> list[dict]:
    """Keep turn anchors in travel order, in Leaflet latitude/longitude order."""
    steps = []
    for leg in route.get("legs", []):
        for step in leg.get("steps", []):
            if google:
                start = step["start_location"]
                point = [start["lat"], start["lng"]]
                cue = html.unescape(re.sub(r"<[^>]*>", " ", step.get("html_instructions", "")))
            else:
                maneuver = step["maneuver"]
                point = list(reversed(maneuver["location"]))
                action = maneuver["type"].replace("_", " ")
                modifier = maneuver.get("modifier", "")
                if action in {"roundabout", "rotary"} and maneuver.get("exit"):
                    modifier = f"exit {maneuver['exit']}"
                cue = maneuver.get("instruction") or f"{action.capitalize()} {modifier}"
                if step.get("name") and not maneuver.get("instruction"):
                    cue += f" on {step['name']}"
            if cue.strip():
                steps.append({"point": point, "instruction": " ".join(cue.split())[:220]})
    return steps


class WeatherAPI:
    @staticmethod
    def get_weather(lat: float, lon: float) -> dict[str, Any]:
        if not Config.OPENWEATHER_API_KEY:
            return {"available": False, "impact_score": 0}

        cache_key = f"{lat:.3f},{lon:.3f}"
        if cache_key in weather_cache:
            return weather_cache[cache_key]

        try:
            resp = requests.get(
                f"{Config.OPENWEATHER_BASE_URL}/weather",
                params={"lat": lat, "lon": lon, "appid": Config.OPENWEATHER_API_KEY, "units": "metric"},
                timeout=4.0,
            )
            resp.raise_for_status()
            data = resp.json()
            weather_info: dict[str, Any] = {
                "available": True,
                "temperature": data["main"]["temp"],
                "feels_like": data["main"]["feels_like"],
                "humidity": data["main"]["humidity"],
                "weather": data["weather"][0]["main"],
                "description": data["weather"][0]["description"],
                "visibility": data.get("visibility", 10000) / 1000.0,
                "wind_speed": data["wind"]["speed"],
                "rain": data.get("rain", {}).get("1h", 0),
                "impact_score": 0,
            }

            impact = 0
            temp = weather_info["temperature"]
            if 15 <= temp <= 25:
                impact += 3
            elif temp < 5 or temp > 35:
                impact -= 5

            if weather_info["rain"] > 5:
                impact -= 8
            elif weather_info["rain"] > 0:
                impact -= 3

            if weather_info["visibility"] < 1:
                impact += 5

            weather_impacts = {
                "Clear": 2,
                "Clouds": 0,
                "Rain": -5,
                "Drizzle": -2,
                "Thunderstorm": -8,
                "Snow": -6,
                "Mist": 2,
                "Fog": 4,
                "Haze": 1,
            }
            impact += weather_impacts.get(weather_info["weather"], 0)
            weather_info["impact_score"] = max(-10, min(10, impact))
            weather_cache[cache_key] = weather_info
            return weather_info
        except Exception as exc:
            logger.debug("OpenWeather unavailable: %s", exc)
            return {"available": False, "impact_score": 0}


class EventAPI:
    @staticmethod
    def get_nearby_events(lat: float, lon: float, radius_km: float = 10.0) -> dict[str, Any]:
        if not (Config.EVENTBRITE_API_KEY or Config.TICKETMASTER_API_KEY):
            return {"available": False, "count": 0, "events": [], "impact_score": 0}

        cache_key = f"{lat:.3f},{lon:.3f}"
        if cache_key in event_cache:
            return event_cache[cache_key]

        events: list[dict[str, Any]] = []
        if Config.EVENTBRITE_API_KEY:
            try:
                events.extend(EventAPI._fetch_eventbrite(lat, lon, radius_km))
            except Exception as exc:
                logger.debug("Eventbrite unavailable: %s", exc)
        if Config.TICKETMASTER_API_KEY:
            try:
                events.extend(EventAPI._fetch_ticketmaster(lat, lon, radius_km))
            except Exception as exc:
                logger.debug("Ticketmaster unavailable: %s", exc)

        result = {
            "available": bool(events),
            "count": len(events),
            "events": events[:10],
            "impact_score": EventAPI._calculate_event_impact(events),
        }
        event_cache[cache_key] = result
        return result

    @staticmethod
    def _fetch_eventbrite(lat: float, lon: float, radius_km: float) -> list[dict[str, Any]]:
        resp = requests.get(
            f"{Config.EVENTBRITE_BASE_URL}/events/search/",
            headers={"Authorization": f"Bearer {Config.EVENTBRITE_API_KEY}"},
            params={
                "location.latitude": lat,
                "location.longitude": lon,
                "location.within": f"{radius_km}km",
                "start_date.range_start": datetime.now().isoformat(),
                "start_date.range_end": (datetime.now() + timedelta(days=7)).isoformat(),
            },
            timeout=4.0,
        )
        resp.raise_for_status()
        return [
            {
                "name": ev["name"]["text"],
                "start_time": ev["start"]["local"],
                "capacity": ev.get("capacity", 0),
                "source": "eventbrite",
                "category": ev.get("category", {}).get("name", "Unknown"),
            }
            for ev in resp.json().get("events", [])
        ]

    @staticmethod
    def _fetch_ticketmaster(lat: float, lon: float, radius_km: float) -> list[dict[str, Any]]:
        resp = requests.get(
            f"{Config.TICKETMASTER_BASE_URL}/events.json",
            params={
                "apikey": Config.TICKETMASTER_API_KEY,
                "latlong": f"{lat},{lon}",
                "radius": int(radius_km),
                "unit": "km",
                "startDateTime": datetime.now().strftime("%Y-%m-%dT%H:%M:%SZ"),
                "size": 20,
            },
            timeout=4.0,
        )
        resp.raise_for_status()
        return [
            {
                "name": ev["name"],
                "start_time": ev["dates"]["start"].get("localDate", ""),
                "capacity": 1000,
                "source": "ticketmaster",
                "category": ev["classifications"][0]["segment"]["name"] if ev.get("classifications") else "Unknown",
            }
            for ev in resp.json().get("_embedded", {}).get("events", [])
        ]

    @staticmethod
    def _calculate_event_impact(events: list[dict[str, Any]]) -> float:
        if not events:
            return 0.0
        impact = 0.0
        now = datetime.now()
        for event in events:
            try:
                event_time = datetime.fromisoformat(event["start_time"].replace("Z", ""))
                hrs = (event_time - now).total_seconds() / 3600.0
                if 0 <= hrs <= 6:
                    impact += 8
                elif 6 < hrs <= 24:
                    impact += 4
                elif 24 < hrs <= 72:
                    impact += 2
                cap = int(event.get("capacity", 0) or 0)
                if cap > 10000:
                    impact += 3
                elif cap > 5000:
                    impact += 2
                elif cap > 1000:
                    impact += 1
            except (ValueError, TypeError):
                continue
        return min(15.0, impact)


class NewsAPI:
    @staticmethod
    def get_crime_news(location: str) -> dict[str, Any]:
        if not Config.NEWSAPI_KEY:
            return {"available": False, "impact_score": 0}

        cache_key = location.strip().lower()
        if not cache_key:
            return {"available": False, "impact_score": 0}
        if cache_key in news_cache:
            return news_cache[cache_key]

        try:
            resp = requests.get(
                f"{Config.NEWSAPI_BASE_URL}/everything",
                params={
                    "apiKey": Config.NEWSAPI_KEY,
                    "q": f"{location} AND (crime OR theft OR robbery OR assault OR murder)",
                    "from": (datetime.now() - timedelta(days=7)).strftime("%Y-%m-%d"),
                    "language": "en",
                    "sortBy": "publishedAt",
                    "pageSize": 15,
                },
                timeout=4.0,
            )
            resp.raise_for_status()
            articles = resp.json().get("articles", [])
            result = {
                "available": True,
                "count": len(articles),
                "recent_headlines": [a.get("title", "") for a in articles[:5] if a.get("title")],
                "impact_score": NewsAPI._analyze_news_impact(articles),
            }
            news_cache[cache_key] = result
            return result
        except Exception as exc:
            logger.debug("NewsAPI unavailable: %s", exc)
            return {"available": False, "impact_score": 0}

    @staticmethod
    def _analyze_news_impact(articles: list[dict[str, Any]]) -> float:
        if not articles:
            return 0.0
        recent_count = 0
        now = datetime.now()
        for article in articles:
            try:
                published = datetime.fromisoformat(str(article.get("publishedAt", "")).replace("Z", ""))
                days_ago = (now - published).days
                if days_ago <= 1:
                    recent_count += 3
                elif days_ago <= 3:
                    recent_count += 2
                elif days_ago <= 7:
                    recent_count += 1
            except (ValueError, TypeError):
                continue

        severity_keywords = ("murder", "shooting", "gang", "violent", "serial")
        severity_count = sum(
            1
            for a in articles
            for kw in severity_keywords
            if kw in (a.get("title") or "").lower() or kw in (a.get("description") or "").lower()
        )
        return float(min(10, recent_count + severity_count * 2))


class MapsAPI:
    """Deterministic safe-route comparison with free OSRM and local geodesic fallbacks."""

    @staticmethod
    def get_safe_route(
        origin_lat: float,
        origin_lon: float,
        dest_lat: float,
        dest_lon: float,
        crime_hotspots: list[dict[str, Any]],
    ) -> dict[str, Any]:
        # 1. Paid Google Maps (if configured)
        if Config.GOOGLE_MAPS_API_KEY:
            try:
                return MapsAPI._google_maps_route(origin_lat, origin_lon, dest_lat, dest_lon, crime_hotspots)
            except Exception:
                logger.warning("Google Maps route failed, falling back.")

        # 2. Mapbox (if configured)
        if Config.MAPBOX_ACCESS_TOKEN:
            try:
                return MapsAPI._mapbox_route(origin_lat, origin_lon, dest_lat, dest_lon, crime_hotspots)
            except Exception:
                logger.warning("Mapbox route failed, falling back.")

        # 3. Free open-source OSRM routing (if enabled)
        if Config.ENABLE_OSRM_ROUTING:
            try:
                return MapsAPI._osrm_route(origin_lat, origin_lon, dest_lat, dest_lon, crime_hotspots)
            except Exception:
                logger.debug("OSRM unavailable, using geometric estimate.")

        # 4. Deterministic local geodesic corridor analysis (offline fallback)
        return MapsAPI._local_geodesic_corridors(origin_lat, origin_lon, dest_lat, dest_lon, crime_hotspots)

    @staticmethod
    def _google_maps_route(
        origin_lat: float,
        origin_lon: float,
        dest_lat: float,
        dest_lon: float,
        crime_hotspots: list[dict[str, Any]],
    ) -> dict[str, Any]:
        resp = requests.get(
            f"{Config.GOOGLE_MAPS_BASE_URL}/directions/json",
            params={
                "origin": f"{origin_lat},{origin_lon}",
                "destination": f"{dest_lat},{dest_lon}",
                "alternatives": "true",
                "key": Config.GOOGLE_MAPS_API_KEY,
            },
            timeout=8.0,
        )
        resp.raise_for_status()
        data = resp.json()
        if data.get("status") != "OK":
            raise RuntimeError(f"Google Maps status: {data.get('status')}")

        scored = []
        for route in data.get("routes", []):
            waypoints = _decode_google_polyline(route["overview_polyline"]["points"])
            safety_score, hs_count, nearby = score_path_safety(waypoints, crime_hotspots)
            scored.append(
                {
                    "steps": road_steps(route, google=True),
                    "summary": route.get("summary") or "Alternative route",
                    "distance_km": round(route["legs"][0]["distance"]["value"] / 1000.0, 2),
                    "distance": route["legs"][0]["distance"]["text"],
                    "duration": route["legs"][0]["duration"]["text"],
                    "safety_score": safety_score,
                    "hotspots_near_route": hs_count,
                    "nearby_hotspots": nearby,
                    "waypoints": [[round(p[0], 5), round(p[1], 5)] for p in waypoints],
                }
            )
        return {
            "available": True,
            "provider": "google_maps",
            "coverage": "INSUFFICIENT_DATA",
            "safest_route": scored[0],  # Legacy field retains provider order.
            "alternative_routes": scored[1:3],
        }

    @staticmethod
    def _mapbox_route(
        origin_lat: float,
        origin_lon: float,
        dest_lat: float,
        dest_lon: float,
        crime_hotspots: list[dict[str, Any]],
    ) -> dict[str, Any]:
        url = (
            f"{Config.MAPBOX_BASE_URL}/directions/v5/mapbox/driving/"
            f"{origin_lon},{origin_lat};{dest_lon},{dest_lat}"
        )
        resp = requests.get(
            url,
            params={
                "access_token": Config.MAPBOX_ACCESS_TOKEN,
                "alternatives": "true",
                "geometries": "geojson",
                "overview": "full",
                "steps": "true",
            },
            timeout=8.0,
        )
        resp.raise_for_status()
        scored = []
        for idx, route in enumerate(resp.json().get("routes", [])):
            coords = route.get("geometry", {}).get("coordinates", [])
            waypoints = [(c[1], c[0]) for c in coords]
            safety_score, hs_count, nearby = score_path_safety(waypoints, crime_hotspots)
            scored.append(
                {
                    "steps": road_steps(route),
                    "summary": f"Route Option {idx + 1}",
                    "distance_km": round(route["distance"] / 1000.0, 2),
                    "distance": f"{route['distance'] / 1000.0:.1f} km",
                    "duration": f"{route['duration'] / 60.0:.0f} mins",
                    "safety_score": safety_score,
                    "hotspots_near_route": hs_count,
                    "nearby_hotspots": nearby,
                    "waypoints": [[round(p[0], 5), round(p[1], 5)] for p in waypoints],
                }
            )
        return {
            "available": True,
            "provider": "mapbox",
            "coverage": "INSUFFICIENT_DATA",
            "safest_route": scored[0],  # Legacy field retains provider order.
            "alternative_routes": scored[1:3],
        }

    @staticmethod
    def _osrm_route(
        origin_lat: float,
        origin_lon: float,
        dest_lat: float,
        dest_lon: float,
        crime_hotspots: list[dict[str, Any]],
    ) -> dict[str, Any]:
        url = f"{Config.OSRM_BASE_URL}/route/v1/driving/{origin_lon},{origin_lat};{dest_lon},{dest_lat}"
        resp = requests.get(
            url,
            params={"alternatives": "true", "overview": "full", "geometries": "geojson", "steps": "true"},
            timeout=5.0,
        )
        resp.raise_for_status()
        data = resp.json()
        if data.get("code") != "Ok" or not data.get("routes"):
            raise RuntimeError("OSRM returned no routes")

        scored = []
        for idx, route in enumerate(data["routes"]):
            coords = route.get("geometry", {}).get("coordinates", [])
            waypoints = [(c[1], c[0]) for c in coords]
            safety_score, hs_count, nearby = score_path_safety(waypoints, crime_hotspots)
            dist_km = route["distance"] / 1000.0
            dur_min = route["duration"] / 60.0
            scored.append(
                {
                    "steps": road_steps(route),
                    "summary": f"Road Corridor {idx + 1}",
                    "distance_km": round(dist_km, 2),
                    "distance": f"{dist_km:.1f} km",
                    "duration": f"{max(1, round(dur_min))} mins",
                    "safety_score": safety_score,
                    "hotspots_near_route": hs_count,
                    "nearby_hotspots": nearby,
                    "waypoints": [[round(p[0], 5), round(p[1], 5)] for p in waypoints],
                }
            )
        return {
            "available": True,
            "provider": "osrm_open_source",
            "coverage": "INSUFFICIENT_DATA",
            "safest_route": scored[0],  # Legacy field retains provider order.
            "alternative_routes": scored[1:3],
        }

    @staticmethod
    def _local_geodesic_corridors(
        origin_lat: float,
        origin_lon: float,
        dest_lat: float,
        dest_lon: float,
        crime_hotspots: list[dict[str, Any]],
    ) -> dict[str, Any]:
        """Pure-local geodesic corridor comparison when offline or external routing unreachable."""
        direct_km = haversine_distance(origin_lat, origin_lon, dest_lat, dest_lon)
        offsets = [
            ("Direct Corridor", 0.0),
            ("North / Left Detour Corridor", min(2.5, max(0.6, direct_km * 0.18))),
            ("South / Right Detour Corridor", -min(2.5, max(0.6, direct_km * 0.18))),
        ]
        scored = []
        for label, offset_km in offsets:
            pts = _sample_corridor_points(origin_lat, origin_lon, dest_lat, dest_lon, steps=18, lateral_offset_km=offset_km)
            dist = sum(haversine_distance(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) for i in range(len(pts) - 1))
            safety_score, hs_count, nearby = score_path_safety(pts, crime_hotspots)
            scored.append(
                {
                    "summary": label,
                    "distance_km": round(dist, 2),
                    "distance": f"{dist:.1f} km",
                    "duration": f"~{max(1, round((dist / 28.0) * 60))} mins (est.)",
                    "safety_score": safety_score,
                    "hotspots_near_route": hs_count,
                    "nearby_hotspots": nearby,
                    "waypoints": [[round(p[0], 5), round(p[1], 5)] for p in pts],
                }
            )
        return {
            "available": True,
            "provider": "local_geodesic_estimate",
            "note": "Road routing unavailable. These lines are geometric estimates only. Do not follow them as driving directions.",
            "coverage": "INSUFFICIENT_DATA",
            "safest_route": scored[0],  # Legacy field retains provider order.
            "alternative_routes": scored[1:3],
        }


class CrimeDataAPIs:
    def __init__(self) -> None:
        self.weather = WeatherAPI()
        self.events = EventAPI()
        self.news = NewsAPI()
        self.maps = MapsAPI()

    def get_all_contextual_data(self, lat: float, lon: float, location_name: str) -> dict[str, Any]:
        return {
            "weather": self.weather.get_weather(lat, lon),
            "events": self.events.get_nearby_events(lat, lon),
            "news": self.news.get_crime_news(location_name),
            "timestamp": datetime.now().isoformat(),
        }
