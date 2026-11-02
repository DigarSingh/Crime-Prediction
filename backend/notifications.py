"""
Firebase Cloud Messaging Integration
Push notifications for geofence alerts and emergency warnings
"""

import logging
from typing import List, Dict, Optional
import json

try:
    import firebase_admin
    from firebase_admin import credentials, messaging
    FIREBASE_AVAILABLE = True
except ImportError:
    FIREBASE_AVAILABLE = False
    logging.warning("firebase-admin not installed. Push notifications disabled.")

from config import Config

logger = logging.getLogger(__name__)

class FirebaseNotificationService:
    """Firebase Cloud Messaging service for push notifications"""
    
    def __init__(self):
        self.initialized = False
        
        if not FIREBASE_AVAILABLE:
            logger.warning("Firebase Admin SDK not available")
            return
        
        try:
            # Check if already initialized
            try:
                firebase_admin.get_app()
                self.initialized = True
                logger.info("Firebase already initialized")
            except ValueError:
                # Not initialized, initialize now
                if Config.FIREBASE_CREDENTIALS_PATH:
                    cred = credentials.Certificate(Config.FIREBASE_CREDENTIALS_PATH)
                    firebase_admin.initialize_app(cred)
                    self.initialized = True
                    logger.info("Firebase initialized successfully")
                else:
                    logger.warning("Firebase credentials path not configured")
        except Exception as e:
            logger.error(f"Failed to initialize Firebase: {e}")
            self.initialized = False
    
    def send_geofence_alert(self, user_token: str, geofence_data: Dict) -> bool:
        """
        Send geofence entry alert to user
        
        Args:
            user_token: FCM device token
            geofence_data: Geofence information
            
        Returns:
            bool: Success status
        """
        if not self.initialized:
            logger.warning("Firebase not initialized, cannot send notification")
            return False
        
        try:
            message = messaging.Message(
                notification=messaging.Notification(
                    title="⚠️ Crime Alert: High-Risk Area",
                    body=f"You've entered {geofence_data['name']} - {geofence_data['risk_level']} risk zone",
                ),
                data={
                    'type': 'geofence_alert',
                    'geofence_id': str(geofence_data['id']),
                    'risk_level': geofence_data['risk_level'],
                    'latitude': str(geofence_data['center']['lat']),
                    'longitude': str(geofence_data['center']['lon']),
                    'recommendations': json.dumps(geofence_data.get('recommendations', []))
                },
                android=messaging.AndroidConfig(
                    priority='high',
                    notification=messaging.AndroidNotification(
                        sound='default',
                        color='#FF0000',
                        channel_id='crime_alerts'
                    )
                ),
                apns=messaging.APNSConfig(
                    payload=messaging.APNSPayload(
                        aps=messaging.Aps(
                            sound='default',
                            badge=1
                        )
                    )
                ),
                token=user_token
            )
            
            response = messaging.send(message)
            logger.info(f"Geofence alert sent successfully: {response}")
            return True
            
        except Exception as e:
            logger.error(f"Failed to send geofence alert: {e}")
            return False
    
    def send_sos_alert(self, user_data: Dict, responder_tokens: List[str]) -> int:
        """
        Send SOS alert to nearby responders
        
        Args:
            user_data: User location and emergency data
            responder_tokens: List of FCM tokens for nearby responders
            
        Returns:
            int: Number of successful notifications sent
        """
        if not self.initialized:
            logger.warning("Firebase not initialized, cannot send SOS alerts")
            return 0
        
        success_count = 0
        
        for token in responder_tokens:
            try:
                message = messaging.Message(
                    notification=messaging.Notification(
                        title="🚨 EMERGENCY SOS",
                        body=f"Emergency alert from user at {user_data.get('address', 'unknown location')}",
                    ),
                    data={
                        'type': 'sos_alert',
                        'user_id': str(user_data.get('user_id', '')),
                        'latitude': str(user_data['latitude']),
                        'longitude': str(user_data['longitude']),
                        'timestamp': user_data['timestamp'],
                        'distance': str(user_data.get('distance_km', 0))
                    },
                    android=messaging.AndroidConfig(
                        priority='high',
                        notification=messaging.AndroidNotification(
                            sound='default',
                            color='#FF0000',
                            channel_id='emergency_sos'
                        )
                    ),
                    token=token
                )
                
                response = messaging.send(message)
                success_count += 1
                logger.info(f"SOS alert sent to responder: {response}")
                
            except Exception as e:
                logger.error(f"Failed to send SOS to responder: {e}")
        
        return success_count
    
    def send_crime_prediction_alert(self, user_token: str, prediction_data: Dict) -> bool:
        """
        Send crime prediction alert based on ML model output
        
        Args:
            user_token: FCM device token
            prediction_data: ML prediction results
            
        Returns:
            bool: Success status
        """
        if not self.initialized:
            return False
        
        risk_level = prediction_data['risk_level']
        if risk_level != 'HIGH':
            # Only send push notifications for HIGH risk
            return False
        
        try:
            message = messaging.Message(
                notification=messaging.Notification(
                    title=f"🔴 High Crime Risk Alert",
                    body=f"Your current area has {prediction_data['probability']:.0%} crime risk",
                ),
                data={
                    'type': 'crime_prediction',
                    'probability': str(prediction_data['probability']),
                    'risk_level': risk_level,
                    'crime_types': json.dumps(prediction_data.get('crime_type_probabilities', {})),
                    'recommendations': json.dumps(prediction_data.get('recommendations', []))
                },
                token=user_token
            )
            
            response = messaging.send(message)
            logger.info(f"Crime prediction alert sent: {response}")
            return True
            
        except Exception as e:
            logger.error(f"Failed to send prediction alert: {e}")
            return False
    
    def send_multicast_alert(self, tokens: List[str], title: str, body: str, data: Dict = None) -> Dict:
        """
        Send notification to multiple devices
        
        Args:
            tokens: List of FCM device tokens
            title: Notification title
            body: Notification body
            data: Optional data payload
            
        Returns:
            Dict with success and failure counts
        """
        if not self.initialized or not tokens:
            return {'success': 0, 'failure': len(tokens) if tokens else 0}
        
        try:
            message = messaging.MulticastMessage(
                notification=messaging.Notification(
                    title=title,
                    body=body
                ),
                data=data or {},
                tokens=tokens
            )
            
            response = messaging.send_multicast(message)
            
            logger.info(f"Multicast sent: {response.success_count} success, {response.failure_count} failure")
            
            return {
                'success': response.success_count,
                'failure': response.failure_count,
                'responses': [
                    {'success': r.success, 'error': str(r.exception) if r.exception else None}
                    for r in response.responses
                ]
            }
            
        except Exception as e:
            logger.error(f"Failed to send multicast: {e}")
            return {'success': 0, 'failure': len(tokens)}
    
    def subscribe_to_topic(self, tokens: List[str], topic: str) -> Dict:
        """
        Subscribe tokens to a topic for targeted broadcasts
        
        Args:
            tokens: List of FCM device tokens
            topic: Topic name (e.g., 'crime_alerts_mumbai')
            
        Returns:
            Dict with success and error counts
        """
        if not self.initialized:
            return {'success': 0, 'errors': len(tokens)}
        
        try:
            response = messaging.subscribe_to_topic(tokens, topic)
            logger.info(f"Subscribed {response.success_count} tokens to topic '{topic}'")
            
            return {
                'success': response.success_count,
                'errors': response.failure_count
            }
            
        except Exception as e:
            logger.error(f"Failed to subscribe to topic: {e}")
            return {'success': 0, 'errors': len(tokens)}

# Global instance
notification_service = FirebaseNotificationService()
