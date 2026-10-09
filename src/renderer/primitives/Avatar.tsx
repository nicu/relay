import { useState } from 'react';
import styles from './Avatar.module.css';

interface AvatarProps {
  name: string;
  src?: string;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  const letters =
    parts.length > 1
      ? parts[0][0] + parts[parts.length - 1][0]
      : name.slice(0, 2);
  return letters.toUpperCase();
}

/** 44px round avatar; falls back to initials when the image is missing or offline. */
export function Avatar({ name, src }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    return (
      <img
        className={styles.avatar}
        src={src}
        alt={name}
        draggable={false}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span
      className={`${styles.avatar} ${styles.initials}`}
      role="img"
      aria-label={name}
    >
      {initials(name)}
    </span>
  );
}
