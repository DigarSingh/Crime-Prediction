import requests
import json

# Test the Crime Prediction API
def test_api():
    base_url = "http://127.0.0.1:5000"
    
    print("🧪 Testing Crime Prediction API")
    print("=" * 50)
    
    # Test 1: Basic API status
    try:
        response = requests.get(f"{base_url}/")
        if response.status_code == 200:
            print("✅ API is running successfully")
            print(f"📋 Response: {response.json()['message']}")
        else:
            print(f"❌ API status check failed: {response.status_code}")
            return
    except Exception as e:
        print(f"❌ Cannot connect to API: {str(e)}")
        return
    
    # Test 2: Crime prediction for Delhi (High risk scenario)
    print("\n🔍 Test 1: High Risk Scenario (Delhi, Late Night, Weekend)")
    test_data_1 = {
        "latitude": 28.7041,   # Delhi
        "longitude": 77.1025,
        "hour": 23,            # 11 PM
        "day_of_week": 5,      # Saturday
        "month": 12            # December
    }
    
    try:
        response = requests.post(f"{base_url}/predict", json=test_data_1)
        if response.status_code == 200:
            result = response.json()
            print(f"✅ Prediction successful!")
            print(f"   📍 Location: ({test_data_1['latitude']}, {test_data_1['longitude']})")
            print(f"   🕐 Time: {test_data_1['hour']}:00, Day {test_data_1['day_of_week']}")
            print(f"   🎯 Risk Level: {result['prediction']['risk_level']}")
            print(f"   📊 Confidence: {result['prediction']['probability']:.3f}")
            print(f"   🎨 Color: {result['prediction']['color']}")
        else:
            print(f"❌ Prediction failed: {response.status_code}")
            print(f"   Error: {response.text}")
    except Exception as e:
        print(f"❌ Prediction error: {str(e)}")
    
    # Test 3: Crime prediction for Mumbai (Low risk scenario)  
    print("\n🔍 Test 2: Low Risk Scenario (Mumbai, Morning, Weekday)")
    test_data_2 = {
        "latitude": 19.0760,   # Mumbai
        "longitude": 72.8777,
        "hour": 9,             # 9 AM
        "day_of_week": 1,      # Tuesday  
        "month": 6             # June
    }
    
    try:
        response = requests.post(f"{base_url}/predict", json=test_data_2)
        if response.status_code == 200:
            result = response.json()
            print(f"✅ Prediction successful!")
            print(f"   📍 Location: ({test_data_2['latitude']}, {test_data_2['longitude']})")
            print(f"   🕐 Time: {test_data_2['hour']}:00, Day {test_data_2['day_of_week']}")
            print(f"   🎯 Risk Level: {result['prediction']['risk_level']}")
            print(f"   📊 Confidence: {result['prediction']['probability']:.3f}")
            print(f"   🎨 Color: {result['prediction']['color']}")
        else:
            print(f"❌ Prediction failed: {response.status_code}")
            print(f"   Error: {response.text}")
    except Exception as e:
        print(f"❌ Prediction error: {str(e)}")
    
    # Test 4: Statistics endpoint
    print("\n🔍 Test 3: Statistics Endpoint")
    try:
        response = requests.get(f"{base_url}/statistics")
        if response.status_code == 200:
            result = response.json()
            print(f"✅ Statistics retrieved successfully!")
            print(f"   📊 Total Records: {result.get('total_records', 'N/A')}")
        else:
            print(f"❌ Statistics failed: {response.status_code}")
    except Exception as e:
        print(f"❌ Statistics error: {str(e)}")
    
    print("\n" + "=" * 50)
    print("🎉 API Testing Completed!")
    print("=" * 50)

if __name__ == "__main__":
    test_api()