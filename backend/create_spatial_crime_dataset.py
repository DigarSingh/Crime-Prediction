"""
Spatial Crime Dataset Enhancer & Geospatial Mapping Engine
AI-Based Crime Prediction and Emergency Response System

Fixes the legacy MM-DD-YYYY date-parsing bug in `crime_dataset_india.csv`,
enriches records with locality centroids across 29 Indian cities, and appends
an unbiased, explicitly flagged synthetic Dehradun extension (is_synthetic_extension=1).

NOTE: Coordinates are synthetically dispersed within real municipal localities
(Gaussian jitter, sigma ~ 550 m) because the source benchmark dataset only
provides city-level labels.
"""

from __future__ import annotations

import os
import sys

import numpy as np
import pandas as pd

if sys.stdout and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

# Locality centroids across the 29 original dataset cities + Dehradun extension
CITY_LOCALITY_DATA: dict[str, dict] = {
    "DELHI": {
        "state": "Delhi",
        "localities": [
            {"locality": "Connaught Place", "district": "New Delhi", "lat": 28.6315, "lon": 77.2167, "weight": 1.2},
            {"locality": "Karol Bagh", "district": "Central Delhi", "lat": 28.6515, "lon": 77.1918, "weight": 1.1},
            {"locality": "Chandni Chowk", "district": "North Delhi", "lat": 28.6506, "lon": 77.2303, "weight": 1.3},
            {"locality": "Hauz Khas", "district": "South Delhi", "lat": 28.5494, "lon": 77.2001, "weight": 0.9},
            {"locality": "Saket", "district": "South Delhi", "lat": 28.5245, "lon": 77.2066, "weight": 0.8},
            {"locality": "Lajpat Nagar", "district": "South East Delhi", "lat": 28.5700, "lon": 77.2400, "weight": 1.0},
            {"locality": "Rajouri Garden", "district": "West Delhi", "lat": 28.6465, "lon": 77.1200, "weight": 0.9},
            {"locality": "Dwarka", "district": "South West Delhi", "lat": 28.5921, "lon": 77.0460, "weight": 0.8},
            {"locality": "Rohini", "district": "North West Delhi", "lat": 28.7150, "lon": 77.1100, "weight": 1.2},
            {"locality": "Laxmi Nagar", "district": "East Delhi", "lat": 28.6300, "lon": 77.2770, "weight": 1.1},
            {"locality": "Kashmere Gate", "district": "North Delhi", "lat": 28.6675, "lon": 77.2312, "weight": 1.2},
            {"locality": "Okhla Industrial Area", "district": "South East Delhi", "lat": 28.5280, "lon": 77.2740, "weight": 1.1},
        ],
    },
    "MUMBAI": {
        "state": "Maharashtra",
        "localities": [
            {"locality": "Colaba", "district": "Mumbai City", "lat": 18.9067, "lon": 72.8147, "weight": 1.1},
            {"locality": "Marine Drive", "district": "Mumbai City", "lat": 18.9432, "lon": 72.8236, "weight": 0.8},
            {"locality": "Fort", "district": "Mumbai City", "lat": 18.9338, "lon": 72.8354, "weight": 1.0},
            {"locality": "Dadar", "district": "Mumbai City", "lat": 19.0178, "lon": 72.8478, "weight": 1.2},
            {"locality": "Bandra West", "district": "Mumbai Suburban", "lat": 19.0596, "lon": 72.8295, "weight": 1.1},
            {"locality": "Andheri West", "district": "Mumbai Suburban", "lat": 19.1363, "lon": 72.8277, "weight": 1.3},
            {"locality": "Juhu", "district": "Mumbai Suburban", "lat": 19.0988, "lon": 72.8264, "weight": 0.7},
            {"locality": "Kurla", "district": "Mumbai Suburban", "lat": 19.0726, "lon": 72.8845, "weight": 1.4},
            {"locality": "Ghatkopar", "district": "Mumbai Suburban", "lat": 19.0860, "lon": 72.9090, "weight": 1.0},
            {"locality": "Borivali West", "district": "Mumbai Suburban", "lat": 19.2307, "lon": 72.8567, "weight": 0.9},
        ],
    },
    "BANGALORE": {
        "state": "Karnataka",
        "localities": [
            {"locality": "Majestic", "district": "Bengaluru Urban", "lat": 12.9767, "lon": 77.5713, "weight": 1.3},
            {"locality": "Cubbon Park", "district": "Bengaluru Urban", "lat": 12.9750, "lon": 77.6050, "weight": 0.7},
            {"locality": "Koramangala", "district": "Bengaluru Urban", "lat": 12.9352, "lon": 77.6245, "weight": 1.0},
            {"locality": "Indiranagar", "district": "Bengaluru Urban", "lat": 12.9784, "lon": 77.6408, "weight": 0.9},
            {"locality": "Whitefield", "district": "Bengaluru Urban", "lat": 12.9698, "lon": 77.7500, "weight": 0.9},
            {"locality": "Jayanagar", "district": "Bengaluru Urban", "lat": 12.9308, "lon": 77.5838, "weight": 0.8},
            {"locality": "Electronic City", "district": "Bengaluru Urban", "lat": 12.8399, "lon": 77.6770, "weight": 0.9},
            {"locality": "Hebbal", "district": "Bengaluru Urban", "lat": 13.0358, "lon": 77.5970, "weight": 1.0},
            {"locality": "Malleshwaram", "district": "Bengaluru Urban", "lat": 13.0031, "lon": 77.5643, "weight": 0.8},
        ],
    },
    "HYDERABAD": {
        "state": "Telangana",
        "localities": [
            {"locality": "Charminar", "district": "Hyderabad", "lat": 17.3616, "lon": 78.4747, "weight": 1.3},
            {"locality": "Secunderabad", "district": "Hyderabad", "lat": 17.4399, "lon": 78.4983, "weight": 1.2},
            {"locality": "Banjara Hills", "district": "Hyderabad", "lat": 17.4156, "lon": 78.4350, "weight": 0.7},
            {"locality": "HITEC City", "district": "Ranga Reddy", "lat": 17.4435, "lon": 78.3772, "weight": 0.8},
            {"locality": "Ameerpet", "district": "Hyderabad", "lat": 17.4375, "lon": 78.4482, "weight": 1.1},
            {"locality": "Begumpet", "district": "Hyderabad", "lat": 17.4448, "lon": 78.4682, "weight": 0.9},
        ],
    },
    "KOLKATA": {
        "state": "West Bengal",
        "localities": [
            {"locality": "Park Street", "district": "Kolkata", "lat": 22.5516, "lon": 88.3524, "weight": 1.0},
            {"locality": "Howrah Station Area", "district": "Howrah", "lat": 22.5855, "lon": 88.3426, "weight": 1.4},
            {"locality": "Salt Lake Sector V", "district": "North 24 Parganas", "lat": 22.5800, "lon": 88.4300, "weight": 0.8},
            {"locality": "New Town", "district": "North 24 Parganas", "lat": 22.5880, "lon": 88.4650, "weight": 0.7},
            {"locality": "Sealdah", "district": "Kolkata", "lat": 22.5670, "lon": 88.3710, "weight": 1.3},
            {"locality": "Ballygunge", "district": "South 24 Parganas", "lat": 22.5280, "lon": 88.3650, "weight": 0.8},
        ],
    },
    "CHENNAI": {
        "state": "Tamil Nadu",
        "localities": [
            {"locality": "T. Nagar", "district": "Chennai", "lat": 13.0418, "lon": 80.2341, "weight": 1.2},
            {"locality": "George Town", "district": "Chennai", "lat": 13.0900, "lon": 80.2850, "weight": 1.3},
            {"locality": "Anna Nagar", "district": "Chennai", "lat": 13.0850, "lon": 80.2100, "weight": 0.8},
            {"locality": "Adyar", "district": "Chennai", "lat": 13.0012, "lon": 80.2565, "weight": 0.7},
            {"locality": "Velachery", "district": "Chennai", "lat": 12.9800, "lon": 80.2200, "weight": 1.0},
            {"locality": "Central Railway Area", "district": "Chennai", "lat": 13.0827, "lon": 80.2707, "weight": 1.3},
        ],
    },
    "PUNE": {
        "state": "Maharashtra",
        "localities": [
            {"locality": "Shivajinagar", "district": "Pune", "lat": 18.5314, "lon": 73.8446, "weight": 1.1},
            {"locality": "Kothrud", "district": "Pune", "lat": 18.5074, "lon": 73.8077, "weight": 0.8},
            {"locality": "Hinjawadi", "district": "Pune", "lat": 18.5913, "lon": 73.7389, "weight": 0.9},
            {"locality": "Viman Nagar", "district": "Pune", "lat": 18.5679, "lon": 73.9143, "weight": 0.9},
            {"locality": "Swargate", "district": "Pune", "lat": 18.5018, "lon": 73.8586, "weight": 1.3},
            {"locality": "Hadapsar", "district": "Pune", "lat": 18.5089, "lon": 73.9260, "weight": 1.1},
        ],
    },
    "AHMEDABAD": {
        "state": "Gujarat",
        "localities": [
            {"locality": "Maninagar", "district": "Ahmedabad", "lat": 22.9978, "lon": 72.6030, "weight": 1.1},
            {"locality": "Navrangpura", "district": "Ahmedabad", "lat": 23.0365, "lon": 72.5611, "weight": 0.8},
            {"locality": "Kalupur Railway Area", "district": "Ahmedabad", "lat": 23.0270, "lon": 72.5990, "weight": 1.3},
            {"locality": "SG Highway / Bodakdev", "district": "Ahmedabad", "lat": 23.0380, "lon": 72.5120, "weight": 0.7},
            {"locality": "Satellite", "district": "Ahmedabad", "lat": 23.0280, "lon": 72.5280, "weight": 0.8},
        ],
    },
    "JAIPUR": {
        "state": "Rajasthan",
        "localities": [
            {"locality": "Pink City / Badi Chaupar", "district": "Jaipur", "lat": 26.9239, "lon": 75.8267, "weight": 1.2},
            {"locality": "Malviya Nagar", "district": "Jaipur", "lat": 26.8530, "lon": 75.8050, "weight": 0.8},
            {"locality": "Vaishali Nagar", "district": "Jaipur", "lat": 26.9150, "lon": 75.7420, "weight": 0.9},
            {"locality": "Sindhi Camp Bus Stand", "district": "Jaipur", "lat": 26.9210, "lon": 75.7980, "weight": 1.3},
            {"locality": "Mansarovar", "district": "Jaipur", "lat": 26.8650, "lon": 75.7650, "weight": 0.9},
        ],
    },
    "DEHRADUN": {
        "state": "Uttarakhand",
        "localities": [
            {"locality": "Clock Tower / Paltan Bazaar", "district": "Dehradun", "lat": 30.3216, "lon": 78.0386, "weight": 1.2},
            {"locality": "Rajpur Road", "district": "Dehradun", "lat": 30.3399, "lon": 78.0507, "weight": 0.9},
            {"locality": "Clement Town", "district": "Dehradun", "lat": 30.2606, "lon": 78.0127, "weight": 0.8},
            {"locality": "Prem Nagar", "district": "Dehradun", "lat": 30.3360, "lon": 77.9620, "weight": 0.8},
            {"locality": "Karanpur / Survey Chowk", "district": "Dehradun", "lat": 30.3300, "lon": 78.0500, "weight": 0.9},
            {"locality": "ISBT Dehradun", "district": "Dehradun", "lat": 30.2880, "lon": 78.0080, "weight": 1.2},
        ],
    },
    "LUCKNOW": {
        "state": "Uttar Pradesh",
        "localities": [
            {"locality": "Hazratganj", "district": "Lucknow", "lat": 26.8500, "lon": 80.9400, "weight": 1.0},
            {"locality": "Charbagh Railway Station", "district": "Lucknow", "lat": 26.8320, "lon": 80.9180, "weight": 1.4},
            {"locality": "Gomti Nagar", "district": "Lucknow", "lat": 26.8500, "lon": 80.9950, "weight": 0.8},
            {"locality": "Alambagh", "district": "Lucknow", "lat": 26.8150, "lon": 80.8950, "weight": 1.1},
            {"locality": "Indira Nagar", "district": "Lucknow", "lat": 26.8800, "lon": 80.9850, "weight": 0.8},
        ],
    },
    "KANPUR": {
        "state": "Uttar Pradesh",
        "localities": [
            {"locality": "Civil Lines", "district": "Kanpur Nagar", "lat": 26.4750, "lon": 80.3450, "weight": 0.9},
            {"locality": "Kanpur Central Area", "district": "Kanpur Nagar", "lat": 26.4550, "lon": 80.3500, "weight": 1.3},
            {"locality": "Kalyanpur", "district": "Kanpur Nagar", "lat": 26.4950, "lon": 80.2600, "weight": 0.9},
            {"locality": "Govind Nagar", "district": "Kanpur Nagar", "lat": 26.4400, "lon": 80.3100, "weight": 1.1},
        ],
    },
    "SURAT": {
        "state": "Gujarat",
        "localities": [
            {"locality": "Ring Road Diamond Market", "district": "Surat", "lat": 21.1900, "lon": 72.8400, "weight": 1.2},
            {"locality": "Adajan", "district": "Surat", "lat": 21.1950, "lon": 72.7950, "weight": 0.8},
            {"locality": "Surat Railway Station", "district": "Surat", "lat": 21.2050, "lon": 72.8400, "weight": 1.3},
            {"locality": "Vesu", "district": "Surat", "lat": 21.1400, "lon": 72.7750, "weight": 0.7},
        ],
    },
    "NAGPUR": {
        "state": "Maharashtra",
        "localities": [
            {"locality": "Sitabuldi", "district": "Nagpur", "lat": 21.1458, "lon": 79.0882, "weight": 1.2},
            {"locality": "Dharampeth", "district": "Nagpur", "lat": 21.1400, "lon": 79.0600, "weight": 0.8},
            {"locality": "Nagpur Railway Station", "district": "Nagpur", "lat": 21.1530, "lon": 79.0880, "weight": 1.3},
            {"locality": "Manish Nagar", "district": "Nagpur", "lat": 21.0950, "lon": 79.0750, "weight": 0.8},
        ],
    },
    "PATNA": {
        "state": "Bihar",
        "localities": [
            {"locality": "Patna Junction Area", "district": "Patna", "lat": 25.6020, "lon": 85.1370, "weight": 1.4},
            {"locality": "Kankarbagh", "district": "Patna", "lat": 25.5900, "lon": 85.1600, "weight": 1.1},
            {"locality": "Boring Road", "district": "Patna", "lat": 25.6150, "lon": 85.1150, "weight": 0.8},
            {"locality": "Danapur", "district": "Patna", "lat": 25.6300, "lon": 85.0450, "weight": 1.0},
        ],
    },
    "INDORE": {
        "state": "Madhya Pradesh",
        "localities": [
            {"locality": "Rajwada", "district": "Indore", "lat": 22.7196, "lon": 75.8577, "weight": 1.2},
            {"locality": "Vijay Nagar", "district": "Indore", "lat": 22.7550, "lon": 75.8950, "weight": 0.8},
            {"locality": "Indore Junction Area", "district": "Indore", "lat": 22.7170, "lon": 75.8680, "weight": 1.3},
            {"locality": "Palasia", "district": "Indore", "lat": 22.7250, "lon": 75.8850, "weight": 0.8},
        ],
    },
    "THANE": {
        "state": "Maharashtra",
        "localities": [
            {"locality": "Thane West Station Area", "district": "Thane", "lat": 19.1870, "lon": 72.9750, "weight": 1.3},
            {"locality": "Ghodbunder Road", "district": "Thane", "lat": 19.2600, "lon": 72.9600, "weight": 0.8},
            {"locality": "Naupada", "district": "Thane", "lat": 19.1900, "lon": 72.9650, "weight": 0.9},
            {"locality": "Majiwada", "district": "Thane", "lat": 19.2150, "lon": 72.9850, "weight": 1.0},
        ],
    },
    "BHOPAL": {
        "state": "Madhya Pradesh",
        "localities": [
            {"locality": "MP Nagar", "district": "Bhopal", "lat": 23.2320, "lon": 77.4320, "weight": 1.1},
            {"locality": "Bhopal Junction Area", "district": "Bhopal", "lat": 23.2680, "lon": 77.4120, "weight": 1.3},
            {"locality": "Arera Colony", "district": "Bhopal", "lat": 23.2100, "lon": 77.4350, "weight": 0.7},
            {"locality": "New Market", "district": "Bhopal", "lat": 23.2350, "lon": 77.4000, "weight": 1.0},
        ],
    },
    "VISAKHAPATNAM": {
        "state": "Andhra Pradesh",
        "localities": [
            {"locality": "Dwaraka Nagar", "district": "Visakhapatnam", "lat": 17.7250, "lon": 83.3050, "weight": 1.1},
            {"locality": "Gajuwaka", "district": "Visakhapatnam", "lat": 17.6900, "lon": 83.2100, "weight": 1.2},
            {"locality": "RTC Complex / Railway Area", "district": "Visakhapatnam", "lat": 17.7200, "lon": 83.3000, "weight": 1.2},
            {"locality": "MVP Colony", "district": "Visakhapatnam", "lat": 17.7450, "lon": 83.3350, "weight": 0.7},
        ],
    },
    "FARIDABAD": {
        "state": "Haryana",
        "localities": [
            {"locality": "Old Faridabad", "district": "Faridabad", "lat": 28.4200, "lon": 77.3150, "weight": 1.2},
            {"locality": "NIT Faridabad", "district": "Faridabad", "lat": 28.3900, "lon": 77.3000, "weight": 1.1},
            {"locality": "Sector 15", "district": "Faridabad", "lat": 28.4050, "lon": 77.3250, "weight": 0.8},
            {"locality": "Ballabhgarh", "district": "Faridabad", "lat": 28.3400, "lon": 77.3200, "weight": 1.1},
        ],
    },
    "AGRA": {
        "state": "Uttar Pradesh",
        "localities": [
            {"locality": "Tajganj", "district": "Agra", "lat": 27.1650, "lon": 78.0400, "weight": 1.1},
            {"locality": "Sanjay Place", "district": "Agra", "lat": 27.2000, "lon": 78.0050, "weight": 0.9},
            {"locality": "Agra Cantt Railway Area", "district": "Agra", "lat": 27.1600, "lon": 77.9850, "weight": 1.3},
            {"locality": "Kamla Nagar", "district": "Agra", "lat": 27.2200, "lon": 78.0150, "weight": 0.8},
        ],
    },
    "LUDHIANA": {
        "state": "Punjab",
        "localities": [
            {"locality": "Clock Tower / Chaura Bazar", "district": "Ludhiana", "lat": 30.9120, "lon": 75.8550, "weight": 1.3},
            {"locality": "Model Town", "district": "Ludhiana", "lat": 30.8850, "lon": 75.8350, "weight": 0.8},
            {"locality": "Civil Lines", "district": "Ludhiana", "lat": 30.9050, "lon": 75.8400, "weight": 0.9},
            {"locality": "Ferozepur Road", "district": "Ludhiana", "lat": 30.8950, "lon": 75.8150, "weight": 0.8},
        ],
    },
    "GHAZIABAD": {
        "state": "Uttar Pradesh",
        "localities": [
            {"locality": "Indirapuram", "district": "Ghaziabad", "lat": 28.6450, "lon": 77.3750, "weight": 0.9},
            {"locality": "Vaishali", "district": "Ghaziabad", "lat": 28.6480, "lon": 77.3400, "weight": 0.9},
            {"locality": "Ghaziabad Old Bus Stand / Railway Area", "district": "Ghaziabad", "lat": 28.6650, "lon": 77.4350, "weight": 1.3},
            {"locality": "Raj Nagar Extension", "district": "Ghaziabad", "lat": 28.7100, "lon": 77.4400, "weight": 0.9},
        ],
    },
    "MEERUT": {
        "state": "Uttar Pradesh",
        "localities": [
            {"locality": "Ghanta Ghar / Town Hall", "district": "Meerut", "lat": 28.9850, "lon": 77.7050, "weight": 1.3},
            {"locality": "Shastri Nagar", "district": "Meerut", "lat": 28.9650, "lon": 77.7250, "weight": 0.8},
            {"locality": "Meerut Cantt", "district": "Meerut", "lat": 29.0050, "lon": 77.7100, "weight": 0.9},
        ],
    },
    "SRINAGAR": {
        "state": "Jammu & Kashmir",
        "localities": [
            {"locality": "Lal Chowk", "district": "Srinagar", "lat": 34.0720, "lon": 74.8100, "weight": 1.2},
            {"locality": "Dal Lake / Boulevard", "district": "Srinagar", "lat": 34.0900, "lon": 74.8450, "weight": 0.8},
            {"locality": "Batamaloo", "district": "Srinagar", "lat": 34.0750, "lon": 74.7900, "weight": 1.2},
        ],
    },
    "NASHIK": {
        "state": "Maharashtra",
        "localities": [
            {"locality": "Panchavati", "district": "Nashik", "lat": 20.0050, "lon": 73.7950, "weight": 1.1},
            {"locality": "College Road", "district": "Nashik", "lat": 19.9980, "lon": 73.7650, "weight": 0.8},
            {"locality": "Nashik Road Railway Area", "district": "Nashik", "lat": 19.9550, "lon": 73.8350, "weight": 1.2},
        ],
    },
    "VASAI": {
        "state": "Maharashtra",
        "localities": [
            {"locality": "Vasai West Station Area", "district": "Palghar", "lat": 19.3850, "lon": 72.8350, "weight": 1.2},
            {"locality": "Virar West", "district": "Palghar", "lat": 19.4550, "lon": 72.8050, "weight": 1.1},
            {"locality": "Nalasopara East", "district": "Palghar", "lat": 19.4150, "lon": 72.8250, "weight": 1.3},
        ],
    },
    "VARANASI": {
        "state": "Uttar Pradesh",
        "localities": [
            {"locality": "Dashashwamedh Ghat Area", "district": "Varanasi", "lat": 25.3080, "lon": 83.0100, "weight": 1.2},
            {"locality": "Varanasi Junction / Cantt", "district": "Varanasi", "lat": 25.3280, "lon": 82.9850, "weight": 1.3},
            {"locality": "Lanka / BHU", "district": "Varanasi", "lat": 25.2750, "lon": 82.9980, "weight": 0.8},
        ],
    },
    "KALYAN": {
        "state": "Maharashtra",
        "localities": [
            {"locality": "Kalyan West Station Area", "district": "Thane", "lat": 19.2450, "lon": 73.1350, "weight": 1.3},
            {"locality": "Dombivli East", "district": "Thane", "lat": 19.2150, "lon": 73.0900, "weight": 1.0},
            {"locality": "Khadakpada", "district": "Thane", "lat": 19.2550, "lon": 73.1400, "weight": 0.8},
        ],
    },
    "RAJKOT": {
        "state": "Gujarat",
        "localities": [
            {"locality": "Yagnik Road", "district": "Rajkot", "lat": 22.2950, "lon": 70.7950, "weight": 0.9},
            {"locality": "Rajkot Junction Area", "district": "Rajkot", "lat": 22.3120, "lon": 70.8050, "weight": 1.3},
            {"locality": "Kalawad Road", "district": "Rajkot", "lat": 22.2850, "lon": 70.7700, "weight": 0.8},
        ],
    },
}

HIGH_SEVERITY_KEYWORDS = (
    "HOMICIDE",
    "MURDER",
    "SEXUAL ASSAULT",
    "RAPE",
    "KIDNAPPING",
    "ROBBERY",
    "DACOITY",
    "FIREARM OFFENSE",
    "ARSON",
    "EXTORTION",
    "ASSAULT",
    "DOMESTIC VIOLENCE",
)

# Normalized category bucket derived consistently from Crime Description
CATEGORY_MAP: dict[str, str] = {
    "HOMICIDE": "Violent Crime",
    "MURDER": "Violent Crime",
    "SEXUAL ASSAULT": "Violent Crime",
    "RAPE": "Violent Crime",
    "KIDNAPPING": "Violent Crime",
    "ROBBERY": "Violent Crime",
    "DACOITY": "Violent Crime",
    "FIREARM OFFENSE": "Violent Crime",
    "ARSON": "Violent Crime",
    "EXTORTION": "Violent Crime",
    "ASSAULT": "Violent Crime",
    "DOMESTIC VIOLENCE": "Violent Crime",
    "BURGLARY": "Property Crime",
    "THEFT": "Property Crime",
    "SHOPLIFTING": "Property Crime",
    "VEHICLE - STOLEN": "Property Crime",
    "VEHICLE THEFT": "Property Crime",
    "VANDALISM": "Property Crime",
    "CYBERCRIME": "Cyber & Financial",
    "IDENTITY THEFT": "Cyber & Financial",
    "FRAUD": "Cyber & Financial",
    "COUNTERFEITING": "Cyber & Financial",
    "DRUG OFFENSE": "Public Order & Regulatory",
    "ILLEGAL POSSESSION": "Public Order & Regulatory",
    "PUBLIC INTOXICATION": "Public Order & Regulatory",
    "TRAFFIC VIOLATION": "Public Order & Regulatory",
}


def parse_occurrence_dates(series: pd.Series) -> tuple[pd.Series, int]:
    """
    Parse `Date of Occurrence`, which in `crime_dataset_india.csv` uses MM-DD-YYYY HH:MM.
    Returns (parsed_series, unparsed_count).
    """
    parsed = pd.to_datetime(series, format="%m-%d-%Y %H:%M", errors="coerce")
    # Fallback only for rows that didn't match MM-DD-YYYY (e.g., ISO or DD-MM-YYYY)
    mask = parsed.isna() & series.notna()
    if mask.any():
        parsed.loc[mask] = pd.to_datetime(series.loc[mask], format="mixed", errors="coerce")
    return parsed, int(parsed.isna().sum())


def generate_spatial_dataset(
    input_path: str | None = None,
    output_path: str | None = None,
    seed: int = 42,
) -> pd.DataFrame:
    base_dir = os.path.dirname(os.path.abspath(__file__))
    input_path = input_path or os.path.join(base_dir, "crime_dataset_india.csv")
    output_path = output_path or os.path.join(base_dir, "processed_crime_data_india.csv")

    print(f"Loading raw dataset: {input_path}")
    df = pd.read_csv(input_path)
    total_raw = len(df)
    print(f"Total raw records: {total_raw:,}")

    # Verify old broken parse count for audit transparency
    legacy_nat = int(pd.to_datetime(df["Date of Occurrence"], format="%d-%m-%Y %H:%M", errors="coerce").isna().sum())

    # Fixed date parsing: Date of Occurrence is MM-DD-YYYY HH:MM; Time of Occurrence is DD-MM-YYYY HH:MM
    parsed_date, date_nat = parse_occurrence_dates(df["Date of Occurrence"])
    parsed_time = pd.to_datetime(df["Time of Occurrence"], format="%d-%m-%Y %H:%M", errors="coerce")
    time_mask = parsed_time.isna() & df["Time of Occurrence"].notna()
    if time_mask.any():
        parsed_time.loc[time_mask] = pd.to_datetime(df.loc[time_mask, "Time of Occurrence"], format="mixed", errors="coerce")
    time_nat = int(parsed_time.isna().sum())

    print(f"Date parsing fix: legacy DD-MM-YYYY failed on {legacy_nat:,}/{total_raw:,} rows ({legacy_nat/total_raw:.1%}).")
    print(f"Fixed MM-DD-YYYY parser: {date_nat} unparsed Date rows, {time_nat} unparsed Time rows.")

    df["parsed_date"] = parsed_date.dt.strftime("%Y-%m-%d %H:%M:%S")
    df["parsed_time"] = parsed_time.dt.strftime("%Y-%m-%d %H:%M:%S")
    df["hour"] = parsed_time.dt.hour.fillna(parsed_date.dt.hour).fillna(12).astype(int)
    df["day_of_week"] = parsed_date.dt.day_of_week.fillna(0).astype(int)  # 0=Mon .. 6=Sun
    df["month"] = parsed_date.dt.month.fillna(1).astype(int)
    df["year"] = parsed_date.dt.year.fillna(2022).astype(int)
    df["City_Clean"] = df["City"].astype(str).str.upper().str.strip()
    df["is_synthetic_extension"] = 0

    # Derive unbiased Dehradun extension matching exact empirical distribution of base dataset
    rng = np.random.default_rng(seed)
    if "DEHRADUN" not in df["City_Clean"].values:
        print("Adding 820 unbiased synthetic extension records for Dehradun (is_synthetic_extension=1)...")
        desc_probs = df["Crime Description"].value_counts(normalize=True)
        year_probs = df["year"].value_counts(normalize=True).sort_index()
        closed_rate = float((df["Case Closed"].astype(str).str.strip().str.lower() == "yes").mean())

        n_ddn = 820
        sampled_years = rng.choice(year_probs.index.to_numpy(), size=n_ddn, p=year_probs.to_numpy())
        sampled_descs = rng.choice(desc_probs.index.to_numpy(), size=n_ddn, p=desc_probs.to_numpy())
        sampled_months = rng.integers(1, 13, size=n_ddn)
        sampled_days = rng.integers(1, 29, size=n_ddn)
        sampled_hours = rng.integers(0, 24, size=n_ddn)
        sampled_closed = rng.choice(["Yes", "No"], size=n_ddn, p=[closed_rate, 1.0 - closed_rate])

        ddn_dates = pd.to_datetime(
            {
                "year": sampled_years,
                "month": sampled_months,
                "day": sampled_days,
                "hour": sampled_hours,
            }
        )
        ddn_df = pd.DataFrame(
            {
                "Report Number": [f"DDN-{yr}-{10000 + i}" for i, yr in enumerate(sampled_years)],
                "Date Reported": ddn_dates.dt.strftime("%d-%m-%Y %H:%M"),
                "Date of Occurrence": ddn_dates.dt.strftime("%m-%d-%Y %H:%M"),
                "Time of Occurrence": ddn_dates.dt.strftime("%d-%m-%Y %H:%M"),
                "City": "Dehradun",
                "City_Clean": "DEHRADUN",
                "Crime Description": sampled_descs,
                "Case Closed": sampled_closed,
                "parsed_date": ddn_dates.dt.strftime("%Y-%m-%d %H:%M:%S"),
                "parsed_time": ddn_dates.dt.strftime("%Y-%m-%d %H:%M:%S"),
                "hour": sampled_hours.astype(int),
                "day_of_week": ddn_dates.dt.day_of_week.astype(int),
                "month": sampled_months.astype(int),
                "year": sampled_years.astype(int),
                "is_synthetic_extension": 1,
            }
        )
        df = pd.concat([df, ddn_df], ignore_index=True)

    # Cyclical features (standardized 0=Monday .. 6=Sunday)
    df["hour_sin"] = np.sin(2 * np.pi * df["hour"] / 24.0)
    df["hour_cos"] = np.cos(2 * np.pi * df["hour"] / 24.0)
    df["day_sin"] = np.sin(2 * np.pi * df["day_of_week"] / 7.0)
    df["day_cos"] = np.cos(2 * np.pi * df["day_of_week"] / 7.0)
    df["month_sin"] = np.sin(2 * np.pi * df["month"] / 12.0)
    df["month_cos"] = np.cos(2 * np.pi * df["month"] / 12.0)
    df["is_weekend"] = df["day_of_week"].isin([5, 6]).astype(int)
    df["is_high_risk_time"] = ((df["hour"] >= 21) | (df["hour"] <= 5)).astype(int)

    # Normalized crime description, consistent category & severity target
    df["Crime_Desc_Clean"] = df["Crime Description"].astype(str).str.upper().str.strip()
    df["Category_Normalized"] = df["Crime_Desc_Clean"].map(CATEGORY_MAP).fillna("Other Crime")
    df["is_violent"] = df["Crime_Desc_Clean"].apply(
        lambda d: 1 if any(k in d for k in HIGH_SEVERITY_KEYWORDS) else 0
    )

    # Vectorized locality assignment per city
    n_total = len(df)
    lats = np.zeros(n_total, dtype=np.float64)
    lons = np.zeros(n_total, dtype=np.float64)
    districts = np.empty(n_total, dtype=object)
    localities = np.empty(n_total, dtype=object)
    states = np.empty(n_total, dtype=object)

    for city, idxs in df.groupby("City_Clean").groups.items():
        c_info = CITY_LOCALITY_DATA.get(city, CITY_LOCALITY_DATA["DELHI"])
        loc_list = c_info["localities"]
        weights = np.array([loc["weight"] for loc in loc_list], dtype=np.float64)
        weights /= weights.sum()
        pos = np.asarray(list(idxs))
        chosen = rng.choice(len(loc_list), size=len(pos), p=weights)
        base_lats = np.array([loc_list[c]["lat"] for c in chosen])
        base_lons = np.array([loc_list[c]["lon"] for c in chosen])
        lats[pos] = np.round(base_lats + rng.normal(0.0, 0.005, size=len(pos)), 6)
        lons[pos] = np.round(base_lons + rng.normal(0.0, 0.005, size=len(pos)), 6)
        districts[pos] = [loc_list[c]["district"] for c in chosen]
        localities[pos] = [loc_list[c]["locality"] for c in chosen]
        states[pos] = c_info["state"]

    df["Latitude"] = lats
    df["Longitude"] = lons
    df["District"] = districts
    df["Locality"] = localities
    df["State"] = states

    df.to_csv(output_path, index=False)
    print(f"\nSaved fixed geospatial dataset to: {output_path}")
    print(f"Total records: {len(df):,} (raw={total_raw:,}, synthetic_extension={int(df['is_synthetic_extension'].sum())})")
    print(f"Year distribution: {df['year'].value_counts().sort_index().to_dict()}")
    print(f"Violent rate (raw 29 cities): {df.loc[df['is_synthetic_extension'] == 0, 'is_violent'].mean():.4f}")
    print(f"Violent rate (Dehradun ext):  {df.loc[df['is_synthetic_extension'] == 1, 'is_violent'].mean():.4f}")
    print(f"Cities: {df['City_Clean'].nunique()}, Districts: {df['District'].nunique()}, Localities: {df['Locality'].nunique()}")
    return df


if __name__ == "__main__":
    generate_spatial_dataset()
