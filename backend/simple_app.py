from flask import Flask, request, jsonify
from flask_cors import CORS
import os
import joblib
import pandas as pd
import numpy as np
from datetime import datetime

app = Flask(__name__)
CORS(app)

# Global variables for model
model = None
feature_columns = None

def load_crime_model():
    """Load the trained crime prediction model"""
    global model, feature_columns
    try:
        model_path = os.path.join('models', 'crime_prediction_model_india.pkl')
        if os.path.exists(model_path):
            model_data = joblib.load(model_path)
            model = model_data['model']
            feature_columns = model_data['feature_columns']
            print("✅ Indian crime prediction model loaded successfully!")
            return True
        else:
            print(f"❌ Model file not found: {model_path}")
            return False
    except Exception as e:
        print(f"❌ Error loading model: {str(e)}")
        return False

@app.route('/')
def home():
    return jsonify({
        'message': '🚔 AI-Based Crime Prediction and Emergency Response System API',
        'version': '1.0',
        'status': 'Model loaded' if model is not None else 'Model not loaded',
        'endpoints': {
            '/predict': 'POST - Predict crime probability',
            '/test': 'GET - Test endpoint',
            '/statistics': 'GET - Get basic statistics'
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
    """Predict crime probability based on location and time"""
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
        
        print(f"📍 Prediction request: lat={latitude}, lon={longitude}, hour={hour}, dow={day_of_week}, month={month}")
        
        # Create feature vector (matching training data structure)
        features = pd.DataFrame({
            'Latitude': [latitude],
            'Longitude': [longitude], 
            'hour': [hour],
            'day_of_week': [day_of_week],
            'month': [month],
            'is_weekend': [1 if day_of_week in [5, 6] else 0],
            'is_high_risk': [1 if hour >= 22 or hour <= 6 else 0],
            'crime_priority': [0],  # Normalized default value
            'City_encoded': [0],  # Default values for categorical
            'Crime Description_encoded': [0],
            'Victim Gender_encoded': [0],
            'Weapon Used_encoded': [0],
            'Crime Domain_encoded': [0],
            'Police Deployed_encoded': [0],
            'Case Closed_encoded': [0]
        })
        
        # Ensure feature order matches training
        if feature_columns:
            features = features[feature_columns]
        
        # Make prediction
        prediction = model.predict(features)[0]
        probability = model.predict_proba(features)[0]
        
        # Determine risk level based on prediction
        risk_level = "High" if prediction == 1 else "Low"
        confidence = float(probability.max())
        
        # Assign color based on risk level
        color = 'red' if risk_level == 'High' else 'green'
        
        result = {
            'success': True,
            'prediction': {
                'probability': confidence,
                'risk_level': risk_level,
                'color': color,
                'location': {
                    'latitude': latitude,
                    'longitude': longitude
                },
                'time': {
                    'hour': hour,
                    'day_of_week': day_of_week,
                    'month': month,
                    'is_weekend': day_of_week in [5, 6],
                    'is_high_risk_time': hour >= 22 or hour <= 6
                }
            }
        }
        
        print(f"✅ Prediction result: {risk_level} risk ({confidence:.3f} confidence)")
        return jsonify(result)
    
    except Exception as e:
        error_msg = f"❌ Prediction error: {str(e)}"
        print(error_msg)
        return jsonify({'error': error_msg}), 400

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
            'stations': nearest_stations,
            'message': f'Found {len(nearest_stations)} police stations near you',
            'user_location': {'latitude': user_lat, 'longitude': user_lng}
        })
    except Exception as e:
        error_msg = f'Error finding police stations: {str(e)}'
        print(f"❌ {error_msg}")
        return jsonify({'error': error_msg, 'success': False}), 500

if __name__ == '__main__':
    print("🚀 Starting Crime Prediction API...")
    
    # Load model on startup
    model_loaded = load_crime_model()
    
    if model_loaded:
        print("🎉 All systems ready!")
    else:
        print("⚠️ Warning: Model not loaded, some features may not work")
    
    print("🌐 Starting Flask server on http://127.0.0.1:5000")
    app.run(debug=True, host='127.0.0.1', port=5000)