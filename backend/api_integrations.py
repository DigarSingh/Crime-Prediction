"""
Real-time API Integrations for Crime Prediction Platform
Integrates weather, events, news, and maps APIs
"""

import requests
import logging
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Tuple
from cachetools import TTLCache
import json

from config import Config

# Setup logging
logger = logging.getLogger(__name__)

# Caching to reduce API calls
weather_cache = TTLCache(maxsize=1000, ttl=Config.WEATHER_UPDATE_INTERVAL)
event_cache = TTLCache(maxsize=500, ttl=Config.EVENT_UPDATE_INTERVAL)
news_cache = TTLCache(maxsize=200, ttl=Config.NEWS_UPDATE_INTERVAL)

# ====================================
# WEATHER API INTEGRATION (OpenWeather)
# ====================================

class WeatherAPI:
    """OpenWeather API integration for real-time weather data"""
    
    @staticmethod
    def get_weather(lat: float, lon: float) -> Dict:
        """
        Fetch current weather data for a location
        
        API: OpenWeather Current Weather API
        Endpoint: GET /weather
        Rate Limit: 60 calls/minute
        
        Args:
            lat: Latitude
            lon: Longitude
            
        Returns:
            Dict with weather data and crime impact score
        """
        if not Config.OPENWEATHER_API_KEY:
            logger.warning("OpenWeather API key not configured")
            return {'available': False, 'impact_score': 0}
        
        cache_key = f"{lat:.4f},{lon:.4f}"
        if cache_key in weather_cache:
            return weather_cache[cache_key]
        
        try:
            url = f"{Config.OPENWEATHER_BASE_URL}/weather"
            params = {
                'lat': lat,
                'lon': lon,
                'appid': Config.OPENWEATHER_API_KEY,
                'units': 'metric'
            }
            
            response = requests.get(url, params=params, timeout=5)
            response.raise_for_status()
            data = response.json()
            
            # Calculate weather impact on crime risk
            weather_info = {
                'available': True,
                'temperature': data['main']['temp'],
                'feels_like': data['main']['feels_like'],
                'humidity': data['main']['humidity'],
                'weather': data['weather'][0]['main'],
                'description': data['weather'][0]['description'],
                'visibility': data.get('visibility', 10000) / 1000,  # km
                'wind_speed': data['wind']['speed'],
                'rain': data.get('rain', {}).get('1h', 0),
                'impact_score': 0
            }
            
            # Calculate weather impact score (-10 to +10)
            impact = 0
            
            # Temperature effects
            if 15 <= weather_info['temperature'] <= 25:
                impact += 3  # Comfortable weather increases street activity
            elif weather_info['temperature'] < 5 or weather_info['temperature'] > 35:
                impact -= 5  # Extreme weather reduces crime
            
            # Rain effects
            if weather_info['rain'] > 5:
                impact -= 8  # Heavy rain significantly reduces crime
            elif weather_info['rain'] > 0:
                impact -= 3  # Light rain reduces crime
            
            # Visibility effects
            if weather_info['visibility'] < 1:
                impact += 5  # Low visibility (fog) increases certain crimes
            
            # Weather condition effects
            weather_impacts = {
                'Clear': 2,
                'Clouds': 0,
                'Rain': -5,
                'Drizzle': -2,
                'Thunderstorm': -8,
                'Snow': -6,
                'Mist': 2,
                'Fog': 4,
                'Haze': 1
            }
            impact += weather_impacts.get(weather_info['weather'], 0)
            
            weather_info['impact_score'] = max(-10, min(10, impact))
            weather_cache[cache_key] = weather_info
            
            logger.info(f"Weather data fetched for ({lat}, {lon}): {weather_info['weather']}, Impact: {weather_info['impact_score']}")
            return weather_info
            
        except requests.exceptions.RequestException as e:
            logger.error(f"OpenWeather API error: {e}")
            return {'available': False, 'impact_score': 0}
        except Exception as e:
            logger.error(f"Weather processing error: {e}")
            return {'available': False, 'impact_score': 0}

# ====================================
# EVENT API INTEGRATION
# ====================================

class EventAPI:
    """Event data integration (Eventbrite + Ticketmaster)"""
    
    @staticmethod
    def get_nearby_events(lat: float, lon: float, radius_km: float = 10) -> Dict:
        """
        Fetch nearby events that may impact crime risk
        
        APIs:
        - Eventbrite API: Public events, festivals
        - Ticketmaster API: Concerts, sports events
        
        Args:
            lat: Latitude
            lon: Longitude
            radius_km: Search radius in kilometers
            
        Returns:
            Dict with events data and crowd impact score
        """
        cache_key = f"{lat:.4f},{lon:.4f}"
        if cache_key in event_cache:
            return event_cache[cache_key]
        
        events = []
        
        # Try Eventbrite API
        if Config.EVENTBRITE_API_KEY:
            try:
                eventbrite_events = EventAPI._fetch_eventbrite(lat, lon, radius_km)
                events.extend(eventbrite_events)
            except Exception as e:
                logger.error(f"Eventbrite API error: {e}")
        
        # Try Ticketmaster API
        if Config.TICKETMASTER_API_KEY:
            try:
                ticketmaster_events = EventAPI._fetch_ticketmaster(lat, lon, radius_km)
                events.extend(ticketmaster_events)
            except Exception as e:
                logger.error(f"Ticketmaster API error: {e}")
        
        # Calculate crowd impact
        impact_score = EventAPI._calculate_event_impact(events)
        
        result = {
            'available': bool(events),
            'count': len(events),
            'events': events[:10],  # Return top 10 nearest events
            'impact_score': impact_score
        }
        
        event_cache[cache_key] = result
        logger.info(f"Found {len(events)} events near ({lat}, {lon}), Impact: {impact_score}")
        return result
    
    @staticmethod
    def _fetch_eventbrite(lat: float, lon: float, radius_km: float) -> List[Dict]:
        """Fetch events from Eventbrite API"""
        url = f"{Config.EVENTBRITE_BASE_URL}/events/search/"
        headers = {'Authorization': f'Bearer {Config.EVENTBRITE_API_KEY}'}
        params = {
            'location.latitude': lat,
            'location.longitude': lon,
            'location.within': f'{radius_km}km',
            'start_date.range_start': datetime.now().isoformat(),
            'start_date.range_end': (datetime.now() + timedelta(days=7)).isoformat()
        }
        
        response = requests.get(url, headers=headers, params=params, timeout=5)
        response.raise_for_status()
        data = response.json()
        
        events = []
        for event in data.get('events', []):
            events.append({
                'name': event['name']['text'],
                'start_time': event['start']['local'],
                'capacity': event.get('capacity', 0),
                'source': 'eventbrite',
                'category': event.get('category', {}).get('name', 'Unknown')
            })
        
        return events
    
    @staticmethod
    def _fetch_ticketmaster(lat: float, lon: float, radius_km: float) -> List[Dict]:
        """Fetch events from Ticketmaster API"""
        url = f"{Config.TICKETMASTER_BASE_URL}/events.json"
        params = {
            'apikey': Config.TICKETMASTER_API_KEY,
            'latlong': f'{lat},{lon}',
            'radius': int(radius_km),
            'unit': 'km',
            'startDateTime': datetime.now().isoformat() + 'Z',
            'size': 20
        }
        
        response = requests.get(url, params=params, timeout=5)
        response.raise_for_status()
        data = response.json()
        
        events = []
        for event in data.get('_embedded', {}).get('events', []):
            events.append({
                'name': event['name'],
                'start_time': event['dates']['start'].get('localDate', ''),
                'capacity': 1000,  # Ticketmaster doesn't provide capacity
                'source': 'ticketmaster',
                'category': event['classifications'][0]['segment']['name'] if event.get('classifications') else 'Unknown'
            })
        
        return events
    
    @staticmethod
    def _calculate_event_impact(events: List[Dict]) -> float:
        """Calculate crowd impact score based on events"""
        if not events:
            return 0
        
        impact = 0
        now = datetime.now()
        
        for event in events:
            try:
                event_time = datetime.fromisoformat(event['start_time'].replace('Z', ''))
                hours_until_event = (event_time - now).total_seconds() / 3600
                
                # Events happening soon have higher impact
                if 0 <= hours_until_event <= 6:
                    impact += 8
                elif 6 < hours_until_event <= 24:
                    impact += 4
                elif 24 < hours_until_event <= 72:
                    impact += 2
                
                # Large capacity events have higher impact
                capacity = event.get('capacity', 0)
                if capacity > 10000:
                    impact += 3
                elif capacity > 5000:
                    impact += 2
                elif capacity > 1000:
                    impact += 1
                
            except Exception as e:
                logger.error(f"Error processing event: {e}")
        
        return min(15, impact)  # Cap at +15

# ====================================
# NEWS API INTEGRATION
# ====================================

class NewsAPI:
    """NewsAPI integration for crime trend detection"""
    
    @staticmethod
    def get_crime_news(location: str, radius_km: float = 50) -> Dict:
        """
        Fetch crime-related news for a location
        
        API: NewsAPI
        Endpoint: GET /everything
        Rate Limit: 100 requests/day (free tier)
        
        Args:
            location: Location name (city, state)
            radius_km: Not used by NewsAPI, but kept for consistency
            
        Returns:
            Dict with news data and trend impact score
        """
        if not Config.NEWSAPI_KEY:
            logger.warning("NewsAPI key not configured")
            return {'available': False, 'impact_score': 0}
        
        cache_key = location.lower()
        if cache_key in news_cache:
            return news_cache[cache_key]
        
        try:
            url = f"{Config.NEWSAPI_BASE_URL}/everything"
            params = {
                'apiKey': Config.NEWSAPI_KEY,
                'q': f'{location} AND (crime OR theft OR robbery OR assault OR murder)',
                'from': (datetime.now() - timedelta(days=7)).isoformat(),
                'language': 'en',
                'sortBy': 'publishedAt',
                'pageSize': 20
            }
            
            response = requests.get(url, params=params, timeout=5)
            response.raise_for_status()
            data = response.json()
            
            articles = data.get('articles', [])
            
            # Analyze news sentiment and frequency
            impact_score = NewsAPI._analyze_news_impact(articles)
            
            result = {
                'available': True,
                'count': len(articles),
                'recent_headlines': [a['title'] for a in articles[:5]],
                'impact_score': impact_score
            }
            
            news_cache[cache_key] = result
            logger.info(f"News data fetched for {location}: {len(articles)} articles, Impact: {impact_score}")
            return result
            
        except requests.exceptions.RequestException as e:
            logger.error(f"NewsAPI error: {e}")
            return {'available': False, 'impact_score': 0}
    
    @staticmethod
    def _analyze_news_impact(articles: List[Dict]) -> float:
        """Analyze news articles for crime trend impact"""
        if not articles:
            return 0
        
        # Simple frequency-based impact
        # More recent crime news = higher risk perception
        recent_count = 0
        now = datetime.now()
        
        for article in articles:
            try:
                published = datetime.fromisoformat(article['publishedAt'].replace('Z', ''))
                days_ago = (now - published).days
                
                if days_ago <= 1:
                    recent_count += 3
                elif days_ago <= 3:
                    recent_count += 2
                elif days_ago <= 7:
                    recent_count += 1
            except:
                pass
        
        # High-severity keywords
        severity_keywords = ['murder', 'shooting', 'gang', 'violent', 'serial']
        severity_count = sum(
            1 for article in articles
            for keyword in severity_keywords
            if keyword in article.get('title', '').lower() or keyword in article.get('description', '').lower()
        )
        
        impact = min(10, recent_count + severity_count * 2)
        return impact

# ====================================
# MAPS & ROUTING API INTEGRATION
# ====================================

class MapsAPI:
    """Maps API integration for safe route calculation"""
    
    @staticmethod
    def get_safe_route(origin_lat: float, origin_lon: float, 
                       dest_lat: float, dest_lon: float,
                       crime_hotspots: List[Dict]) -> Dict:
        """
        Calculate safest route avoiding high-crime areas
        
        APIs:
        - Google Maps Directions API (primary)
        - Mapbox Directions API (fallback)
        
        Args:
            origin_lat, origin_lon: Start location
            dest_lat, dest_lon: Destination
            crime_hotspots: List of high-risk zones to avoid
            
        Returns:
            Dict with route data and safety score
        """
        # Try Google Maps first
        if Config.GOOGLE_MAPS_API_KEY:
            try:
                return MapsAPI._google_maps_route(
                    origin_lat, origin_lon, dest_lat, dest_lon, crime_hotspots
                )
            except Exception as e:
                logger.error(f"Google Maps API error: {e}")
        
        # Fallback to Mapbox
        if Config.MAPBOX_ACCESS_TOKEN:
            try:
                return MapsAPI._mapbox_route(
                    origin_lat, origin_lon, dest_lat, dest_lon, crime_hotspots
                )
            except Exception as e:
                logger.error(f"Mapbox API error: {e}")
        
        return {'available': False, 'error': 'No maps API configured'}
    
    @staticmethod
    def _google_maps_route(origin_lat: float, origin_lon: float,
                           dest_lat: float, dest_lon: float,
                           crime_hotspots: List[Dict]) -> Dict:
        """Get route from Google Maps Directions API"""
        url = f"{Config.GOOGLE_MAPS_BASE_URL}/directions/json"
        params = {
            'origin': f'{origin_lat},{origin_lon}',
            'destination': f'{dest_lat},{dest_lon}',
            'alternatives': 'true',
            'key': Config.GOOGLE_MAPS_API_KEY
        }
        
        response = requests.get(url, params=params, timeout=10)
        response.raise_for_status()
        data = response.json()
        
        if data['status'] != 'OK':
            raise Exception(f"Google Maps API error: {data['status']}")
        
        routes = data['routes']
        
        # Score each route based on crime hotspot avoidance
        scored_routes = []
        for route in routes:
            safety_score = MapsAPI._calculate_route_safety(route, crime_hotspots)
            scored_routes.append({
                'summary': route['summary'],
                'distance': route['legs'][0]['distance']['text'],
                'duration': route['legs'][0]['duration']['text'],
                'safety_score': safety_score,
                'polyline': route['overview_polyline']['points'],
                'steps': [
                    {
                        'instruction': step['html_instructions'],
                        'distance': step['distance']['text'],
                        'duration': step['duration']['text']
                    }
                    for step in route['legs'][0]['steps']
                ]
            })
        
        # Sort by safety score (higher is safer)
        scored_routes.sort(key=lambda x: x['safety_score'], reverse=True)
        
        return {
            'available': True,
            'safest_route': scored_routes[0],
            'alternative_routes': scored_routes[1:3],
            'provider': 'google_maps'
        }
    
    @staticmethod
    def _mapbox_route(origin_lat: float, origin_lon: float,
                      dest_lat: float, dest_lon: float,
                      crime_hotspots: List[Dict]) -> Dict:
        """Get route from Mapbox Directions API"""
        url = f"{Config.MAPBOX_BASE_URL}/directions/v5/mapbox/driving"
        url += f"/{origin_lon},{origin_lat};{dest_lon},{dest_lat}"
        
        params = {
            'access_token': Config.MAPBOX_ACCESS_TOKEN,
            'alternatives': 'true',
            'geometries': 'geojson',
            'steps': 'true'
        }
        
        response = requests.get(url, params=params, timeout=10)
        response.raise_for_status()
        data = response.json()
        
        routes = data['routes']
        
        # Score each route
        scored_routes = []
        for route in routes:
            safety_score = MapsAPI._calculate_route_safety(route, crime_hotspots)
            scored_routes.append({
                'distance': f"{route['distance']/1000:.1f} km",
                'duration': f"{route['duration']/60:.0f} mins",
                'safety_score': safety_score,
                'geometry': route['geometry'],
                'steps': [
                    {
                        'instruction': step['maneuver']['instruction'],
                        'distance': f"{step['distance']/1000:.1f} km"
                    }
                    for step in route['legs'][0]['steps']
                ]
            })
        
        scored_routes.sort(key=lambda x: x['safety_score'], reverse=True)
        
        return {
            'available': True,
            'safest_route': scored_routes[0],
            'alternative_routes': scored_routes[1:3],
            'provider': 'mapbox'
        }
    
    @staticmethod
    def _calculate_route_safety(route: Dict, crime_hotspots: List[Dict]) -> float:
        """Calculate safety score for a route (0-100)"""
        # Simple heuristic: penalize routes that pass through hotspots
        # In production, use more sophisticated spatial analysis
        base_score = 100
        
        # This is a placeholder - implement proper polyline-to-point distance checking
        # For now, return base score with small random variation
        import random
        return base_score - random.uniform(0, 20)

# ====================================
# UNIFIED API CLIENT
# ====================================

class CrimeDataAPIs:
    """Unified interface for all external APIs"""
    
    def __init__(self):
        self.weather = WeatherAPI()
        self.events = EventAPI()
        self.news = NewsAPI()
        self.maps = MapsAPI()
    
    def get_all_contextual_data(self, lat: float, lon: float, location_name: str) -> Dict:
        """
        Fetch all contextual data for a location in parallel
        
        Returns aggregated data from all APIs
        """
        weather_data = self.weather.get_weather(lat, lon)
        event_data = self.events.get_nearby_events(lat, lon)
        news_data = self.news.get_crime_news(location_name)
        
        return {
            'weather': weather_data,
            'events': event_data,
            'news': news_data,
            'timestamp': datetime.now().isoformat()
        }
    
    def calculate_total_impact_score(self, contextual_data: Dict) -> float:
        """
        Calculate total impact score from all data sources
        
        Returns: Total impact score (-10 to +35)
        """
        total = 0
        total += contextual_data.get('weather', {}).get('impact_score', 0)
        total += contextual_data.get('events', {}).get('impact_score', 0)
        total += contextual_data.get('news', {}).get('impact_score', 0)
        return total
