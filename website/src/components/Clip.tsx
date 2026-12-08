import useBaseUrl from '@docusaurus/useBaseUrl';
import { useEffect, useRef, useState } from 'react';

/**
 * A clip made by a guide script (e2e/guides/*.clip.ts): the app in action,
 * muted and looping, playing only while it's on screen. A clip with a
 * voice (its captions read aloud) gets a Sound button, which plays it again
 * from the start with the voice on. `name` is
 * `<page>/<what>`, as the script's `clip.record()` named it; `caption` is
 * the one line saying what to watch for.
 */
export default function Clip({
  name,
  alt,
  caption,
}: {
  name: string;
  alt: string;
  caption?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [voiced, setVoiced] = useState(false);
  const [sound, setSound] = useState(false);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void element.play().catch(() => undefined);
        else element.pause();
      },
      { threshold: 0.4 },
    );
    seen.observe(element);
    // Browsers tell whether a video has sound in their own ways.
    const heard = () => {
      const media = element as HTMLVideoElement & {
        audioTracks?: { length: number };
        mozHasAudio?: boolean;
        webkitAudioDecodedByteCount?: number;
      };
      if (
        (media.audioTracks?.length ?? 0) > 0 ||
        media.mozHasAudio ||
        (media.webkitAudioDecodedByteCount ?? 0) > 0
      )
        setVoiced(true);
    };
    element.addEventListener('loadeddata', heard);
    element.addEventListener('timeupdate', heard);
    return () => {
      seen.disconnect();
      element.removeEventListener('loadeddata', heard);
      element.removeEventListener('timeupdate', heard);
    };
  }, []);
  const toggle = () => {
    const element = video.current;
    if (!element) return;
    element.muted = sound;
    if (!sound) {
      element.currentTime = 0;
      void element.play().catch(() => undefined);
    }
    setSound(!sound);
  };
  return (
    <figure className="shot clip">
      <video
        ref={video}
        src={useBaseUrl(`/clips/${name}.mp4`)}
        poster={useBaseUrl(`/clips/${name}.jpg`)}
        aria-label={alt}
        muted
        loop
        playsInline
        preload="metadata"
      />
      {voiced && (
        <button
          type="button"
          className="clip-sound"
          aria-pressed={sound}
          onClick={toggle}
        >
          {sound ? 'Sound off' : 'Sound on'}
        </button>
      )}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
