import styles from './AppMark.module.css';

/** The app icon at title-bar size (18px). */
export function AppMark({ src }: { src: string }) {
  return (
    <img
      className={styles.mark}
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}
