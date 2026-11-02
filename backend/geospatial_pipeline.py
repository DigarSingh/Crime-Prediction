"""
Geospatial Crime Analysis Pipeline
AI-Based Crime Prediction and Emergency Response System

Provides high-performance BallTree geodesic radius queries, reverse geocoding
with validation, local crime summaries, and data-sufficiency boundary evaluation.
"""
import os
import sys
import math
import logging
import requests
import numpy as np
import pandas as pd
from sklearn.neighbors import BallTree

logger = logging.getLogger(__name__)

EARTH_RADIUS_KM = 6371.0

# Bounding box for India
INDIA_BOUNDS = {
    'min_lat': 6.5,
    'max_lat': 37.5,
    'min_lon': 68.0,
    'max_lon': 97.5
}

class GeospatialPipeline:
    def __init__(self, dataset_path=None):
        if dataset_path is None:
            dataset_path = os.path.join(os.path.dirname(__file__), 'processed_crime_data_india.csv')
            if not os.path.exists(dataset_path):
                dataset_path = os.path.join(os.path.dirname(__file__), 'crime_dataset_india.csv')

        self.dataset_path = dataset_path
        self.df = None
        self.tree = None
        self.coords_rad = None
        self.localities_centroids = []
        self._load_and_index()

    def _load_and_index(self):
        """Load dataset and build geospatial BallTree index"""
        try:
            if not os.path.exists(self.dataset_path):
                logger.error(f"Dataset file not found: {self.dataset_path}")
                return

            self.df = pd.read_csv(self.dataset_path, low_memory=False)
            # Ensure required spatial columns exist
            if 'Latitude' not in self.df.columns or 'Longitude' not in self.df.columns:
                logger.warning("Latitude/Longitude not found in dataset. Spatial indexing disabled.")
                return

            # Drop missing coordinates
            self.df = self.df.dropna(subset=['Latitude', 'Longitude']).reset_index(drop=True)
            
            # Radians for BallTree with haversine metric
            lats = np.radians(self.df['Latitude'].values)
            lons = np.radians(self.df['Longitude'].values)
            self.coords_rad = np.column_stack([lats, lons])
            self.tree = BallTree(self.coords_rad, metric='haversine')

            # Pre-compute unique localities and centroids for fast offline fallback geocoding
            if 'Locality' in self.df.columns and 'City_Clean' in self.df.columns:
                loc_grp = self.df.groupby(['City_Clean', 'District', 'Locality', 'State']).agg(
                    lat=('Latitude', 'mean'),
                    lon=('Longitude', 'mean'),
                    count=('Latitude', 'count')
                ).reset_index()
                self.localities_centroids = loc_grp.to_dict('records')

            logger.info(f"Geospatial index built successfully: {len(self.df):,} crime locations indexed.")
        except Exception as e:
            logger.error(f"Failed to initialize GeospatialPipeline: {e}")

    def validate_coordinates(self, lat, lon):
        """Validate latitude and longitude ranges and check India bounds"""
        try:
            lat = float(lat)
            lon = float(lon)
        except (ValueError, TypeError):
            return False, "Coordinates must be valid numerical values."

        if not (-90.0 <= lat <= 90.0):
            return False, f"Latitude {lat} is out of valid range [-90, 90]."
        if not (-180.0 <= lon <= 180.0):
            return False, f"Longitude {lon} is out of valid range [-180, 180]."

        is_in_india = (
            INDIA_BOUNDS['min_lat'] <= lat <= INDIA_BOUNDS['max_lat'] and
            INDIA_BOUNDS['min_lon'] <= lon <= INDIA_BOUNDS['max_lon']
        )
        return True, "Valid" if is_in_india else "Outside Indian Geographic Coverage"

    def reverse_geocode(self, lat, lon):
        """
        Convert coordinates into: City, District, State, Locality, Country.
        Uses OpenStreetMap Nominatim with validation and offline nearest-locality fallback.
        """
        is_valid, msg = self.validate_coordinates(lat, lon)
        if not is_valid:
            return {
                'success': False,
                'error': msg,
                'consistent': False
            }

        lat = float(lat)
        lon = float(lon)

        # 1. Attempt live reverse geocoding via OpenStreetMap Nominatim
        nominatim_success = False
        resolved = {
            'city': 'Unknown',
            'district': 'Unknown',
            'state': 'Unknown',
            'locality': 'Unknown',
            'country': 'Unknown',
            'display_name': f"{lat:.4f}, {lon:.4f}",
            'source': 'offline'
        }

        try:
            headers = {'User-Agent': 'CrimeSafe-AI-GovTech/2.0 (incident-response@crimesafe.gov.in)'}
            url = f"https://nominatim.openstreetmap.org/reverse?lat={lat}&lon={lon}&format=json&zoom=16"
            resp = requests.get(url, headers=headers, timeout=3.0)
            if resp.status_code == 200:
                data = resp.json()
                addr = data.get('address', {})
                resolved['country'] = addr.get('country', 'India')
                resolved['state'] = addr.get('state', 'Unknown')
                resolved['district'] = (
                    addr.get('state_district') or 
                    addr.get('county') or 
                    addr.get('district') or 
                    addr.get('city_district') or 
                    'Unknown'
                )
                resolved['city'] = (
                    addr.get('city') or 
                    addr.get('town') or 
                    addr.get('municipality') or 
                    addr.get('village') or 
                    resolved['district']
                )
                resolved['locality'] = (
                    addr.get('suburb') or 
                    addr.get('neighbourhood') or 
                    addr.get('residential') or 
                    addr.get('road') or 
                    resolved['city']
                )
                resolved['display_name'] = data.get('display_name', '')
                resolved['source'] = 'nominatim'
                nominatim_success = True
        except Exception as net_err:
            logger.warning(f"Online reverse geocode lookup failed ({net_err}); utilizing offline spatial centroids.")

        # 2. Offline fallback or enhancement using indexed localities
        nearest_loc = self.find_nearest_indexed_locality(lat, lon)
        if nearest_loc:
            dist_km = nearest_loc['distance_km']
            if not nominatim_success or resolved['city'] == 'Unknown':
                resolved['city'] = nearest_loc['City_Clean'].title()
                resolved['district'] = nearest_loc['District']
                resolved['state'] = nearest_loc['State']
                resolved['locality'] = nearest_loc['Locality']
                resolved['country'] = 'India'
                resolved['display_name'] = f"{nearest_loc['Locality']}, {nearest_loc['District']}, {nearest_loc['City_Clean'].title()}, India"
                resolved['source'] = 'offline_spatial_index'

            # Consistency validation: coordinate proximity vs entity center
            resolved['distance_to_district_center_km'] = round(dist_km, 2)
            resolved['consistent'] = bool(dist_km < 80.0)
        else:
            resolved['consistent'] = nominatim_success and (resolved['country'] == 'India')

        resolved['success'] = True
        resolved['latitude'] = lat
        resolved['longitude'] = lon
        return resolved

    def find_nearest_indexed_locality(self, lat, lon):
        """Find the closest known locality in the dataset"""
        if not self.localities_centroids:
            return None

        best_loc = None
        min_dist = float('inf')
        for loc in self.localities_centroids:
            d = self.haversine_distance(lat, lon, loc['lat'], loc['lon'])
            if d < min_dist:
                min_dist = d
                best_loc = loc

        if best_loc:
            res = dict(best_loc)
            res['distance_km'] = min_dist
            return res
        return None

    @staticmethod
    def haversine_distance(lat1, lon1, lat2, lon2):
        """Compute great-circle distance in km between two decimal coordinates"""
        p1_lat, p1_lon, p2_lat, p2_lon = map(math.radians, [lat1, lon1, lat2, lon2])
        dlat = p2_lat - p1_lat
        dlon = p2_lon - p1_lon
        a = math.sin(dlat / 2.0)**2 + math.cos(p1_lat) * math.cos(p2_lat) * math.sin(dlon / 2.0)**2
        c = 2 * math.asin(math.sqrt(a))
        return EARTH_RADIUS_KM * c

    def analyze_location(self, lat, lon, radii_km=(0.5, 1.0, 3.0, 5.0)):
        """
        Analyze historical crime records within configurable geographic radii.
        Calculates frequencies, density per km², nearest incidents, and data coverage sufficiency.
        """
        if self.tree is None or self.df is None:
            return {
                'success': False,
                'is_sufficient': False,
                'error': 'Spatial index is not loaded.'
            }

        is_valid, msg = self.validate_coordinates(lat, lon)
        if not is_valid:
            return {
                'success': False,
                'is_sufficient': False,
                'error': msg
            }

        lat = float(lat)
        lon = float(lon)
        query_point_rad = np.radians([[lat, lon]])

        # 1. Query BallTree for all radii
        counts_by_radius = {}
        violent_by_radius = {}
        density_per_km2 = {}

        max_radius = max(radii_km)
        max_rad = max_radius / EARTH_RADIUS_KM
        
        # Get all records within the maximum radius (5km)
        indices = self.tree.query_radius(query_point_rad, r=max_rad)[0]

        if len(indices) == 0:
            # Query nearest single neighbor to find distance to closest known incident
            dist_rad, nearest_idx = self.tree.query(query_point_rad, k=1)
            nearest_distance_km = float(dist_rad[0][0] * EARTH_RADIUS_KM)
        else:
            nearest_distance_km = None

        # Compute counts per radius
        for r_km in radii_km:
            key = f"{int(r_km * 1000)}m" if r_km < 1.0 else f"{int(r_km)}km"
            r_rad = r_km / EARTH_RADIUS_KM
            # Count points within r_rad
            count = int(self.tree.query_radius(query_point_rad, r=r_rad, count_only=True)[0])
            area = math.pi * (r_km ** 2)
            density = round(count / area, 2) if area > 0 else 0.0

            counts_by_radius[key] = count
            density_per_km2[key] = density

        # Extract nearest incidents list and compute distance
        nearby_df = self.df.iloc[indices].copy() if len(indices) > 0 else pd.DataFrame()
        nearest_incidents = []

        if len(nearby_df) > 0:
            nearby_df['dist_km'] = [
                self.haversine_distance(lat, lon, row_lat, row_lon)
                for row_lat, row_lon in zip(nearby_df['Latitude'], nearby_df['Longitude'])
            ]
            nearby_df = nearby_df.sort_values('dist_km').reset_index(drop=True)
            nearest_distance_km = round(float(nearby_df['dist_km'].iloc[0]), 3)

            # Calculate violent crimes in each radius
            for r_km in radii_km:
                key = f"{int(r_km * 1000)}m" if r_km < 1.0 else f"{int(r_km)}km"
                v_count = int(nearby_df[nearby_df['dist_km'] <= r_km]['is_violent'].sum()) if 'is_violent' in nearby_df.columns else 0
                violent_by_radius[key] = v_count

            # Extract top 8 nearest incidents for visualization
            cols_to_extract = ['Latitude', 'Longitude', 'Crime Description', 'District', 'Locality', 'is_violent', 'dist_km']
            avail_cols = [c for c in cols_to_extract if c in nearby_df.columns]
            for _, r in nearby_df.head(8)[avail_cols].iterrows():
                nearest_incidents.append({
                    'latitude': float(r['Latitude']),
                    'longitude': float(r['Longitude']),
                    'description': str(r.get('Crime Description', 'Reported Incident')),
                    'district': str(r.get('District', '')),
                    'locality': str(r.get('Locality', '')),
                    'is_violent': bool(r.get('is_violent', 0)),
                    'distance_km': round(float(r['dist_km']), 3)
                })
        else:
            if nearest_distance_km is None:
                nearest_distance_km = 999.0
            for r_km in radii_km:
                key = f"{int(r_km * 1000)}m" if r_km < 1.0 else f"{int(r_km)}km"
                violent_by_radius[key] = 0

        # 2. Determine Data Coverage Quality & Boundary Threshold
        # If nearest incident > 8 km or 0 crimes within 5 km, localized prediction cannot be reliably made
        count_5km = counts_by_radius.get('5km', 0)
        count_3km = counts_by_radius.get('3km', 0)
        count_1km = counts_by_radius.get('1km', 0)

        if count_5km == 0 or nearest_distance_km > 8.0:
            coverage = 'INSUFFICIENT'
            is_sufficient = False
            insufficient_message = "Insufficient historical crime data for a reliable localized estimate."
        elif count_3km < 5:
            coverage = 'LOW'
            is_sufficient = True
            insufficient_message = None
        elif count_1km >= 15 or count_3km >= 40:
            coverage = 'HIGH'
            is_sufficient = True
            insufficient_message = None
        else:
            coverage = 'MODERATE'
            is_sufficient = True
            insufficient_message = None

        return {
            'success': True,
            'latitude': lat,
            'longitude': lon,
            'is_sufficient': is_sufficient,
            'data_coverage': coverage,
            'insufficient_message': insufficient_message,
            'nearest_crime_distance_km': round(nearest_distance_km, 3),
            'counts_by_radius': counts_by_radius,
            'violent_by_radius': violent_by_radius,
            'density_per_km2': density_per_km2,
            'nearest_incidents': nearest_incidents,
            'total_incidents_in_5km': count_5km
        }

# Global singleton
geospatial_pipeline = GeospatialPipeline()
