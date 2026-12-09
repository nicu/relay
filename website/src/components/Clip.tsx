import useBaseUrl from '@docusaurus/useBaseUrl';
import { useEffect, useRef, useState } from 'react';

/** A clip's length as a player shows it: 0:52, 1:07. */
const length = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

/**
 * A clip made by a guide script (e2e/guides/*.clip.ts): the app in action,
 * muted, playing once it's on screen (pausing off it) and stopping at its
 * end. The browser's own controls pause it, move through it and turn on
 * its voice (its captions read aloud); a label over its corner says it's a
 * video, and how long, so it never passes for a screenshot. `name` is `<page>/<what>`, as the
 * script's `clip.record()` named it; `caption` is the one line saying what
 * to watch for.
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
  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const seen = new IntersectionObserver(
      ([entry]) => {
        // Scrolled back to, a finished clip stays on its last frame.
        if (entry.isIntersecting && !element.ended)
          void element.play().catch(() => undefined);
        else element.pause();
      },
      { threshold: 0.4 },
    );
    seen.observe(element);
    const measured = () =>
      Number.isFinite(element.duration) && setSeconds(element.duration);
    measured();
    element.addEventListener('loadedmetadata', measured);
    return () => {
      seen.disconnect();
      element.removeEventListener('loadedmetadata', measured);
    };
  }, []);
  return (
    <figure className="shot clip">
      <video
        ref={video}
        src={useBaseUrl(`/clips/${name}.mp4`)}
        poster={useBaseUrl(`/clips/${name}.jpg`)}
        aria-label={alt}
        controls
        muted
        playsInline
        preload="metadata"
      />
      <span className="clip-badge" aria-hidden="true">
        ▶ Video{seconds !== null && ` · ${length(seconds)}`}
      </span>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
