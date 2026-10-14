import { useEffect, useState } from 'react';

/** A duration token (`150ms`, `1.8s`) in ms. */
function tokenMs(name: string) {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  const value = parseFloat(raw);
  if (Number.isNaN(value)) return 0;
  return raw.endsWith('ms') ? value : value * 1000;
}

// When each subject's loader was first shown, so a remount of the same
// subject (an issue page that turns out to be an epic's) carries it on.
const shownSince = new Map<string, number>();

/**
 * What a view waiting for data shows, by the loader's rule (tokens
 * `--loader-delay`, `--loader-min`): `blank` for the first moments, so fast
 * loads never flash; then `loader`, held at least the minimum once shown;
 * then `content`. `subject` (optional) names what's loading, so a view that
 * remounts while the same thing loads keeps its loader without a new delay.
 */
export function useLoaderVisible(
  loading: boolean,
  subject?: string,
): 'blank' | 'loader' | 'content' {
  const [since, setSince] = useState<number | null>(() =>
    subject ? (shownSince.get(subject) ?? null) : null,
  );
  useEffect(() => {
    if (loading && since === null) {
      const timer = setTimeout(() => {
        const at = Date.now();
        if (subject) shownSince.set(subject, at);
        setSince(at);
      }, tokenMs('--loader-delay'));
      return () => clearTimeout(timer);
    }
    if (!loading && since !== null) {
      const left = tokenMs('--loader-min') - (Date.now() - since);
      const done = () => {
        if (subject) shownSince.delete(subject);
        setSince(null);
      };
      if (left <= 0) return done();
      const timer = setTimeout(done, left);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [loading, since, subject]);
  if (since !== null) return 'loader';
  return loading ? 'blank' : 'content';
}
