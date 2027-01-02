import React, { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { nextGuidance } from '../lib/navigation';
import { speakCue, stopVoice, voiceAvailable } from '../lib/journeyDevice';
import { Button } from './ui';

const sample = nextGuidance([{ at: 50, instruction: 'turn left' }], 0);
export default function VoicePreview() {
  const [status, setStatus] = useState('');
  const timer = useRef(null);
  function cancel() {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
      stopVoice();
    }
  }
  useEffect(() => cancel, []);
  if (!voiceAvailable) return null;
  function play() {
    if (timer.current !== null) {
      cancel();
      setStatus('');
      return;
    }
    setStatus('Playing sample…');
    const failed = () => {
      cancel();
      setStatus('Could not play voice. Check the English speech engine and media volume.');
    };
    timer.current = setTimeout(failed, 12000);
    speakCue('Sample directions. ' + sample.speech, failed, () => {
      clearTimeout(timer.current);
      timer.current = null;
      setStatus('Sample finished. If you heard nothing, check media volume.');
    });
  }
  return <div className="space-y-1">
    <Button variant="secondary" className="w-full min-h-11" onClick={play}>
      <Volume2 size={16} /> {timer.current !== null ? 'Stop sample' : 'Preview voice guidance'}
    </Button>
    {status && <p role="status" className="text-xs text-ink-secondary">{status}</p>}
  </div>;
}
