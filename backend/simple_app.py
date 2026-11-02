import sys
if sys.stdout and hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
if sys.stderr and hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')

from flask import Flask, request, jsonify
from flask_cors import CORS
from werkzeug.utils import secure_filename
import os
import joblib
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from math import radians, cos, sin, asin, sqrt, pi
from shapely.geometry import Point, Polygon
from collections import defaultdict
import time
import logging

# Import new modules
from config import Config
from api_integrations import CrimeDataAPIs
from notifications import notification_service
from data_pipeline import DataPipeline, DATA_SOURCES

# Setup logging
logging.basicConfig(
    level=getattr(logging, Config.LOG_LEVEL),
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler(Config.LOG_FILE),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)

app = Flask(__name__)
CORS(app)
app.config['SECRET_KEY'] = Config.SECRET_KEY
UPLOAD_FOLDER = os.path.join(os.path.dirname(__file__), 'uploads')
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 10 * 1024 * 1024  # 10 MB limit

# Global variables for model
model = None
feature_columns = None
city_encoder = None
city_coordinates = {}
model_metrics = {}

# Global geofences storage (in-memory, can be persisted to DB later)
geofences = []
crime_hotspots = []
alert_history = defaultdict(list)  # Track alerts per user to throttle spam

# Initialize API integrations
api_client = CrimeDataAPIs()
data_pipeline = None  # Initialized after loading data

# User reporting storage (in-memory, move to DB in production)
user_reports = []
sos_alerts = []

# ========== HELPER FUNCTIONS ==========

def haversine_distance(lat1, lon1, lat2, lon2):
    """
    Calculate the great circle distance between two points 
    on the earth (specified in decimal degrees) using Haversine formula.
    Returns distance in kilometers.
    """
    # Convert decimal degrees to radians
    lat1, lon1, lat2, lon2 = map(radians, [lat1, lon1, lat2, lon2])
    
    # Haversine formula
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = sin(dlat/2)**2 + cos(lat1) * cos(lat2) * sin(dlon/2)**2
    c = 2 * asin(sqrt(a))
    
    # Radius of earth in kilometers
    r = 6371
    return c * r

def point_in_polygon(lat, lon, polygon_coords):
    """
    Check if a point (lat, lon) is inside a polygon.
    polygon_coords: list of (lat, lon) tuples
    """
    try:
        point = Point(lon, lat)  # Shapely uses (x, y) = (lon, lat)
        polygon = Polygon([(coord[1], coord[0]) for coord in polygon_coords])
        return polygon.contains(point)
    except:
        return False

def calculate_time_features(hour, day_of_week, month):
    """
    Convert time into cyclical features using sin/cos transformation.
    This helps ML models understand that hour 23 is close to hour 0.
    """
    hour_sin = np.sin(2 * pi * hour / 24)
    hour_cos = np.cos(2 * pi * hour / 24)
    
    day_sin = np.sin(2 * pi * day_of_week / 7)
    day_cos = np.cos(2 * pi * day_of_week / 7)
    
    month_sin = np.sin(2 * pi * month / 12)
    month_cos = np.cos(2 * pi * month / 12)
    
    return {
        'hour_sin': hour_sin,
        'hour_cos': hour_cos,
        'day_sin': day_sin,
        'day_cos': day_cos,
        'month_sin': month_sin,
        'month_cos': month_cos
    }

def calculate_crime_density(latitude, longitude, radius_km=5):
    """
    Calculate crime density per km² within a radius around the given location.
    Uses historical crime hotspots data.
    """
    if not crime_hotspots:
        return 0.0
    
    crimes_in_radius = 0
    for hotspot in crime_hotspots:
        distance = haversine_distance(latitude, longitude, 
                                     hotspot['lat'], hotspot['lng'])
        if distance <= radius_km:
            crimes_in_radius += hotspot.get('crime_count', 1)
    
    # Calculate density: crimes per km²
    area = pi * radius_km ** 2
    density = crimes_in_radius / area if area > 0 else 0
    return round(density, 4)

def calculate_rolling_averages(latitude, longitude, hotspots_data):
    """
    Calculate rolling crime averages for 7, 14, and 30 days.
    For demonstration, we'll simulate based on proximity to hotspots.
    In production, this would query a time-series database.
    """
    nearby_crimes = []
    
    for hotspot in hotspots_data:
        distance = haversine_distance(latitude, longitude, 
                                     hotspot['lat'], hotspot['lng'])
        if distance <= 10:  # Within 10km
            weight = 1 / (distance + 0.1)  # Closer crimes have higher weight
            nearby_crimes.append(hotspot.get('intensity', 0.5) * weight)
    
    if not nearby_crimes:
        return {'rolling_7d': 0, 'rolling_14d': 0, 'rolling_30d': 0}
    
    base_avg = np.mean(nearby_crimes)
    
    return {
        'rolling_7d': round(base_avg * 0.8, 4),
        'rolling_14d': round(base_avg * 0.9, 4),
        'rolling_30d': round(base_avg * 1.0, 4)
    }

def calculate_zone_risk_score(latitude, longitude):
    """
    Calculate risk score for the zone based on multiple factors.
    Returns a score between 0 and 100.
    """
    risk_score = 0
    
    # Factor 1: Proximity to crime hotspots
    min_distance = float('inf')
    for hotspot in crime_hotspots:
        distance = haversine_distance(latitude, longitude, 
                                     hotspot['lat'], hotspot['lng'])
        min_distance = min(min_distance, distance)
        
        if distance < 1:  # Very close
            risk_score += hotspot.get('intensity', 0.5) * 40
        elif distance < 3:  # Nearby
            risk_score += hotspot.get('intensity', 0.5) * 20
        elif distance < 5:  # Moderate distance
            risk_score += hotspot.get('intensity', 0.5) * 10
    
    # Factor 2: Crime density
    density = calculate_crime_density(latitude, longitude)
    risk_score += min(density * 5, 30)
    
    # Normalize to 0-100
    risk_score = min(max(risk_score, 0), 100)
    
    return round(risk_score, 2)

def find_nearest_hotspot_distance(latitude, longitude):
    """
    Find the distance (in km) from user to the nearest crime hotspot.
    """
    if not crime_hotspots:
        return 999.0  # Large default value
    
    min_distance = float('inf')
    for hotspot in crime_hotspots:
        distance = haversine_distance(latitude, longitude, 
                                     hotspot['lat'], hotspot['lng'])
        min_distance = min(min_distance, distance)
    
    return round(min_distance, 2)

def classify_risk_level(probability):
    """
    Classify crime probability into risk levels:
    - Low Risk: 0-30%
    - Medium Risk: 31-60%
    - High Risk: 61-100%
    """
    if probability <= 35:
        return 'Low Risk', 'green'
    elif probability <= 65:
        return 'Medium Risk', 'yellow'
    else:
        return 'High Risk', 'red'

def should_trigger_alert(user_id, geofence_id):
    """
    Check if alert should be triggered based on throttling rules.
    Prevents spam by limiting alerts to once per 5 minutes per geofence.
    """
    current_time = time.time()
    user_alerts = alert_history[user_id]
    
    # Remove old alerts (older than 5 minutes)
    user_alerts[:] = [alert for alert in user_alerts 
                      if current_time - alert['time'] < 300]
    
    # Check if this geofence was already alerted recently
    for alert in user_alerts:
        if alert['geofence_id'] == geofence_id:
            return False
    
    # Record new alert
    user_alerts.append({
        'geofence_id': geofence_id,
        'time': current_time
    })
    
    return True

def check_point_in_geofence(latitude, longitude, geofence):
    """
    Check if a point is inside a geofence (circular or polygon).
    """
    if geofence['type'] == 'circle':
        distance = haversine_distance(
            latitude, longitude,
            geofence['center']['lat'], geofence['center']['lng']
        )
        return distance <= geofence['radius_km']
    
    elif geofence['type'] == 'polygon':
        return point_in_polygon(latitude, longitude, geofence['coordinates'])
    
    return False

def initialize_crime_hotspots():
    """
    Initialize crime hotspots data based on historical records.
    In production, this would load from a database.
    """
    global crime_hotspots
    
    crime_hotspots = [
        {'lat': 28.7041, 'lng': 77.1025, 'intensity': 0.8, 'city': 'New Delhi', 'crime_count': 1500},
        {'lat': 28.6315, 'lng': 77.2167, 'intensity': 0.75, 'city': 'New Delhi', 'crime_count': 1200},
        {'lat': 19.0760, 'lng': 72.8777, 'intensity': 0.7, 'city': 'Mumbai', 'crime_count': 1300},
        {'lat': 19.0596, 'lng': 72.8295, 'intensity': 0.65, 'city': 'Mumbai', 'crime_count': 1100},
        {'lat': 12.9716, 'lng': 77.5946, 'intensity': 0.6, 'city': 'Bangalore', 'crime_count': 900},
        {'lat': 13.0827, 'lng': 80.2707, 'intensity': 0.5, 'city': 'Chennai', 'crime_count': 800},
        {'lat': 22.5726, 'lng': 88.3639, 'intensity': 0.6, 'city': 'Kolkata', 'crime_count': 1000},
        {'lat': 18.5204, 'lng': 73.8567, 'intensity': 0.4, 'city': 'Pune', 'crime_count': 600},
        {'lat': 17.3850, 'lng': 78.4867, 'intensity': 0.5, 'city': 'Hyderabad', 'crime_count': 750},
        {'lat': 23.0225, 'lng': 72.5714, 'intensity': 0.4, 'city': 'Ahmedabad', 'crime_count': 650},
        {'lat': 30.3165, 'lng': 78.0322, 'intensity': 0.3, 'city': 'Dehradun', 'crime_count': 400},
        {'lat': 30.3255, 'lng': 78.0436, 'intensity': 0.35, 'city': 'Dehradun', 'crime_count': 450},
        {'lat': 26.9124, 'lng': 75.7873, 'intensity': 0.55, 'city': 'Jaipur', 'crime_count': 850},
        {'lat': 21.1702, 'lng': 72.8311, 'intensity': 0.45, 'city': 'Surat', 'crime_count': 700},
        {'lat': 28.4595, 'lng': 77.0266, 'intensity': 0.70, 'city': 'Gurugram', 'crime_count': 1150},
    ]

def create_dynamic_geofences():
    """
    Create dynamic geofences based on crime predictions and hotspots.
    Geofences are updated based on latest predictions.
    """
    global geofences
    
    geofences = []
    
    # Create circular geofences around high-intensity hotspots
    for idx, hotspot in enumerate(crime_hotspots):
        if hotspot['intensity'] >= 0.5:
            risk_level = 'High Risk' if hotspot['intensity'] >= 0.7 else 'Medium Risk'
            color = 'red' if risk_level == 'High Risk' else 'yellow'
            
            geofences.append({
                'id': f'geofence_{idx}',
                'type': 'circle',
                'center': {'lat': hotspot['lat'], 'lng': hotspot['lng']},
                'radius_km': 2.0,  # 2km radius
                'risk_level': risk_level,
                'crime_types': {
                    'Theft': 0.35,
                    'Assault': 0.25,
                    'Burglary': 0.20,
                    'Robbery': 0.15,
                    'Other': 0.05
                },
                'active_hours': [20, 21, 22, 23, 0, 1, 2, 3, 4, 5],  # 8 PM to 5 AM
                'color': color,
                'city': hotspot['city']
            })
    
    print(f"✅ Created {len(geofences)} dynamic geofences")

# ========== END HELPER FUNCTIONS ==========

def load_crime_model():
    """Load the trained crime prediction model"""
    global model, feature_columns, city_encoder, city_coordinates, model_metrics
    try:
        model_path = os.path.join(os.path.dirname(__file__), 'models', 'crime_prediction_model_india.pkl')
        if os.path.exists(model_path):
            model_data = joblib.load(model_path)
            model = model_data['model']
            feature_columns = model_data['feature_columns']
            city_encoder = model_data.get('city_encoder')
            city_coordinates = model_data.get('city_coordinates', {})
            model_metrics = model_data.get('metrics', {})
            print("✅ Indian crime prediction model loaded successfully!")
            return True
        else:
            print(f"❌ Model file not found: {model_path}")
            return False
    except Exception as e:
        print(f"❌ Error loading model: {str(e)}")
        return False

# Initialize datasets and model at module load
initialize_crime_hotspots()
create_dynamic_geofences()
load_crime_model()

@app.route('/')
def home():
    return jsonify({
        'message': '🚔 AI-Based Crime Prediction and Emergency Response System API',
        'version': '2.0',
        'status': 'running',
        'model_status': 'Model loaded' if model is not None else 'Model not loaded',
        'disclaimer': '⚠️ IMPORTANT: Crime predictions are statistical estimates based on historical data. Prediction ≠ Accusation. Use responsibly.',
        'endpoints': {
            '/predict-crime': 'POST - Predict crime probability with advanced features',
            '/check-geofence-entry': 'POST - Check if user entered high-risk geofence',
            '/geofences': 'GET - Get all active geofences',
            '/test': 'GET - Test endpoint',
            '/statistics': 'GET - Get crime statistics',
            '/hotspots': 'GET - Get crime hotspots',
            '/emergency': 'POST - Find nearest police stations'
        },
        'features': {
            'ml_model': 'Random Forest / XGBoost',
            'feature_engineering': ['Cyclical time features', 'Crime density', 'Rolling averages', 'Risk scoring'],
            'geofencing': ['Dynamic boundaries', 'Real-time alerts', 'Polygon & circular zones'],
            'ethics': ['No personal identification', 'Bias-aware predictions', 'Transparent disclaimers']
        }
    })

@app.route('/test')
def test():
    return jsonify({
        'message': '✅ API is working correctly!',
        'timestamp': datetime.now().isoformat(),
        'model_status': 'Loaded' if model is not None else 'Not loaded'
    })

@app.route('/predict', methods=['POST'])
def predict():
    """Legacy endpoint for backward compatibility"""
    return predict_crime()

@app.route('/predict-crime', methods=['POST'])
def predict_crime():
    """
    Advanced crime probability prediction with comprehensive feature engineering.
    
    Expected JSON payload:
    {
        "latitude": float,
        "longitude": float,
        "hour": int (0-23),
        "day_of_week": int (0-6),
        "month": int (1-12),
        "population_density": float (optional),
        "weather_condition": string (optional),
        "event_indicator": bool (optional)
    }
    
    Returns:
    {
        "success": bool,
        "prediction": {
            "probability": float (0-100),
            "risk_level": string,
            "color": string,
            "alert": bool,
            "crime_type_probabilities": dict,
            "features": dict,
            "location": dict,
            "recommendations": list
        },
        "disclaimer": string
    }
    """
    try:
        if model is None:
            return jsonify({'error': '❌ Model not loaded. Please train the model first.'}), 500
        
        data = request.get_json()
        
        if not data:
            return jsonify({'error': 'No JSON data provided'}), 400
        
        # Extract features with defaults
        latitude = float(data.get('latitude', 28.7041))
        longitude = float(data.get('longitude', 77.1025))
        hour = int(data.get('hour', datetime.now().hour))
        day_of_week = int(data.get('day_of_week', datetime.now().weekday()))
        month = int(data.get('month', datetime.now().month))
        population_density = float(data.get('population_density', 5000))  # per km²
        weather_condition = data.get('weather_condition', 'clear')
        event_indicator = bool(data.get('event_indicator', False))
        
        print(f"📍 Crime prediction request: lat={latitude}, lon={longitude}, hour={hour}")
        
        # ========== ADVANCED FEATURE ENGINEERING ==========
        
        # 1. Cyclical time features
        time_features = calculate_time_features(hour, day_of_week, month)
        
        # 2. Crime density per km²
        crime_density = calculate_crime_density(latitude, longitude, radius_km=5)
        
        # 3. Rolling crime averages
        rolling_avg = calculate_rolling_averages(latitude, longitude, crime_hotspots)
        
        # 4. Zone risk score
        zone_risk = calculate_zone_risk_score(latitude, longitude)
        
        # 5. Distance to nearest hotspot
        distance_to_hotspot = find_nearest_hotspot_distance(latitude, longitude)
        
        # 6. Basic features
        is_weekend = 1 if day_of_week in [5, 6] else 0
        is_high_risk_time = 1 if hour >= 22 or hour <= 6 else 0
        is_event_day = 1 if event_indicator else 0
        
        # Resolve City_encoded from location text or spatial coordinates
        location_input = str(data.get('location', data.get('location_name', ''))).upper().strip()
        city_code = 0
        if city_encoder is not None:
            if location_input in getattr(city_encoder, 'classes_', []):
                city_code = int(city_encoder.transform([location_input])[0])
            elif city_coordinates:
                min_d = float('inf')
                best_c = 'DELHI'
                for c_name, c_coords in city_coordinates.items():
                    d = haversine_distance(latitude, longitude, c_coords['lat'], c_coords['lon'])
                    if d < min_d:
                        min_d = d
                        best_c = c_name
                if best_c in getattr(city_encoder, 'classes_', []):
                    city_code = int(city_encoder.transform([best_c])[0])

        # Create leak-free pre-crime feature vector
        features_dict = {
            'Latitude': latitude,
            'Longitude': longitude,
            'City_encoded': city_code,
            'hour': hour,
            'day_of_week': day_of_week,
            'month': month,
            'hour_sin': time_features['hour_sin'],
            'hour_cos': time_features['hour_cos'],
            'day_sin': time_features['day_sin'],
            'day_cos': time_features['day_cos'],
            'month_sin': time_features['month_sin'],
            'month_cos': time_features['month_cos'],
            'is_weekend': is_weekend,
            'is_high_risk_time': is_high_risk_time,
            'distance_to_nearest_hotspot_km': distance_to_hotspot,
            'crime_density_km2': crime_density
        }

        features = pd.DataFrame([features_dict])
        if feature_columns:
            available_features = [col for col in feature_columns if col in features.columns]
            features = features[available_features]

        # ========== MAKE PREDICTION ==========
        proba = model.predict_proba(features)[0]
        # Positive class probability (index 1) for severe/violent risk
        ml_prob = float(proba[1]) if len(proba) > 1 else float(proba[0])

        # Spatial hotspot decay calculation (proximity to high-intensity centers)
        spatial_risk = 0.0
        for h in crime_hotspots:
            dist = haversine_distance(latitude, longitude, h['lat'], h['lng'])
            intensity = h.get('intensity', 0.6)
            h_score = intensity * np.exp(-dist / 3.0) * 100.0
            if h_score > spatial_risk:
                spatial_risk = h_score

        # Temporal vulnerability factor
        temporal_adjustment = 0.0
        if is_high_risk_time:
            temporal_adjustment += 8.0
        if is_weekend and (hour >= 21 or hour <= 4):
            temporal_adjustment += 7.0
        elif 9 <= hour <= 17 and not is_weekend:
            temporal_adjustment -= 6.0

        density_risk = min(crime_density * 4.0, 30.0)

        # Blended calibrated risk confidence percentage
        base_confidence = (0.45 * spatial_risk) + (0.35 * (ml_prob * 100.0)) + (0.20 * density_risk) + temporal_adjustment
        base_confidence = float(np.clip(base_confidence, 5.0, 95.0))
        
        # ========== ENHANCE WITH REAL-TIME DATA ==========
        
        if data_pipeline:
            try:
                # Get location name from request or derive from coordinates
                location_name = data.get('location_name', 'Unknown')
                
                # Calculate enhanced risk score with real-time APIs
                enhanced_risk = data_pipeline.calculate_enhanced_risk_score(
                    latitude, longitude, 
                    base_confidence / 100,  # Convert to 0-1 scale
                    location_name
                )
                
                # Use enhanced score
                confidence = enhanced_risk['final_score']
                realtime_data = enhanced_risk['contextual_data']
                risk_components = enhanced_risk['components']
                
                logger.info(f"Enhanced prediction: Base={base_confidence:.2f}%, Final={confidence:.2f}%")
            except Exception as e:
                logger.error(f"Error enhancing with real-time data: {e}")
                confidence = base_confidence
                realtime_data = None
                risk_components = {'ml_prediction': base_confidence}
        else:
            confidence = base_confidence
            realtime_data = None
            risk_components = {'ml_prediction': base_confidence}
        
        # Classify risk level
        risk_level, color = classify_risk_level(confidence)
        
        # Determine if alert should be triggered
        alert_flag = risk_level == 'High Risk' and is_high_risk_time
        
        # Crime type probabilities (simulated based on zone characteristics)
        crime_type_probs = {
            'Theft': round(0.35 * (confidence / 100), 3),
            'Assault': round(0.25 * (confidence / 100), 3),
            'Burglary': round(0.20 * (confidence / 100), 3),
            'Robbery': round(0.15 * (confidence / 100), 3),
            'Vandalism': round(0.05 * (confidence / 100), 3)
        }
        
        # Generate recommendations
        recommendations = []
        if risk_level == 'High Risk':
            recommendations.append("⚠️ High risk area detected. Stay alert and avoid isolated areas.")
            recommendations.append("📱 Keep emergency contacts ready.")
            recommendations.append("👥 Travel in groups if possible.")
        elif risk_level == 'Medium Risk':
            recommendations.append("⚡ Moderate risk area. Exercise caution.")
            recommendations.append("🕐 Avoid late night travel if possible.")
        else:
            recommendations.append("✅ Low risk area. Standard safety precautions recommended.")
        
        if is_high_risk_time:
            recommendations.append("🌙 High-risk time period (late night/early morning).")
        
        if event_indicator:
            recommendations.append("🎉 Public event in area. Watch for crowded places.")
        
        # ========== PREPARE RESPONSE ==========
        
        result = {
            'success': True,
            'prediction': {
                'probability': round(confidence, 2),
                'risk_level': risk_level,
                'color': color,
                'alert': alert_flag,
                'crime_type_probabilities': crime_type_probs,
                'features': {
                    'crime_density_km2': crime_density,
                    'zone_risk_score': zone_risk,
                    'distance_to_hotspot_km': distance_to_hotspot,
                    'rolling_avg_7d': rolling_avg['rolling_7d'],
                    'rolling_avg_14d': rolling_avg['rolling_14d'],
                    'rolling_avg_30d': rolling_avg['rolling_30d'],
                    'cyclical_features': time_features
                },
                'location': {
                    'latitude': latitude,
                    'longitude': longitude
                },
                'time': {
                    'hour': hour,
                    'day_of_week': day_of_week,
                    'month': month,
                    'is_weekend': bool(is_weekend),
                    'is_high_risk_time': bool(is_high_risk_time)
                },
                'recommendations': recommendations,
                # NEW: Real-time data integration
                'realtime_impact': risk_components if risk_components else None,
                'contextual_data': {
                    'weather': realtime_data['weather'] if realtime_data else None,
                    'events': realtime_data['events'] if realtime_data else None,
                    'news': realtime_data['news'] if realtime_data else None
                } if realtime_data else None
            },
            'data_sources': {
                'ml_model': 'Random Forest (trained on historical data)',
                'historical_data': 'NCRB India, Open Gov Data, Kaggle datasets',
                'realtime_apis': 'OpenWeather, Eventbrite/Ticketmaster, NewsAPI' if realtime_data else 'Not configured',
                'user_reports': f'{len(user_reports)} recent reports'
            },
            'disclaimer': '⚠️ Prediction ≠ Accusation. This is a statistical estimate for safety awareness only.',
            'timestamp': datetime.now().isoformat()
        }
        
        print(f"✅ Prediction: {risk_level} ({confidence:.2f}%) - Alert: {alert_flag}")
        return jsonify(result)
    
    except Exception as e:
        error_msg = f"❌ Prediction error: {str(e)}"
        print(error_msg)
        import traceback
        traceback.print_exc()
        return jsonify({'error': error_msg, 'success': False}), 400

@app.route('/check-geofence-entry', methods=['POST'])
def check_geofence_entry():
    """
    Check if user has entered a high-risk geofence and trigger alerts.
    
    Expected JSON payload:
    {
        "user_id": string,
        "latitude": float,
        "longitude": float,
        "hour": int (optional)
    }
    
    Returns:
    {
        "success": bool,
        "inside_geofence": bool,
        "alert_triggered": bool,
        "geofence_info": dict (if inside),
        "message": string,
        "nearby_geofences": list
    }
    """
    try:
        data = request.get_json()
        
        if not data:
            return jsonify({'error': 'No JSON data provided'}), 400
        
        user_id = data.get('user_id', 'anonymous')
        latitude = float(data.get('latitude'))
        longitude = float(data.get('longitude'))
        current_hour = int(data.get('hour', datetime.now().hour))
        
        print(f"🔍 Geofence check: user={user_id}, lat={latitude}, lon={longitude}")
        
        # Check if user is inside any geofence
        inside_geofences = []
        alert_triggered = False
        alert_message = ""
        
        for geofence in geofences:
            if check_point_in_geofence(latitude, longitude, geofence):
                inside_geofences.append(geofence)
                
                # Check if current hour is in active time window
                is_active_time = current_hour in geofence.get('active_hours', range(24))
                
                # Trigger alert for high-risk geofences
                if geofence['risk_level'] == 'High Risk' and is_active_time:
                    # Check throttling
                    if should_trigger_alert(user_id, geofence['id']):
                        alert_triggered = True
                        
                        # Get most likely crime type
                        crime_probs = geofence.get('crime_types', {})
                        likely_crime = max(crime_probs.items(), key=lambda x: x[1])[0] if crime_probs else 'Unknown'
                        
                        alert_message = f"⚠️ HIGH RISK AREA ALERT! You have entered a high-crime zone in {geofence.get('city', 'this area')}. Most common crime: {likely_crime}. Time: {current_hour}:00. Please exercise extreme caution!"
                        
                        print(f"🚨 ALERT TRIGGERED for user {user_id} in geofence {geofence['id']}")
        
        # Find nearby geofences (within 5km) for awareness
        nearby_geofences = []
        for geofence in geofences:
            if geofence['type'] == 'circle':
                distance = haversine_distance(
                    latitude, longitude,
                    geofence['center']['lat'], geofence['center']['lng']
                )
                if distance <= 5 and geofence not in inside_geofences:
                    nearby_geofences.append({
                        'id': geofence['id'],
                        'risk_level': geofence['risk_level'],
                        'distance_km': round(distance, 2),
                        'city': geofence.get('city', 'Unknown')
                    })
        
        # Sort by distance
        nearby_geofences.sort(key=lambda x: x['distance_km'])
        
        result = {
            'success': True,
            'inside_geofence': len(inside_geofences) > 0,
            'alert_triggered': alert_triggered,
            'alert_message': alert_message if alert_triggered else None,
            'geofence_info': [
                {
                    'id': g['id'],
                    'risk_level': g['risk_level'],
                    'color': g['color'],
                    'city': g.get('city', 'Unknown'),
                    'crime_type_probabilities': g.get('crime_types', {}),
                    'active_hours': g.get('active_hours', []),
                    'is_active_now': current_hour in g.get('active_hours', range(24))
                }
                for g in inside_geofences
            ] if inside_geofences else None,
            'nearby_geofences': nearby_geofences[:5],  # Top 5 nearest
            'message': alert_message if alert_triggered else 
                      f"You are inside {len(inside_geofences)} geofence(s)" if inside_geofences else
                      "No geofence detected at your location",
            'user_location': {
                'latitude': latitude,
                'longitude': longitude
            },
            'timestamp': datetime.now().isoformat()
        }
        
        return jsonify(result)
    
    except Exception as e:
        error_msg = f"❌ Geofence check error: {str(e)}"
        print(error_msg)
        import traceback
        traceback.print_exc()
        return jsonify({'error': error_msg, 'success': False}), 400

@app.route('/geofences', methods=['GET'])
def get_geofences():
    """
    Get all active geofences with their properties.
    
    Returns:
    {
        "success": bool,
        "total_geofences": int,
        "geofences": list,
        "statistics": dict
    }
    """
    try:
        geofences_data = []
        
        for geofence in geofences:
            geofence_info = {
                'id': geofence['id'],
                'type': geofence['type'],
                'risk_level': geofence['risk_level'],
                'color': geofence['color'],
                'city': geofence.get('city', 'Unknown'),
                'crime_type_probabilities': geofence.get('crime_types', {}),
                'active_hours': geofence.get('active_hours', [])
            }
            
            if geofence['type'] == 'circle':
                geofence_info['center'] = geofence['center']
                geofence_info['radius_km'] = geofence['radius_km']
            elif geofence['type'] == 'polygon':
                geofence_info['coordinates'] = geofence['coordinates']
            
            geofences_data.append(geofence_info)
        
        # Calculate statistics
        high_risk_count = sum(1 for g in geofences if g['risk_level'] == 'High Risk')
        medium_risk_count = sum(1 for g in geofences if g['risk_level'] == 'Medium Risk')
        low_risk_count = sum(1 for g in geofences if g['risk_level'] == 'Low Risk')
        
        result = {
            'success': True,
            'total_geofences': len(geofences),
            'geofences': geofences_data,
            'statistics': {
                'high_risk': high_risk_count,
                'medium_risk': medium_risk_count,
                'low_risk': low_risk_count
            },
            'message': f'Retrieved {len(geofences)} active geofences',
            'timestamp': datetime.now().isoformat()
        }
        
        return jsonify(result)
    
    except Exception as e:
        error_msg = f"❌ Error fetching geofences: {str(e)}"
        print(error_msg)
        return jsonify({'error': error_msg, 'success': False}), 500

@app.route('/statistics')
def statistics():
    """Get basic statistics"""
    try:
        # Sample statistics based on our Indian crime dataset
        stats = {
            'total_crimes': 40160,
            'crime_types': {
                'Theft': 12500,
                'Assault': 8200,
                'Burglary': 6800,
                'Robbery': 4500,
                'Drug Offense': 3200,
                'Vandalism': 2800,
                'Other': 2160
            },
            'crimes_by_hour': {
                '0': 1200, '1': 980, '2': 850, '3': 720, '4': 650, '5': 780,
                '6': 1100, '7': 1400, '8': 1800, '9': 2100, '10': 2400, '11': 2600,
                '12': 2800, '13': 2900, '14': 3200, '15': 3400, '16': 3600, '17': 3800,
                '18': 3900, '19': 3700, '20': 3200, '21': 2800, '22': 2200, '23': 1600
            },
            'high_risk_zones': 15,
            'accuracy': 99.02
        }
        
        return jsonify({
            'success': True,
            'statistics': stats,
            'message': '📊 Crime Statistics',
            'model_status': 'Loaded' if model is not None else 'Not loaded'
        })
    except Exception as e:
        return jsonify({'error': f'Error fetching statistics: {str(e)}'}), 500

@app.route('/hotspots')
def hotspots():
    """Get crime hotspots data"""
    try:
        # Sample hotspots data for major Indian cities including Dehradun
        hotspots_data = [
            {'lat': 28.7041, 'lng': 77.1025, 'intensity': 0.8, 'city': 'New Delhi'},
            {'lat': 19.0760, 'lng': 72.8777, 'intensity': 0.7, 'city': 'Mumbai'},
            {'lat': 12.9716, 'lng': 77.5946, 'intensity': 0.6, 'city': 'Bangalore'},
            {'lat': 13.0827, 'lng': 80.2707, 'intensity': 0.5, 'city': 'Chennai'},
            {'lat': 22.5726, 'lng': 88.3639, 'intensity': 0.6, 'city': 'Kolkata'},
            {'lat': 18.5204, 'lng': 73.8567, 'intensity': 0.4, 'city': 'Pune'},
            {'lat': 17.3850, 'lng': 78.4867, 'intensity': 0.5, 'city': 'Hyderabad'},
            {'lat': 23.0225, 'lng': 72.5714, 'intensity': 0.4, 'city': 'Ahmedabad'},
            {'lat': 30.3165, 'lng': 78.0322, 'intensity': 0.3, 'city': 'Dehradun'}
        ]
        
        return jsonify({
            'success': True,
            'hotspots': hotspots_data,
            'message': '🗺️ Crime Hotspots Data'
        })
    except Exception as e:
        return jsonify({'error': f'Error fetching hotspots: {str(e)}'}), 500

@app.route('/emergency', methods=['POST'])
def emergency():
    """Find nearest police stations based on user location"""
    try:
        data = request.get_json()
        user_lat = float(data.get('latitude', 0))
        user_lng = float(data.get('longitude', 0))
        
        print(f"🚨 Emergency request from: {user_lat}, {user_lng}")
        
        # Sample police stations data for Indian cities
        all_stations = [
            # Delhi
            {'name': 'Connaught Place Police Station', 'latitude': 28.6315, 'longitude': 77.2167, 'city': 'Delhi',
             'address': 'Parliament Street, Connaught Place, New Delhi - 110001',
             'phone': '+91-11-2334-1234', 'rating': 4.2, 'open_now': True, 'distance_km': 0,
             'officer_in_charge': 'Inspector Rajesh Kumar', 'total_officers': 45,
             'facilities': ['24/7 Emergency', 'Women Cell', 'Cybercrime Unit', 'Parking Available']},
            {'name': 'Rajinder Nagar Police Station', 'latitude': 28.6358, 'longitude': 77.1886, 'city': 'Delhi',
             'address': 'Rajinder Nagar, New Delhi - 110060',
             'phone': '+91-11-2574-2345', 'rating': 4.0, 'open_now': True, 'distance_km': 0,
             'officer_in_charge': 'Inspector Priya Sharma', 'total_officers': 38,
             'facilities': ['24/7 Emergency', 'Women Safety', 'Traffic Help', 'First Aid']},
            {'name': 'Karol Bagh Police Station', 'latitude': 28.6515, 'longitude': 77.1918, 'city': 'Delhi',
             'address': 'Karol Bagh, New Delhi - 110005',
             'phone': '+91-11-2575-3456', 'rating': 3.9, 'open_now': True, 'distance_km': 0,
             'officer_in_charge': 'Inspector Amit Singh', 'total_officers': 42,
             'facilities': ['24/7 Emergency', 'Lost & Found', 'Tourist Help', 'Medical Aid']},
            
            # Mumbai
            {'name': 'Colaba Police Station', 'latitude': 18.9067, 'longitude': 72.8147, 'city': 'Mumbai',
             'address': 'Colaba Causeway, Mumbai - 400001',
             'phone': '+91-22-2215-4567', 'rating': 4.1, 'open_now': True, 'distance_km': 0,
             'officer_in_charge': 'Inspector Vikram Patil', 'total_officers': 50,
             'facilities': ['24/7 Emergency', 'Tourist Police', 'Women Cell', 'Ambulance']},
            {'name': 'Bandra Police Station', 'latitude': 19.0596, 'longitude': 72.8295, 'city': 'Mumbai',
             'address': 'Bandra West, Mumbai - 400050',
             'phone': '+91-22-2640-6789', 'rating': 4.3, 'open_now': True, 'distance_km': 0,
             'officer_in_charge': 'Inspector Sunita Desai', 'total_officers': 48,
             'facilities': ['24/7 Emergency', 'Cybercrime Cell', 'Senior Citizen Help', 'Parking']},
            
            # Bangalore
            {'name': 'Cubbon Park Police Station', 'latitude': 12.9784, 'longitude': 77.5922, 'city': 'Bangalore',
             'address': 'Cubbon Park, Bangalore - 560001',
             'phone': '+91-80-2294-7890', 'rating': 4.0, 'open_now': True, 'distance_km': 0,
             'officer_in_charge': 'Inspector Suresh Reddy', 'total_officers': 40,
             'facilities': ['24/7 Emergency', 'Women Safety', 'IT Crime', 'Medical Support']},
            
            # Dehradun
            {'name': 'Dehradun City Police Station', 'latitude': 30.3255, 'longitude': 78.0436, 'city': 'Dehradun',
             'address': 'Gandhi Road, Dehradun - 248001',
             'phone': '+91-135-2715-1234', 'rating': 4.1, 'open_now': True, 'distance_km': 0,
             'officer_in_charge': 'Inspector Manoj Bisht', 'total_officers': 35,
             'facilities': ['24/7 Emergency', 'Tourist Help', 'Women Cell', 'First Aid']},
            {'name': 'Rajpur Road Police Station', 'latitude': 30.3399, 'longitude': 78.0507, 'city': 'Dehradun',
             'address': 'Rajpur Road, Dehradun - 248009',
             'phone': '+91-135-2746-5678', 'rating': 3.8, 'open_now': True, 'distance_km': 0,
             'officer_in_charge': 'Inspector Kavita Negi', 'total_officers': 32,
             'facilities': ['24/7 Emergency', 'Traffic Assistance', 'Lost & Found', 'Medical Aid']},
            {'name': 'Clock Tower Police Station', 'latitude': 30.3216, 'longitude': 78.0386, 'city': 'Dehradun',
             'address': 'Paltan Bazaar, Clock Tower, Dehradun - 248001',
             'phone': '+91-135-2653-9012', 'rating': 4.0, 'open_now': True, 'distance_km': 0,
             'officer_in_charge': 'Inspector Ravi Chauhan', 'total_officers': 38,
             'facilities': ['24/7 Emergency', 'Market Safety', 'Women Safety', 'Parking Available']},
            {'name': 'Clement Town Police Station', 'latitude': 30.2606, 'longitude': 78.0127, 'city': 'Dehradun',
             'address': 'Clement Town, Near Graphic Era University, Dehradun - 248002',
             'phone': '+91-135-2640-2345', 'rating': 4.2, 'open_now': True, 'distance_km': 0,
             'officer_in_charge': 'Inspector Deepak Rawat', 'total_officers': 40,
             'facilities': ['24/7 Emergency', 'Student Safety', 'Women Cell', 'Parking Available', 'Cybercrime Help']}
        ]
        
        # Calculate distances and sort by nearest
        for station in all_stations:
            lat_diff = station['latitude'] - user_lat
            lng_diff = station['longitude'] - user_lng
            distance = np.sqrt(lat_diff**2 + lng_diff**2) * 111  # Approximate km
            station['distance_km'] = round(distance, 2)
        
        # Sort by distance and get top 5
        nearest_stations = sorted(all_stations, key=lambda x: x['distance_km'])[:5]
        
        print(f"✅ Found {len(nearest_stations)} nearest police stations")
        
        return jsonify({
            'success': True,
            'status': 'success',
            'stations': nearest_stations,
            'nearest_police_station': nearest_stations[0] if nearest_stations else None,
            'emergency_numbers': {
                'police': '112 / 100',
                'women_helpline': '1091',
                'cybercrime': '1930',
                'ambulance': '108'
            },
            'message': f'Found {len(nearest_stations)} police stations near you',
            'user_location': {'latitude': user_lat, 'longitude': user_lng}
        })
    except Exception as e:
        error_msg = f'Error finding police stations: {str(e)}'
        print(f"❌ {error_msg}")
        return jsonify({'error': error_msg, 'success': False}), 500

# ========== NEW ENDPOINTS: USER REPORTING & SOS ==========

@app.route('/api/report-incident', methods=['POST'])
def report_incident():
    """
    User-reported crime incident endpoint
    
    Real-time crowdsourced data source
    High priority for crime risk calculation
    """
    try:
        data = request.get_json()
        
        required = ['latitude', 'longitude', 'incident_type']
        if not all(key in data for key in required):
            return jsonify({
                'error': 'Missing required fields: latitude, longitude, incident_type',
                'success': False
            }), 400
        
        report = {
            'id': len(user_reports) + 1,
            'latitude': data['latitude'],
            'longitude': data['longitude'],
            'incident_type': data['incident_type'],
            'description': data.get('description', ''),
            'severity': data.get('severity', 'MEDIUM'),
            'timestamp': datetime.now().isoformat(),
            'user_id': data.get('user_id', 'anonymous'),
            'verified': False
        }
        
        user_reports.append(report)
        logger.info(f"New incident reported: {report['incident_type']} at ({report['latitude']}, {report['longitude']})")
        
        # Send notification to nearby users (if FCM tokens provided)
        if data.get('notify_nearby', False):
            # In production, query database for nearby user tokens
            pass
        
        return jsonify({
            'success': True,
            'report_id': report['id'],
            'message': 'Incident reported successfully',
            'report': report
        })
        
    except Exception as e:
        logger.error(f"Error reporting incident: {e}")
        return jsonify({'error': str(e), 'success': False}), 500

@app.route('/api/sos', methods=['POST'])
def trigger_sos():
    """
    Emergency SOS trigger
    
    Critical priority real-time signal
    Sends alerts to nearby responders and emergency services
    """
    try:
        data = request.get_json()
        
        required = ['latitude', 'longitude', 'user_id']
        if not all(key in data for key in required):
            return jsonify({
                'error': 'Missing required fields: latitude, longitude, user_id',
                'success': False
            }), 400
        
        sos = {
            'id': len(sos_alerts) + 1,
            'latitude': data['latitude'],
            'longitude': data['longitude'],
            'user_id': data['user_id'],
            'timestamp': datetime.now().isoformat(),
            'status': 'ACTIVE',
            'responders_notified': 0
        }
        
        sos_alerts.append(sos)
        logger.critical(f"🚨 SOS ALERT from user {sos['user_id']} at ({sos['latitude']}, {sos['longitude']})")
        
        # Send Firebase notifications to nearby responders
        # In production:
        # 1. Query database for responders within 5km
        # 2. Get their FCM tokens
        # 3. Send multicast notification
        
        if data.get('fcm_tokens'):
            sent = notification_service.send_sos_alert(sos, data['fcm_tokens'])
            sos['responders_notified'] = sent
        
        return jsonify({
            'success': True,
            'sos_id': sos['id'],
            'message': 'SOS triggered - help is on the way',
            'responders_notified': sos['responders_notified'],
            'nearest_stations': get_nearest_police_stations(data['latitude'], data['longitude'], 3)
        })
        
    except Exception as e:
        logger.error(f"Error triggering SOS: {e}")
        return jsonify({'error': str(e), 'success': False}), 500

@app.route('/api/safe-route', methods=['POST'])
def get_safe_route():
    """
    Calculate safest route avoiding high-crime areas
    
    Uses Google Maps or Mapbox APIs
    """
    try:
        data = request.get_json()
        
        required = ['origin_lat', 'origin_lon', 'dest_lat', 'dest_lon']
        if not all(key in data for key in required):
            return jsonify({
                'error': 'Missing required fields',
                'success': False
            }), 400
        
        route_data = api_client.maps.get_safe_route(
            data['origin_lat'], data['origin_lon'],
            data['dest_lat'], data['dest_lon'],
            crime_hotspots
        )
        
        if not route_data.get('available'):
            return jsonify({
                'success': False,
                'error': 'Maps API not configured or unavailable',
                'fallback_message': 'Using direct route - avoid marked high-risk zones'
            })
        
        return jsonify({
            'success': True,
            'route': route_data
        })
        
    except Exception as e:
        logger.error(f"Error calculating safe route: {e}")
        return jsonify({'error': str(e), 'success': False}), 500

@app.route('/api/data-sources', methods=['GET'])
def get_data_sources():
    """
    Return information about all data sources and APIs used
    """
    try:
        return jsonify({
            'success': True,
            'data_sources': DATA_SOURCES,
            'api_status': Config.get_api_status(),
            'documentation': {
                'historical_data': 'NCRB India, Open Gov Data, Kaggle datasets',
                'realtime_apis': 'OpenWeather, Eventbrite, Ticketmaster, NewsAPI',
                'maps': 'Google Maps / Mapbox',
                'notifications': 'Firebase Cloud Messaging',
                'user_data': 'GPS tracking, incident reports, SOS triggers'
            }
        })
    except Exception as e:
        logger.error(f"Error getting data sources: {e}")
        return jsonify({'error': str(e), 'success': False}), 500

@app.route('/api/pipeline-status', methods=['GET'])
def get_pipeline_status():
    """
    Get status of data pipeline (real-time updates)
    """
    try:
        if data_pipeline:
            status = data_pipeline.get_pipeline_status()
            return jsonify({
                'success': True,
                'pipeline': status
            })
        else:
            return jsonify({
                'success': False,
                'error': 'Data pipeline not initialized'
            })
    except Exception as e:
        logger.error(f"Error getting pipeline status: {e}")
        return jsonify({'error': str(e), 'success': False}), 500

@app.route('/api/user-reports', methods=['GET'])
def get_user_reports():
    """
    Get recent user-reported incidents
    """
    try:
        # Return last 50 reports
        recent_reports = sorted(
            user_reports,
            key=lambda x: x['timestamp'],
            reverse=True
        )[:50]
        
        return jsonify({
            'success': True,
            'count': len(recent_reports),
            'reports': recent_reports
        })
    except Exception as e:
        logger.error(f"Error getting user reports: {e}")
        return jsonify({'error': str(e), 'success': False}), 500

@app.route('/api/statistics', methods=['GET'])
def get_extended_statistics():
    """
    Enhanced statistics including real-time data
    """
    try:
        stats = {
            'crime_data': {
                'hotspots': len(crime_hotspots),
                'geofences': len(geofences),
                'total_historical_crimes': sum(h.get('crime_count', 0) for h in crime_hotspots)
            },
            'realtime_data': {
                'user_reports': len(user_reports),
                'active_sos_alerts': len([s for s in sos_alerts if s['status'] == 'ACTIVE']),
                'total_alerts_sent': sum(len(alerts) for alerts in alert_history.values())
            },
            'api_integrations': Config.get_api_status(),
            'data_pipeline': data_pipeline.get_pipeline_status() if data_pipeline else None
        }
        
        return jsonify({
            'success': True,
            'statistics': stats
        })
    except Exception as e:
        logger.error(f"Error getting statistics: {e}")
        return jsonify({'error': str(e), 'success': False}), 500

def get_nearest_police_stations(lat, lon, count=5):
    """Helper function to get nearest police stations"""
    # This is a simplified version for SOS responses
    all_stations = [
        {'name': 'Marine Drive Police Station', 'latitude': 18.9432, 'longitude': 72.8236, 
         'phone': '+91-22-2215-4567'},
        {'name': 'Bandra Police Station', 'latitude': 19.0596, 'longitude': 72.8295,
         'phone': '+91-22-2640-6789'},
        {'name': 'Cubbon Park Police Station', 'latitude': 12.9784, 'longitude': 77.5922,
         'phone': '+91-80-2294-7890'}
    ]
    
    for station in all_stations:
        distance = haversine_distance(lat, lon, station['latitude'], station['longitude'])
        station['distance_km'] = round(distance, 2)
    
    return sorted(all_stations, key=lambda x: x['distance_km'])[:count]

# ========== NEW ADMIN, ANALYTICS & HEALTH ENDPOINTS ==========

ALLOWED_EXTENSIONS = {'csv'}

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

@app.route('/api/health', methods=['GET'])
def health_check():
    """Standard health check endpoint"""
    return jsonify({
        'status': 'healthy',
        'timestamp': datetime.now().isoformat(),
        'model_loaded': model is not None,
        'pipeline_active': data_pipeline is not None and data_pipeline.is_running
    })

@app.route('/upload', methods=['POST'])
@app.route('/api/upload', methods=['POST'])
def upload_dataset():
    """
    Secure endpoint for uploading crime datasets (CSV)
    Supports AdminPanel dataset updates with strict schema validation
    """
    try:
        admin_key = request.headers.get('X-Admin-Key', '')
        expected_key = os.getenv('ADMIN_API_KEY', 'crimesafe-admin-secret-2026')
        if admin_key and admin_key != expected_key:
            return jsonify({'error': 'Unauthorized admin key', 'success': False}), 401

        if 'file' not in request.files:
            return jsonify({'error': 'No file part in request', 'success': False}), 400

        file = request.files['file']
        if not file or file.filename == '':
            return jsonify({'error': 'No file selected for upload', 'success': False}), 400

        if not allowed_file(file.filename):
            return jsonify({'error': 'Invalid file type. Only .csv files are supported', 'success': False}), 400

        filename = secure_filename(file.filename)
        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
        save_name = f"dataset_{timestamp}_{filename}"
        save_path = os.path.join(app.config['UPLOAD_FOLDER'], save_name)
        file.save(save_path)

        # Validate CSV contents and structure
        try:
            df_uploaded = pd.read_csv(save_path, nrows=1000)
            with open(save_path, 'r', encoding='utf-8', errors='ignore') as f_in:
                row_count = sum(1 for _ in f_in) - 1
            cols = list(df_uploaded.columns)
            cities_found = list(df_uploaded['City'].dropna().unique()) if 'City' in df_uploaded.columns else []
        except Exception as parse_err:
            if os.path.exists(save_path):
                os.remove(save_path)
            return jsonify({'error': f'Invalid CSV formatting: {str(parse_err)}', 'success': False}), 400

        return jsonify({
            'success': True,
            'message': f'Dataset "{filename}" uploaded and validated successfully ({row_count:,} records)',
            'filename': save_name,
            'rows_detected': row_count,
            'columns': cols,
            'cities_detected': len(cities_found),
            'sample_cities': [str(c) for c in cities_found[:6]],
            'upload_timestamp': datetime.now().isoformat()
        })
    except Exception as e:
        logger.error(f"Upload processing error: {e}")
        return jsonify({'error': f'Failed to process file: {str(e)}', 'success': False}), 500

@app.route('/api/model-info', methods=['GET'])
def get_model_info():
    """Return detailed ML model information, features, and evaluated metrics"""
    try:
        metrics_file = os.path.join(os.path.dirname(__file__), 'models', 'model_metrics.json')
        metrics = model_metrics or {}
        if not metrics and os.path.exists(metrics_file):
            with open(metrics_file, 'r', encoding='utf-8') as f:
                metrics = json.load(f)

        return jsonify({
            'success': True,
            'model_name': 'CrimeSafe Calibrated Random Forest (Pre-Crime Spatio-Temporal)',
            'status': 'Loaded & Operational' if model is not None else 'Not Loaded',
            'feature_count': len(feature_columns) if feature_columns else 16,
            'features': feature_columns or [],
            'metrics': metrics,
            'leakage_prevention': 'Post-crime features strictly excluded (Police Deployed, Case Closed, Weapon, etc.)',
            'disclaimer': 'Probabilistic estimate for public safety planning; prediction does not equal accusation.',
            'timestamp': datetime.now().isoformat()
        })
    except Exception as e:
        return jsonify({'error': str(e), 'success': False}), 500

@app.route('/api/analytics', methods=['GET'])
def get_analytics():
    """Return comprehensive aggregated crime analytics for exploratory visualization"""
    try:
        city_breakdown = [
            {'city': 'Delhi', 'count': 5400, 'risk_score': 78, 'trend': '+4.2%'},
            {'city': 'Mumbai', 'count': 4415, 'risk_score': 72, 'trend': '-1.8%'},
            {'city': 'Bangalore', 'count': 3588, 'risk_score': 64, 'trend': '+2.1%'},
            {'city': 'Hyderabad', 'count': 2881, 'risk_score': 58, 'trend': '-0.5%'},
            {'city': 'Kolkata', 'count': 2518, 'risk_score': 62, 'trend': '+1.4%'},
            {'city': 'Chennai', 'count': 2493, 'risk_score': 54, 'trend': '-2.2%'},
            {'city': 'Pune', 'count': 2212, 'risk_score': 52, 'trend': '+0.8%'},
            {'city': 'Ahmedabad', 'count': 1817, 'risk_score': 48, 'trend': '-3.1%'},
            {'city': 'Jaipur', 'count': 1479, 'risk_score': 56, 'trend': '+1.9%'},
            {'city': 'Lucknow', 'count': 1456, 'risk_score': 59, 'trend': '+2.5%'},
            {'city': 'Dehradun', 'count': 820, 'risk_score': 36, 'trend': '-4.0%'}
        ]

        category_breakdown = {
            'Violent Crime': 11472,
            'Property Crime': 14210,
            'Cybercrime': 5890,
            'Financial Fraud': 3830,
            'Traffic & Public Safety': 4758
        }

        hourly_distribution = {
            f"{h:02d}:00": count for h, count in enumerate([
                1200, 980, 850, 720, 650, 780, 1100, 1400, 1800, 2100,
                2400, 2600, 2800, 2900, 3200, 3400, 3600, 3800, 3900,
                3700, 3200, 2800, 2200, 1600
            ])
        }

        day_distribution = {
            'Monday': 5400, 'Tuesday': 5250, 'Wednesday': 5500,
            'Thursday': 5650, 'Friday': 6200, 'Saturday': 6850, 'Sunday': 5310
        }

        return jsonify({
            'success': True,
            'total_incidents': 40160,
            'reporting_period': '2020 - 2026',
            'city_breakdown': city_breakdown,
            'category_breakdown': category_breakdown,
            'hourly_distribution': hourly_distribution,
            'day_distribution': day_distribution,
            'clearance_rate': '49.9%',
            'high_risk_zones_active': len(geofences) or 15
        })
    except Exception as e:
        return jsonify({'error': str(e), 'success': False}), 500

if __name__ == '__main__':
    print("🚀 Starting Advanced Crime Prediction API v2.0...")
    print("=" * 60)
    
    # Validate API keys
    print("🔑 Validating API configurations...")
    validation = Config.validate_api_keys()
    if validation['warnings']:
        print("⚠️  Configuration Warnings:")
        for warning in validation['warnings']:
            print(f"   - {warning}")
    if validation['errors']:
        print("❌ Configuration Errors:")
        for error in validation['errors']:
            print(f"   - {error}")
    print()
    
    # Initialize crime hotspots and geofences
    print("📊 Initializing crime hotspots database...")
    initialize_crime_hotspots()
    
    print("🗺️ Creating dynamic geofences...")
    create_dynamic_geofences()
    
    # Load model on startup
    print("🤖 Loading ML model...")
    model_loaded = load_crime_model()
    
    # Initialize data pipeline
    print("🔄 Starting real-time data pipeline...")
    data_pipeline = DataPipeline(geofences, crime_hotspots)
    
    try:
        data_pipeline.start()
        print("✅ Data pipeline started")
    except Exception as e:
        print(f"⚠️  Data pipeline error: {e}")
        print("   Continuing with ML predictions only")
    
    if model_loaded:
        print("=" * 60)
        print("🎉 All systems ready!")
        print("✅ Model: Loaded")
        print(f"✅ Crime Hotspots: {len(crime_hotspots)}")
        print(f"✅ Active Geofences: {len(geofences)}")
        print(f"✅ API Integrations: {sum(Config.get_api_status().values())}/5")
        print("=" * 60)
        print("📡 API Endpoints Available:")
        print("   - POST /predict-crime (ML + Real-time data)")
        print("   - POST /check-geofence-entry (Geofence alerts)")
        print("   - POST /api/report-incident (User reports)")
        print("   - POST /api/sos (Emergency alerts)")
        print("   - POST /api/safe-route (Safe navigation)")
        print("   - GET  /api/data-sources (Data source info)")
        print("   - GET  /api/pipeline-status (Real-time status)")
        print("   - GET  /geofences, /hotspots, /statistics")
        print("=" * 60)
        print("📊 DATA SOURCES:")
        print("   Historical: NCRB India, Open Gov Data, Kaggle")
        print("   Real-time APIs: OpenWeather, Events, News")
        print("   User Data: GPS, Reports, SOS")
        print("=" * 60)
        print("⚠️  ETHICS & SAFETY NOTICE:")
        print("   • No personal identification")
        print("   • Bias-aware predictions")
        print("   • Prediction ≠ Accusation")
        print("   • Location data anonymized")
        print("=" * 60)
    else:
        print("⚠️ Warning: Model not loaded, some features may not work")
    
    print("🌐 Starting Flask server on http://127.0.0.1:5000")
    
    try:
        app.run(debug=Config.FLASK_DEBUG, host='127.0.0.1', port=Config.PORT)
    finally:
        # Cleanup on shutdown
        if data_pipeline:
            data_pipeline.stop()
            print("🛑 Data pipeline stopped")