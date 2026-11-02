"""
Data Pipeline Scheduler
Manages periodic updates of real-time data from external APIs
"""

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger
import logging
from datetime import datetime
from typing import Dict, List
import pandas as pd

from config import Config
from api_integrations import CrimeDataAPIs

logger = logging.getLogger(__name__)

class DataPipeline:
    """
    Manages data pipeline for real-time updates
    
    Pipeline Flow:
    1. Fetch historical crime data (NCRB, Open Gov Data)
    2. Pull real-time contextual data (Weather, Events, News)
    3. Update crime hotspots based on recent data
    4. Refresh ML model features
    5. Update geofence risk scores
    """
    
    def __init__(self, geofences: List[Dict], crime_hotspots: List[Dict]):
        self.scheduler = BackgroundScheduler()
        self.api_client = CrimeDataAPIs()
        self.geofences = geofences
        self.crime_hotspots = crime_hotspots
        self.last_update_times = {}
        self.is_running = False
    
    def start(self):
        """Start the data pipeline scheduler"""
        if self.is_running:
            logger.warning("Data pipeline already running")
            return
        
        # Schedule weather updates (every 30 minutes)
        self.scheduler.add_job(
            func=self.update_weather_data,
            trigger=IntervalTrigger(seconds=Config.WEATHER_UPDATE_INTERVAL),
            id='weather_update',
            name='Update weather data for all zones',
            replace_existing=True
        )
        
        # Schedule event updates (every 1 hour)
        self.scheduler.add_job(
            func=self.update_event_data,
            trigger=IntervalTrigger(seconds=Config.EVENT_UPDATE_INTERVAL),
            id='event_update',
            name='Update event data for all zones',
            replace_existing=True
        )
        
        # Schedule news updates (every 2 hours)
        self.scheduler.add_job(
            func=self.update_news_data,
            trigger=IntervalTrigger(seconds=Config.NEWS_UPDATE_INTERVAL),
            id='news_update',
            name='Update news data for crime trends',
            replace_existing=True
        )
        
        # Schedule hotspot updates (every 15 minutes)
        self.scheduler.add_job(
            func=self.update_crime_hotspots,
            trigger=IntervalTrigger(seconds=Config.HOTSPOT_UPDATE_INTERVAL),
            id='hotspot_update',
            name='Update crime hotspot data',
            replace_existing=True
        )
        
        self.scheduler.start()
        self.is_running = True
        logger.info("Data pipeline started successfully")
        
        # Run initial updates
        self.run_initial_updates()
    
    def stop(self):
        """Stop the data pipeline scheduler"""
        if self.scheduler.running:
            self.scheduler.shutdown()
            self.is_running = False
            logger.info("Data pipeline stopped")
    
    def run_initial_updates(self):
        """Run all updates immediately on startup"""
        logger.info("Running initial data updates...")
        self.update_weather_data()
        self.update_event_data()
        self.update_news_data()
        self.update_crime_hotspots()
        logger.info("Initial data updates completed")
    
    def update_weather_data(self):
        """Update weather data for all geofences and hotspots"""
        try:
            locations = []
            
            # Collect unique locations from geofences
            for geofence in self.geofences:
                center = geofence['center']
                lon = center.get('lng', center.get('lon', 0.0))
                name = geofence.get('city', geofence.get('name', 'Unknown'))
                locations.append((center.get('lat', 0.0), lon, name))
            
            # Collect unique locations from hotspots
            for hotspot in self.crime_hotspots:
                lon = hotspot.get('lng', hotspot.get('lon', 0.0))
                name = hotspot.get('city', hotspot.get('name', 'Unknown'))
                locations.append((hotspot.get('lat', 0.0), lon, name))
            
            # Remove duplicates
            locations = list(set(locations))
            
            # Fetch weather data
            weather_updates = {}
            for lat, lon, name in locations[:20]:  # Limit to avoid API rate limits
                weather_data = self.api_client.weather.get_weather(lat, lon)
                weather_updates[f"{lat},{lon}"] = weather_data
            
            # Store updates
            self.last_update_times['weather'] = datetime.now()
            logger.info(f"Weather data updated for {len(weather_updates)} locations")
            
            return weather_updates
            
        except Exception as e:
            logger.error(f"Error updating weather data: {e}")
            return {}
    
    def update_event_data(self):
        """Update event data for all zones"""
        try:
            event_updates = {}
            
            for geofence in self.geofences[:10]:  # Limit to avoid API rate limits
                center = geofence['center']
                event_data = self.api_client.events.get_nearby_events(
                    center['lat'], center.get('lng', center.get('lon', 0.0)), Config.GEOFENCE_CHECK_RADIUS
                )
                event_updates[geofence['id']] = event_data
            
            self.last_update_times['events'] = datetime.now()
            logger.info(f"Event data updated for {len(event_updates)} zones")
            
            return event_updates
            
        except Exception as e:
            logger.error(f"Error updating event data: {e}")
            return {}
    
    def update_news_data(self):
        """Update news data for crime trend detection"""
        try:
            # Get unique location names
            locations = set()
            for geofence in self.geofences:
                # Extract city name from geofence name
                location = geofence.get('city', geofence.get('name', 'India')).split('-')[0].strip()
                locations.add(location)
            
            news_updates = {}
            for location in list(locations)[:5]:  # Limit to avoid API rate limits
                news_data = self.api_client.news.get_crime_news(location)
                news_updates[location] = news_data
            
            self.last_update_times['news'] = datetime.now()
            logger.info(f"News data updated for {len(news_updates)} locations")
            
            return news_updates
            
        except Exception as e:
            logger.error(f"Error updating news data: {e}")
            return {}
    
    def update_crime_hotspots(self):
        """
        Update crime hotspots based on recent reports and user data
        
        In production, this would:
        1. Query database for recent crime reports (last 30 days)
        2. Apply clustering algorithm (DBSCAN)
        3. Calculate risk scores
        4. Update hotspot list
        """
        try:
            # Placeholder implementation
            # In production, integrate with database and real-time reports
            
            logger.info("Crime hotspot data refreshed")
            self.last_update_times['hotspots'] = datetime.now()
            
            # Example: Add synthetic hotspot updates
            # This would be replaced with actual database queries
            
        except Exception as e:
            logger.error(f"Error updating crime hotspots: {e}")
    
    def get_pipeline_status(self) -> Dict:
        """Get current status of data pipeline"""
        return {
            'running': self.is_running,
            'last_updates': {
                key: value.isoformat() if value else None
                for key, value in self.last_update_times.items()
            },
            'scheduled_jobs': [
                {
                    'id': job.id,
                    'name': job.name,
                    'next_run': job.next_run_time.isoformat() if job.next_run_time else None
                }
                for job in self.scheduler.get_jobs()
            ] if self.is_running else []
        }
    
    def calculate_enhanced_risk_score(self, lat: float, lon: float, 
                                     base_ml_prediction: float,
                                     location_name: str = "Unknown") -> Dict:
        """
        Calculate enhanced risk score combining ML prediction with real-time data
        
        Formula:
        Final Risk Score = ML Prediction + Weather Impact + Event Impact + News Impact
        
        Args:
            lat, lon: Location coordinates
            base_ml_prediction: ML model probability (0-1)
            location_name: Location name for news lookup
            
        Returns:
            Dict with enhanced risk score and component breakdown
        """
        try:
            # Get all contextual data
            contextual_data = self.api_client.get_all_contextual_data(lat, lon, location_name)
            
            # Extract impact scores
            weather_impact = contextual_data['weather'].get('impact_score', 0)
            event_impact = contextual_data['events'].get('impact_score', 0)
            news_impact = contextual_data['news'].get('impact_score', 0)
            
            # Normalize ML prediction to 0-70 scale (70% weight)
            ml_score = base_ml_prediction * 100.0 if base_ml_prediction <= 1.0 else base_ml_prediction
            
            # Add contextual impacts (30% weight)
            # Weather: -10 to +10 (adjust to 0-10 scale)
            weather_score = float(weather_impact) * 0.4
            
            # Events: 0 to +15 (adjust to 0-10 scale)
            event_score = min(10, event_impact * 0.67)
            
            # News: 0 to +10 (already in correct scale)
            news_score = news_impact
            
            # Calculate final score (0-100)
            final_score = ml_score + weather_score + event_score + news_score
            final_score = max(5.0, min(95.0, final_score))  # Clamp to 5-95
            
            # Determine risk level
            if final_score >= 70:
                risk_level = "HIGH"
            elif final_score >= 40:
                risk_level = "MEDIUM"
            else:
                risk_level = "LOW"
            
            return {
                'final_score': round(final_score, 2),
                'risk_level': risk_level,
                'components': {
                    'ml_prediction': round(ml_score, 2),
                    'weather_impact': round(weather_score, 2),
                    'event_impact': round(event_score, 2),
                    'news_impact': round(news_score, 2)
                },
                'contextual_data': contextual_data,
                'timestamp': datetime.now().isoformat()
            }
            
        except Exception as e:
            logger.error(f"Error calculating enhanced risk score: {e}")
            # Fallback to ML prediction only
            ml_score = base_ml_prediction * 100
            return {
                'final_score': ml_score,
                'risk_level': "HIGH" if ml_score >= 70 else "MEDIUM" if ml_score >= 40 else "LOW",
                'components': {
                    'ml_prediction': ml_score,
                    'weather_impact': 0,
                    'event_impact': 0,
                    'news_impact': 0
                },
                'contextual_data': None,
                'timestamp': datetime.now().isoformat(),
                'error': 'Using ML prediction only - contextual data unavailable'
            }

# ====================================
# DATA SOURCE INFORMATION
# ====================================

DATA_SOURCES = {
    'historical_crime_data': [
        {
            'name': 'National Crime Records Bureau (NCRB) India',
            'url': 'https://ncrb.gov.in/en/crime-india',
            'description': 'Official government crime statistics for India',
            'data_type': 'Yearly and state-wise crime records',
            'update_frequency': 'Annual',
            'usage': 'Baseline crime distribution and long-term trend analysis',
            'format': 'PDF Reports, Excel',
            'limitations': [
                'Updated only once per year',
                'Aggregated at state level (low granularity)',
                'Reporting delays of 12-18 months',
                'Underreporting in certain regions'
            ]
        },
        {
            'name': 'Open Government Data Platform India',
            'url': 'https://data.gov.in/',
            'description': 'Open datasets from government departments',
            'data_type': 'City police datasets, FIR summaries, crime statistics',
            'update_frequency': 'Monthly to Quarterly',
            'usage': 'Location-based crime frequency modeling',
            'format': 'CSV, JSON, API',
            'limitations': [
                'Inconsistent data quality across states',
                'Limited historical depth',
                'Geographic coverage varies by city'
            ]
        },
        {
            'name': 'Kaggle Crime Datasets',
            'url': 'https://www.kaggle.com/datasets',
            'description': 'Open ML datasets for training',
            'data_type': 'Geo-tagged historical crime records (Chicago, UK Police, etc.)',
            'update_frequency': 'Static',
            'usage': 'Machine learning model training and evaluation',
            'format': 'CSV, Parquet',
            'limitations': [
                'Data from foreign countries (may not generalize to India)',
                'Static snapshots (not real-time)',
                'Privacy concerns with location data'
            ]
        }
    ],
    'realtime_apis': [
        {
            'name': 'OpenWeather API',
            'provider': 'OpenWeather',
            'url': 'https://openweathermap.org/api',
            'data_type': 'Real-time weather (temperature, rain, visibility, wind)',
            'rate_limit': '60 calls/minute (free tier)',
            'cost': 'Free up to 1M calls/month',
            'usage': 'Adjust crime risk based on weather conditions',
            'integration': 'REST API',
            'limitations': [
                'Free tier rate limits',
                'Historical data requires paid plan',
                'Accuracy varies by region'
            ]
        },
        {
            'name': 'Eventbrite API',
            'provider': 'Eventbrite',
            'url': 'https://www.eventbrite.com/platform/api',
            'data_type': 'Public events, festivals, gatherings',
            'rate_limit': '50 calls/minute',
            'cost': 'Free',
            'usage': 'Detect crowd-based crime risk spikes',
            'integration': 'REST API',
            'limitations': [
                'Only covers events listed on Eventbrite',
                'Missing informal gatherings',
                'Limited coverage outside major cities'
            ]
        },
        {
            'name': 'Ticketmaster API',
            'provider': 'Ticketmaster',
            'url': 'https://developer.ticketmaster.com/',
            'data_type': 'Concerts, sports events, major gatherings',
            'rate_limit': '5000 calls/day',
            'cost': 'Free',
            'usage': 'Detect large event-based crime risk',
            'integration': 'REST API',
            'limitations': [
                'Only ticketed events',
                'No attendance figures',
                'Geographic coverage varies'
            ]
        },
        {
            'name': 'NewsAPI',
            'provider': 'NewsAPI.org',
            'url': 'https://newsapi.org/',
            'data_type': 'Crime-related news articles by location',
            'rate_limit': '100 requests/day (free tier)',
            'cost': 'Free (limited) / $449/month (business)',
            'usage': 'NLP-based crime trend detection',
            'integration': 'REST API',
            'limitations': [
                'Strict rate limits on free tier',
                'News article availability varies',
                'Language detection needed for regional news',
                'Potential bias in news reporting'
            ]
        }
    ],
    'maps_geofencing': [
        {
            'name': 'Google Maps Platform',
            'provider': 'Google',
            'apis': ['Maps JavaScript API', 'Directions API', 'Distance Matrix API'],
            'usage': 'Safe route navigation, distance calculation',
            'cost': '$200 free credit/month, then pay-as-you-go',
            'rate_limit': '40,000 requests/minute',
            'limitations': [
                'Pricing can be expensive at scale',
                'Requires credit card even for free tier',
                'Complex pricing structure'
            ]
        },
        {
            'name': 'Mapbox',
            'provider': 'Mapbox',
            'apis': ['Maps API', 'Directions API', 'Geocoding API'],
            'usage': 'Alternative to Google Maps',
            'cost': '50,000 free requests/month',
            'rate_limit': '600 requests/minute',
            'limitations': [
                'Less detailed than Google in some regions',
                'Smaller ecosystem'
            ]
        }
    ],
    'notifications': [
        {
            'name': 'Firebase Cloud Messaging',
            'provider': 'Google Firebase',
            'usage': 'Push notifications (geofence alerts, SOS, emergency warnings)',
            'cost': 'Free (unlimited)',
            'platform': 'Android, iOS, Web',
            'limitations': [
                'Requires device token management',
                'Delivery not guaranteed',
                'User must grant notification permissions'
            ]
        }
    ],
    'user_generated_data': [
        {
            'name': 'User GPS Location',
            'source': 'Device sensors (mobile app)',
            'data_type': 'Real-time latitude/longitude',
            'usage': 'Geofence detection, route tracking',
            'priority': 'High (real-time)',
            'privacy': 'Anonymize location data, get user consent'
        },
        {
            'name': 'User-Reported Incidents',
            'source': 'Application submissions',
            'data_type': 'Crime reports, safety concerns',
            'usage': 'Crowdsourced real-time crime signals',
            'priority': 'High (verified reports)',
            'privacy': 'No personal identification required'
        },
        {
            'name': 'SOS Triggers',
            'source': 'Emergency button in app',
            'data_type': 'Emergency location and timestamp',
            'usage': 'High-priority alert to responders',
            'priority': 'Critical (immediate response)',
            'privacy': 'Location shared only with authorized responders'
        }
    ]
}
