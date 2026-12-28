"""
Non-blocking background data pipeline scheduler for CrimeSafe AI.
Refreshes configured external contextual sources without blocking Flask startup.
"""

from __future__ import annotations

import logging
import threading
from datetime import datetime
from typing import Any

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger

from api_integrations import CrimeDataAPIs
from config import Config

logger = logging.getLogger(__name__)


class DataPipeline:
    def __init__(self, geofences: list[dict[str, Any]], crime_hotspots: list[dict[str, Any]]) -> None:
        self.scheduler = BackgroundScheduler()
        self.api_client = CrimeDataAPIs()
        self.geofences = geofences
        self.crime_hotspots = crime_hotspots
        self.last_update_times: dict[str, datetime] = {}
        self.is_running = False

    def start(self, run_initial_async: bool = True) -> None:
        if self.is_running:
            return

        if Config.OPENWEATHER_API_KEY:
            self.scheduler.add_job(
                func=self.update_weather_data,
                trigger=IntervalTrigger(seconds=Config.WEATHER_UPDATE_INTERVAL),
                id="weather_update",
                name="Update weather context for monitored zones",
                replace_existing=True,
            )
        if Config.EVENTBRITE_API_KEY or Config.TICKETMASTER_API_KEY:
            self.scheduler.add_job(
                func=self.update_event_data,
                trigger=IntervalTrigger(seconds=Config.EVENT_UPDATE_INTERVAL),
                id="event_update",
                name="Update event context for monitored zones",
                replace_existing=True,
            )
        if Config.NEWSAPI_KEY:
            self.scheduler.add_job(
                func=self.update_news_data,
                trigger=IntervalTrigger(seconds=Config.NEWS_UPDATE_INTERVAL),
                id="news_update",
                name="Update crime trend news feeds",
                replace_existing=True,
            )
        self.scheduler.add_job(
            func=self.update_crime_hotspots,
            trigger=IntervalTrigger(seconds=Config.HOTSPOT_UPDATE_INTERVAL),
            id="hotspot_update",
            name="Refresh hotspot & geofence telemetry timestamp",
            replace_existing=True,
        )

        self.scheduler.start()
        self.is_running = True
        logger.info("Background data pipeline started with %d jobs.", len(self.scheduler.get_jobs()))

        if run_initial_async:
            threading.Thread(target=self.run_initial_updates, daemon=True, name="pipeline-init").start()

    def stop(self) -> None:
        if self.is_running and self.scheduler.running:
            self.scheduler.shutdown(wait=False)
            self.is_running = False
            logger.info("Background data pipeline stopped.")

    def run_initial_updates(self) -> None:
        if Config.OPENWEATHER_API_KEY:
            self.update_weather_data()
        if Config.EVENTBRITE_API_KEY or Config.TICKETMASTER_API_KEY:
            self.update_event_data()
        if Config.NEWSAPI_KEY:
            self.update_news_data()
        self.update_crime_hotspots()

    def update_weather_data(self) -> dict[str, Any]:
        updates: dict[str, Any] = {}
        try:
            seen: set[tuple[float, float]] = set()
            for hs in self.crime_hotspots[:8]:
                lat = float(hs["lat"])
                lon = float(hs.get("lng", hs.get("lon", 0.0)))
                key = (round(lat, 2), round(lon, 2))
                if key in seen:
                    continue
                seen.add(key)
                updates[f"{key[0]},{key[1]}"] = self.api_client.weather.get_weather(lat, lon)
            self.last_update_times["weather"] = datetime.now()
        except Exception as exc:
            logger.warning("Weather update failed: %s", exc)
        return updates

    def update_event_data(self) -> dict[str, Any]:
        updates: dict[str, Any] = {}
        try:
            for gf in self.geofences[:5]:
                center = gf["center"]
                updates[gf["id"]] = self.api_client.events.get_nearby_events(
                    center["lat"], center.get("lng", center.get("lon", 0.0)), Config.GEOFENCE_CHECK_RADIUS
                )
            self.last_update_times["events"] = datetime.now()
        except Exception as exc:
            logger.warning("Event update failed: %s", exc)
        return updates

    def update_news_data(self) -> dict[str, Any]:
        updates: dict[str, Any] = {}
        try:
            cities = list({gf.get("city", "India").split("-")[0].strip() for gf in self.geofences})[:3]
            for city in cities:
                updates[city] = self.api_client.news.get_crime_news(city)
            self.last_update_times["news"] = datetime.now()
        except Exception as exc:
            logger.warning("News update failed: %s", exc)
        return updates

    def update_crime_hotspots(self) -> None:
        self.last_update_times["hotspots"] = datetime.now()

    def get_pipeline_status(self) -> dict[str, Any]:
        return {
            "running": self.is_running,
            "api_status": Config.get_api_status(),
            "last_updates": {k: v.isoformat() for k, v in self.last_update_times.items()},
            "scheduled_jobs": [
                {
                    "id": job.id,
                    "name": job.name,
                    "next_run": job.next_run_time.isoformat() if job.next_run_time else None,
                }
                for job in self.scheduler.get_jobs()
            ]
            if self.is_running
            else [],
        }


DATA_SOURCES: dict[str, list[dict[str, Any]]] = {
    "historical_crime_data": [
        {
            "name": "Indian Crime Benchmark Dataset (crime_dataset_india.csv)",
            "type": "local_csv",
            "records": 40160,
            "coverage": "29 Indian cities (2020-01-01 to 2024-07-31)",
            "transparency_note": (
                "Synthetic benchmark with population-proportional city counts, uniform categories/hours/weekdays, "
                "and locality-centroid coordinate dispersion. Plus 820 flagged synthetic Dehradun extension rows."
            ),
        },
        {
            "name": "National Crime Records Bureau (NCRB) India",
            "url": "https://ncrb.gov.in/en/crime-india",
            "type": "reference",
            "update_frequency": "Annual",
        },
        {
            "name": "Open Government Data Platform India",
            "url": "https://data.gov.in/",
            "type": "reference",
            "update_frequency": "Monthly / Quarterly",
        },
    ],
    "realtime_apis": [
        {
            "name": "OpenStreetMap Nominatim (Free Geocoding)",
            "url": "https://nominatim.openstreetmap.org/",
            "usage": "Reverse geocoding & place search with offline centroid fallback",
            "cost": "Free",
        },
        {
            "name": "OSRM Public Routing (Open Source)",
            "url": "https://project-osrm.org/",
            "usage": "Safe route alternatives scored against crime hotspots (local geodesic fallback)",
            "cost": "Free",
        },
        {
            "name": "OpenWeather API (Optional)",
            "url": "https://openweathermap.org/api",
            "usage": "Real-time weather situational context",
            "cost": "Free tier",
        },
        {
            "name": "NewsAPI (Optional)",
            "url": "https://newsapi.org/",
            "usage": "Recent crime news headlines context",
            "cost": "Free tier (rate-limited)",
        },
    ],
    "notifications": [
        {
            "name": "Firebase Cloud Messaging (Optional)",
            "usage": "Push alerts when firebase_credentials.json is provided",
            "cost": "Free",
        }
    ],
}
