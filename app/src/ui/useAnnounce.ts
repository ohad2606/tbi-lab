import { useEffect, useRef, useState } from 'preact/hooks';
import { FrameJoiner } from './announceQueue.js';

/**
 * Text for a polite live region (WCAG 4.1.3): clear, then set on the next frame with an alternating
 * trailing nbsp, so the same message twice in a row is still announced. Messages announced within one
 * frame are JOINED into that one update (in order, deduped) instead of the last one replacing the
 * earlier ones: a queue would make a student wait for stale news, a join is spoken in one go.
 */
export function useAnnounce(): [string, (text: string) => void, () => void] {
  const [message, setMessage] = useState('');
  const raf = useRef(0);
  const flip = useRef(false);
  const frame = useRef(new FrameJoiner());
  // Unmount: no frame callback may set state on a gone component.
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      frame.current.discard();
    },
    [],
  );
  const announce = (text: string) => {
    if (!frame.current.add(text)) return; // a frame is already pending: the text joined it
    setMessage('');
    flip.current = !flip.current;
    raf.current = requestAnimationFrame(() => {
      const joined = frame.current.take();
      setMessage(joined === '' ? '' : joined + (flip.current ? ' ' : ''));
    });
  };
  const clear = () => {
    cancelAnimationFrame(raf.current);
    frame.current.discard();
    setMessage('');
  };
  return [message, announce, clear];
}
