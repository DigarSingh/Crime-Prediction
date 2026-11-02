"""
Configuration Management for Crime Prediction Platform
Loads environment variables and provides application settings
"""

import os
from dotenv import load_dotenv
from pathlib import Path

# Load environment variables from .env file
load_dotenv()

class Config:
    """Application configuration class"""
    
    # ====================================
    # API KEYS
    # ====================================
    OPENWEATHER_API_KEY = os.getenv('OPENWEATHER_API_KEY', '')
    EVENTBRITE_API_KEY = os.getenv('EVENTBRITE_API_KEY', '')
    TICKETMASTER_API_KEY = os.getenv('TICKETMASTER_API_KEY', '')
    NEWSAPI_KEY = os.getenv('NEWSAPI_KEY', '')
    GOOGLE_MAPS_API_KEY = os.getenv('GOOGLE_MAPS_API_KEY', '')
    MAPBOX_ACCESS_TOKEN = os.getenv('MAPBOX_ACCESS_TOKEN', '')
    
    # ====================================
    # FIREBASE
    # ====================================
    FIREBASE_CREDENTIALS_PATH = os.getenv('FIREBASE_CREDENTIALS_PATH', 'firebase_credentials.json')
    
    # ====================================
    # DATABASE
    # ====================================
    DATABASE_URL = os.getenv('DATABASE_URL', 'sqlite:///crime_prediction.db')
    REDIS_URL = os.getenv('REDIS_URL', 'redis://localhost:6379/0')
    
    # ====================================
    # FLASK SETTINGS
    # ====================================
    FLASK_ENV = os.getenv('FLASK_ENV', 'development')
    FLASK_DEBUG = os.getenv('FLASK_DEBUG', 'True') == 'True'
    SECRET_KEY = os.getenv('SECRET_KEY', 'dev-secret-key-change-in-production')
    PORT = int(os.getenv('PORT', 5000))
    
    # ====================================
    # API RATE LIMITING
    # ====================================
    RATE_LIMIT_WEATHER = int(os.getenv('RATE_LIMIT_WEATHER', 60))
    RATE_LIMIT_NEWS = int(os.getenv('RATE_LIMIT_NEWS', 100))
    RATE_LIMIT_EVENTS = int(os.getenv('RATE_LIMIT_EVENTS', 50))
    
    # ====================================
    # DATA UPDATE INTERVALS (seconds)
    # ====================================
    WEATHER_UPDATE_INTERVAL = int(os.getenv('WEATHER_UPDATE_INTERVAL', 1800))
    EVENT_UPDATE_INTERVAL = int(os.getenv('EVENT_UPDATE_INTERVAL', 3600))
    NEWS_UPDATE_INTERVAL = int(os.getenv('NEWS_UPDATE_INTERVAL', 7200))
    HOTSPOT_UPDATE_INTERVAL = int(os.getenv('HOTSPOT_UPDATE_INTERVAL', 900))
    
    # ====================================
    # GEOFENCING SETTINGS
    # ====================================
    GEOFENCE_CHECK_RADIUS = float(os.getenv('GEOFENCE_CHECK_RADIUS', 10))
    ALERT_THROTTLE_SECONDS = int(os.getenv('ALERT_THROTTLE_SECONDS', 300))
    
    # ====================================
    # ML MODEL SETTINGS
    # ====================================
    MODEL_PATH = os.getenv('MODEL_PATH', 'models/crime_prediction_model.pkl')
    MODEL_RETRAIN_INTERVAL = int(os.getenv('MODEL_RETRAIN_INTERVAL', 86400))
    MIN_TRAINING_SAMPLES = int(os.getenv('MIN_TRAINING_SAMPLES', 1000))
    
    # ====================================
    # LOGGING
    # ====================================
    LOG_LEVEL = os.getenv('LOG_LEVEL', 'INFO')
    LOG_FILE = os.getenv('LOG_FILE', 'logs/crime_prediction.log')
    
    # ====================================
    # API ENDPOINTS
    # ====================================
    OPENWEATHER_BASE_URL = "https://api.openweathermap.org/data/2.5"
    EVENTBRITE_BASE_URL = "https://www.eventbriteapi.com/v3"
    TICKETMASTER_BASE_URL = "https://app.ticketmaster.com/discovery/v2"
    NEWSAPI_BASE_URL = "https://newsapi.org/v2"
    GOOGLE_MAPS_BASE_URL = "https://maps.googleapis.com/maps/api"
    MAPBOX_BASE_URL = "https://api.mapbox.com"
    
    # ====================================
    # DATA SOURCES
    # ====================================
    CRIME_DATA_SOURCES = {
        'ncrb': {
            'name': 'National Crime Records Bureau (India)',
            'url': 'https://ncrb.gov.in/en/crime-india',
            'type': 'historical',
            'update_frequency': 'yearly'
        },
        'open_gov': {
            'name': 'Open Government Data Platform (India)',
            'url': 'https://data.gov.in/',
            'type': 'historical',
            'update_frequency': 'monthly'
        },
        'kaggle': {
            'name': 'Kaggle Crime Datasets',
            'url': 'https://www.kaggle.com/datasets',
            'type': 'training',
            'update_frequency': 'static'
        }
    }
    
    @staticmethod
    def validate_api_keys():
        """Validate that required API keys are present"""
        warnings = []
        errors = []
        
        # Critical APIs
        if not Config.OPENWEATHER_API_KEY:
            warnings.append("OpenWeather API key not configured - weather data disabled")
        
        if not Config.NEWSAPI_KEY:
            warnings.append("NewsAPI key not configured - news trends disabled")
        
        # Optional APIs
        if not Config.GOOGLE_MAPS_API_KEY and not Config.MAPBOX_ACCESS_TOKEN:
            warnings.append("No maps API configured - using basic routing")
        
        if not Config.EVENTBRITE_API_KEY and not Config.TICKETMASTER_API_KEY:
            warnings.append("No event APIs configured - event data disabled")
        
        if not os.path.exists(Config.FIREBASE_CREDENTIALS_PATH):
            warnings.append("Firebase credentials not found - push notifications disabled")
        
        return {'errors': errors, 'warnings': warnings}
    
    @staticmethod
    def get_api_status():
        """Get status of all API integrations"""
        return {
            'weather': bool(Config.OPENWEATHER_API_KEY),
            'news': bool(Config.NEWSAPI_KEY),
            'events': bool(Config.EVENTBRITE_API_KEY or Config.TICKETMASTER_API_KEY),
            'maps': bool(Config.GOOGLE_MAPS_API_KEY or Config.MAPBOX_ACCESS_TOKEN),
            'notifications': os.path.exists(Config.FIREBASE_CREDENTIALS_PATH)
        }

# Create logs directory if it doesn't exist
Path('logs').mkdir(exist_ok=True)
Path('models').mkdir(exist_ok=True)
Path('uploads').mkdir(exist_ok=True)
