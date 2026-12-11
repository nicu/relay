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

// When each subject's loader was first shown, so a view that takes over the
// same subject (an issue page that turns out to be an epic's) carries it on.
const shownSince = new Map<string, number>();
// A view letting go of its subject forgets it a tick later, so one mounting
// in the same commit (or a StrictMode remount) takes it over first.
const pendingForget = new Map<string, ReturnType<typeof setTimeout>>();

function keep(subject: string, at: number) {
  clearTimeout(pendingForget.get(subject));
  pendingForget.delete(subject);
  shownSince.set(subject, at);
}

function forget(subject: string) {
  clearTimeout(pendingForget.get(subject));
  pendingForget.set(
    subject,
    setTimeout(() => {
      pendingForget.delete(subject);
      shownSince.delete(subject);
    }, 0),
  );
}

/**
 * What a view waiting for data shows, by the loader's rule (tokens
 * `--loader-delay`, `--loader-min`): `blank` for the first moments, so fast
 * loads never flash; then `loader`, held at least the minimum once shown;
 * then `content`. `subject` (optional) names what's loading, so a view that
 * mounts while the same thing still loads keeps its loader without a new
 * delay.
 */
export function useLoaderVisible(
  loading: boolean,
  subject?: string,
): 'blank' | 'loader' | 'content' {
  const startOf = () =>
    loading && subject ? (shownSince.get(subject) ?? null) : null;
  const [since, setSince] = useState<number | null>(startOf);
  // Another subject: its own loader, not the last one's time.
  const [shownFor, setShownFor] = useState(subject);
  if (shownFor !== subject) {
    setShownFor(subject);
    setSince(startOf());
  }
  useEffect(() => {
    if (since === null) {
      if (!loading) return undefined;
      const timer = setTimeout(
        () => setSince(Date.now()),
        tokenMs('--loader-delay'),
      );
      return () => clearTimeout(timer);
    }
    // Shown: this view holds the subject until it hides the loader or
    // unmounts.
    if (subject) keep(subject, since);
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!loading) {
      const left = tokenMs('--loader-min') - (Date.now() - since);
      const done = () => setSince(null);
      if (left <= 0) done();
      else timer = setTimeout(done, left);
    }
    return () => {
      clearTimeout(timer);
      if (subject) forget(subject);
    };
  }, [loading, since, subject]);
  if (since !== null) return 'loader';
  return loading ? 'blank' : 'content';
}
