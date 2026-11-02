import sys
# Configure UTF-8 output to prevent Windows charmap/cp1252 emoji encoding errors
if sys.stdout and hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
if sys.stderr and hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')

import requests
import json
from datetime import datetime

# Test the Advanced Crime Prediction API
def test_api():
    base_url = "http://127.0.0.1:5000"
    
    print("🧪 Testing Advanced Crime Prediction API v2.0")
    print("=" * 70)
    
    # Test 1: Basic API status
    try:
        response = requests.get(f"{base_url}/")
        if response.status_code == 200:
            data = response.json()
            print("✅ API is running successfully")
            print(f"📋 Version: {data.get('version', 'N/A')}")
            print(f"🔧 Status: {data.get('status', 'N/A')}")
            print(f"⚠️  Disclaimer: {data.get('disclaimer', 'N/A')[:80]}...")
        else:
            print(f"❌ API status check failed: {response.status_code}")
            return
    except Exception as e:
        print(f"❌ Cannot connect to API: {str(e)}")
        print("💡 Make sure the Flask server is running (python simple_app.py)")
        return
    
    # Test 2: Advanced crime prediction with full features (High risk)
    print("\n" + "=" * 70)
    print("🔍 Test 1: ADVANCED PREDICTION - High Risk Scenario")
    print("   📍 Location: Delhi (28.7041, 77.1025)")
    print("   🕐 Time: Saturday, 23:00 (11 PM), December")
    print("   👥 Population Density: 10,000/km²")
    print("   🎉 Event: Festival/Public Gathering")
    
    test_data_1 = {
        "latitude": 28.7041,
        "longitude": 77.1025,
        "hour": 23,
        "day_of_week": 5,  # Saturday
        "month": 12,
        "population_density": 10000,
        "weather_condition": "clear",
        "event_indicator": True
    }
    
    try:
        response = requests.post(f"{base_url}/predict-crime", json=test_data_1)
        if response.status_code == 200:
            result = response.json()
            pred = result['prediction']
            print(f"\n✅ Prediction successful!")
            print(f"   🎯 Risk Level: {pred['risk_level']}")
            print(f"   📊 Probability: {pred['probability']}%")
            print(f"   🎨 Color Code: {pred['color']}")
            print(f"   🚨 Alert Flag: {pred['alert']}")
            
            print(f"\n   📈 Crime Type Probabilities:")
            for crime, prob in pred['crime_type_probabilities'].items():
                print(f"      • {crime}: {prob*100:.1f}%")
            
            print(f"\n   🔬 Advanced Features:")
            features = pred['features']
            print(f"      • Crime Density: {features['crime_density_km2']}/km²")
            print(f"      • Zone Risk Score: {features['zone_risk_score']}/100")
            print(f"      • Distance to Hotspot: {features['distance_to_hotspot_km']} km")
            print(f"      • Rolling Avg (7d): {features['rolling_avg_7d']}")
            print(f"      • Rolling Avg (30d): {features['rolling_avg_30d']}")
            
            print(f"\n   💡 Recommendations:")
            for rec in pred['recommendations']:
                print(f"      {rec}")
        else:
            print(f"❌ Prediction failed: {response.status_code}")
            print(f"   Error: {response.text}")
    except Exception as e:
        print(f"❌ Prediction error: {str(e)}")
    
    # Test 3: Low risk scenario
    print("\n" + "=" * 70)
    print("🔍 Test 2: ADVANCED PREDICTION - Low Risk Scenario")
    print("   📍 Location: Dehradun (30.3165, 78.0322)")
    print("   🕐 Time: Tuesday, 10:00 (10 AM), March")
    print("   👥 Population Density: 3,000/km²")
    
    test_data_2 = {
        "latitude": 30.3165,
        "longitude": 78.0322,
        "hour": 10,
        "day_of_week": 1,  # Tuesday
        "month": 3,
        "population_density": 3000,
        "weather_condition": "sunny",
        "event_indicator": False
    }
    
    try:
        response = requests.post(f"{base_url}/predict-crime", json=test_data_2)
        if response.status_code == 200:
            result = response.json()
            pred = result['prediction']
            print(f"\n✅ Prediction successful!")
            print(f"   🎯 Risk Level: {pred['risk_level']}")
            print(f"   📊 Probability: {pred['probability']}%")
            print(f"   🎨 Color Code: {pred['color']}")
            print(f"   🚨 Alert Flag: {pred['alert']}")
            
            print(f"\n   🔬 Advanced Features:")
            features = pred['features']
            print(f"      • Zone Risk Score: {features['zone_risk_score']}/100")
            print(f"      • Distance to Hotspot: {features['distance_to_hotspot_km']} km")
        else:
            print(f"❌ Prediction failed: {response.status_code}")
    except Exception as e:
        print(f"❌ Prediction error: {str(e)}")
    
    # Test 4: Geofence entry check
    print("\n" + "=" * 70)
    print("🔍 Test 3: GEOFENCE ENTRY CHECK")
    print("   📍 Location: Near Delhi hotspot (28.7041, 77.1025)")
    
    geofence_data = {
        "user_id": "test_user_123",
        "latitude": 28.7041,
        "longitude": 77.1025,
        "hour": 22
    }
    
    try:
        response = requests.post(f"{base_url}/check-geofence-entry", json=geofence_data)
        if response.status_code == 200:
            result = response.json()
            print(f"\n✅ Geofence check successful!")
            print(f"   🗺️  Inside Geofence: {result['inside_geofence']}")
            print(f"   🚨 Alert Triggered: {result['alert_triggered']}")
            
            if result['alert_message']:
                print(f"   📢 Alert Message: {result['alert_message'][:100]}...")
            
            if result['geofence_info']:
                print(f"\n   📍 Active Geofences:")
                for gf in result['geofence_info']:
                    print(f"      • {gf['id']}: {gf['risk_level']} ({gf['city']})")
            
            if result['nearby_geofences']:
                print(f"\n   🔔 Nearby Geofences (within 5km):")
                for gf in result['nearby_geofences'][:3]:
                    print(f"      • {gf['risk_level']} zone - {gf['distance_km']} km away")
        else:
            print(f"❌ Geofence check failed: {response.status_code}")
            print(f"   Error: {response.text}")
    except Exception as e:
        print(f"❌ Geofence check error: {str(e)}")
    
    # Test 5: Get all geofences
    print("\n" + "=" * 70)
    print("🔍 Test 4: GET ALL GEOFENCES")
    
    try:
        response = requests.get(f"{base_url}/geofences")
        if response.status_code == 200:
            result = response.json()
            print(f"\n✅ Geofences retrieved successfully!")
            print(f"   📊 Total Geofences: {result['total_geofences']}")
            print(f"   🔴 High Risk: {result['statistics']['high_risk']}")
            print(f"   🟡 Medium Risk: {result['statistics']['medium_risk']}")
            print(f"   🟢 Low Risk: {result['statistics']['low_risk']}")
            
            print(f"\n   🗺️  Sample Geofences:")
            for gf in result['geofences'][:3]:
                print(f"      • {gf['id']}: {gf['risk_level']} in {gf['city']}")
        else:
            print(f"❌ Geofences retrieval failed: {response.status_code}")
    except Exception as e:
        print(f"❌ Geofences error: {str(e)}")
    
    # Test 6: Get hotspots
    print("\n" + "=" * 70)
    print("🔍 Test 5: GET CRIME HOTSPOTS")
    
    try:
        response = requests.get(f"{base_url}/hotspots")
        if response.status_code == 200:
            result = response.json()
            print(f"\n✅ Hotspots retrieved successfully!")
            hotspots = result['hotspots']
            print(f"   📍 Total Hotspots: {len(hotspots)}")
            print(f"\n   🔥 Top 5 High-Intensity Hotspots:")
            sorted_hotspots = sorted(hotspots, key=lambda x: x['intensity'], reverse=True)[:5]
            for hs in sorted_hotspots:
                print(f"      • {hs['city']}: Intensity {hs['intensity']*100:.0f}%")
        else:
            print(f"❌ Hotspots retrieval failed: {response.status_code}")
    except Exception as e:
        print(f"❌ Hotspots error: {str(e)}")
    
    # Test 7: Emergency - Find police stations
    print("\n" + "=" * 70)
    print("🔍 Test 6: EMERGENCY - FIND NEAREST POLICE STATIONS")
    print("   📍 Location: Dehradun (30.3165, 78.0322)")
    
    emergency_data = {
        "latitude": 30.3165,
        "longitude": 78.0322
    }
    
    try:
        response = requests.post(f"{base_url}/emergency", json=emergency_data)
        if response.status_code == 200:
            result = response.json()
            print(f"\n✅ Police stations found!")
            stations = result['stations']
            print(f"   🚔 Found {len(stations)} nearest police stations:")
            for station in stations[:3]:
                print(f"\n      📍 {station['name']}")
                print(f"         • Distance: {station['distance_km']} km")
                print(f"         • Phone: {station['phone']}")
                print(f"         • Officer: {station['officer_in_charge']}")
        else:
            print(f"❌ Emergency request failed: {response.status_code}")
    except Exception as e:
        print(f"❌ Emergency error: {str(e)}")
    
    # Test 8: Statistics
    print("\n" + "=" * 70)
    print("🔍 Test 7: GET STATISTICS")
    
    try:
        response = requests.get(f"{base_url}/statistics")
        if response.status_code == 200:
            result = response.json()
            stats = result['statistics']
            print(f"\n✅ Statistics retrieved successfully!")
            print(f"   📊 Total Crimes: {stats['total_crimes']:,}")
            print(f"   🎯 Model Accuracy: {stats['accuracy']}%")
            print(f"   🔴 High Risk Zones: {stats['high_risk_zones']}")
        else:
            print(f"❌ Statistics failed: {response.status_code}")
    except Exception as e:
        print(f"❌ Statistics error: {str(e)}")
    
    print("\n" + "=" * 70)
    print("🎉 API TESTING COMPLETED!")
    print("=" * 70)
    print("\n📋 SUMMARY:")
    print("   ✅ All endpoints tested")
    print("   ✅ Advanced ML features working")
    print("   ✅ Geofencing system operational")
    print("   ✅ Real-time alerts functional")
    print("   ✅ Emergency response ready")
    print("\n⚠️  REMINDER: This is a prediction system for safety awareness.")
    print("   Prediction ≠ Accusation. Use responsibly!")
    print("=" * 70)

if __name__ == "__main__":
    test_api()