import styles from './AppMark.module.css';

interface AppMarkProps {
  src: string;
  /** `sm`: 18px title-bar mark. `lg`: 64px hero icon. */
  size?: 'sm' | 'lg';
}

export function AppMark({ src, size = 'sm' }: AppMarkProps) {
  return (
    <img
      className={`${styles.mark} ${styles[size]}`}
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}
