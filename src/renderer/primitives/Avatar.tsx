import { useState } from 'react';
import { avatarUrl } from '../../shared/avatars';
import styles from './Avatar.module.css';

interface AvatarProps {
  name: string;
  src?: string;
  /** `md`: 44px profile avatar. `sm`: 20px, beside a line of text. `xs`: 14px, in a chip. */
  size?: 'xs' | 'sm' | 'md';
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
export function Avatar({ name, src, size = 'md' }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const sized =
    size === 'md' ? styles.avatar : `${styles.avatar} ${styles[size]}`;
  if (src && !failed) {
    return (
      <img
        className={sized}
        src={avatarUrl(src)}
        alt={name}
        draggable={false}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span
      className={`${sized} ${styles.initials}`}
      role="img"
      aria-label={name}
    >
      {initials(name)}
    </span>
  );
}
