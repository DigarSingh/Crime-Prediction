import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export const native = Capacitor.getPlatform() === 'android';
const background = registerPlugin('BackgroundGeolocation');

export async function enableAlerts() {
  if (native) return (await LocalNotifications.requestPermissions()).display === 'granted';
  return 'Notification' in window && (await Notification.requestPermission()) === 'granted';
}

export async function alertDevice(body) {
  const title = 'CrimeSafe AI';
  try {
    if (native) {
      await LocalNotifications.schedule({ notifications: [{ title, body, id: 210 }] });
    } else if (window.Notification?.permission === 'granted') {
      const worker = await navigator.serviceWorker?.getRegistration();
      if (worker) await worker.showNotification(title, { body });
      else new Notification(title, { body });
    }
  } catch { /* The in-app notice remains visible. */ }
}

export function track(onFix, onError) {
  if (native) {
    const handle = background.addWatcher({
      backgroundTitle: 'CrimeSafe journey active',
      backgroundMessage: 'Using GPS. Open CrimeSafe to end the journey.',
      stale: false, distanceFilter: 0, requestPermissions: true,
    }, (location, error) => error ? onError() : onFix(location));
    handle.catch(onError);
    return () => handle.then(id => background.removeWatcher({ id })).catch(() => {});
  }
  if (!navigator.geolocation) {
    onError();
    return () => {};
  }
  const id = navigator.geolocation.watchPosition(({ coords, timestamp }) => {
    onFix({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy, time: timestamp });
  }, onError, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
  return () => navigator.geolocation.clearWatch(id);
}
