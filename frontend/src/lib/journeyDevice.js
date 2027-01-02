import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { TextToSpeech } from '@capacitor-community/text-to-speech';

export const native = Capacitor.getPlatform() === 'android';
const background = registerPlugin('BackgroundGeolocation');
export const voiceAvailable = native ? Capacitor.isPluginAvailable('TextToSpeech') :
  Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance);

// Ignore completion errors from a cue that has already been replaced or muted.
let utterance = 0;
export function stopVoice() {
  utterance++;
  if (native) TextToSpeech.stop().catch(() => {});
  else window.speechSynthesis?.cancel();
}

export function speakCue(text, onError, onDone) {
  const id = ++utterance;
  const failed = () => { if (id === utterance) onError(); };
  const done = () => { if (id === utterance) onDone?.(); };
  if (native) {
    TextToSpeech.speak({ text, lang: 'en-IN' }).then(done, failed);
    return;
  }
  if (!voiceAvailable) return failed();
  window.speechSynthesis.cancel();
  const cue = new SpeechSynthesisUtterance(text);
  cue.lang = 'en-IN';
  cue.onerror = failed;
  cue.onend = done;
  window.speechSynthesis.speak(cue);
}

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
