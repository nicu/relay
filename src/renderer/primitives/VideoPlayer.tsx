import { testAttrs, type TestId } from './testId';
import styles from './VideoPlayer.module.css';

/**
 * A video playing in place, with the player's own controls, as wide as
 * where it sits (a capture's preview). An embedded attachment's video
 * (`AttachmentVideo`) is its poster instead, and plays in the viewer.
 */
export function VideoPlayer({
  testId,
  src,
  label,
}: {
  testId?: TestId;
  src: string;
  /** What it shows, for screen readers. */
  label: string;
}) {
  return (
    <video
      {...testAttrs(testId ?? 'video-player')}
      className={styles.video}
      src={src}
      controls
      preload="metadata"
      aria-label={label}
    />
  );
}
