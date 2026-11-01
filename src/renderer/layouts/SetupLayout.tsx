import type { ReactNode } from 'react';
import { Surface } from '../primitives';
import styles from './SetupLayout.module.css';

interface SetupLayoutProps {
  titleBar: ReactNode;
  /** One setup step, centred in the window. */
  step: ReactNode;
}

export function SetupLayout({ titleBar, step }: SetupLayoutProps) {
  return (
    <div data-testid="setup" className={styles.window}>
      {titleBar}
      <Surface
        testId="setup-body"
        as="main"
        tone="area"
        className={styles.body}
      >
        {step}
      </Surface>
    </div>
  );
}
