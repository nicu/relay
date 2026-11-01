import { useState } from 'react';
import { avatarUrl } from '../../shared/avatars';
import { Icon } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './Avatar.module.css';

interface AvatarProps {
  testId?: TestId;
  name: string;
  src?: string;
  /** `md`: 44px profile avatar. `sm`: 20px, beside a line of text. `xs`: 14px, in a chip. */
  size?: 'xs' | 'sm' | 'md';
  /** Nobody (Unassigned): a quiet ring with a person, the same size. */
  empty?: boolean;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  const letters =
    parts.length > 1
      ? parts[0][0] + parts[parts.length - 1][0]
      : name.slice(0, 2);
  return letters.toUpperCase();
}

/**
 * Round avatar; falls back to initials when the image is missing or offline.
 * Jira avatars load through main's avatar cache, so they show offline too.
 */
export function Avatar({ testId, name, src, size = 'md', empty }: AvatarProps) {
  // The source that failed: a new one gets its own try.
  const [failedSrc, setFailedSrc] = useState<string>();
  const test = testAttrs(testId, 'avatar');
  const sized =
    size === 'md' ? styles.avatar : `${styles.avatar} ${styles[size]}`;
  if (empty) {
    return (
      <span
        {...test}
        className={`${sized} ${styles.empty}`}
        role="img"
        aria-label={name}
      >
        <Icon name="person" size="sm" />
      </span>
    );
  }
  if (src && src !== failedSrc) {
    return (
      <img
        {...test}
        className={sized}
        src={avatarUrl(src)}
        alt={name}
        draggable={false}
        onError={() => setFailedSrc(src)}
      />
    );
  }
  return (
    <span
      {...test}
      className={`${sized} ${styles.initials}`}
      role="img"
      aria-label={name}
    >
      {initials(name)}
    </span>
  );
}
