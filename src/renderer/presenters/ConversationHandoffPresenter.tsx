import type { ReactNode } from 'react';
import { ChatBubble, type IconName } from '../primitives';
import styles from './ConversationHandoffPresenter.module.css';

/**
 * A turn that went to an outside AI app: what was asked in an outlined
 * bubble under the app's name, `time · Open again · Copy prompt · Show
 * prompt`, and the prompt as it went under it when shown.
 */
export function ConversationHandoffPresenter({
  icon,
  label,
  time,
  ask,
  prompt,
  onOpenAgain,
  onCopy,
  onToggle,
}: {
  icon: IconName;
  /** "Claude Code · relay", or "Prompt copied for Claude Code". */
  label: string;
  time: string;
  ask: ReactNode;
  /** Shown: the prompt as it went. */
  prompt?: ReactNode;
  onOpenAgain: () => void;
  onCopy: () => void;
  onToggle: () => void;
}) {
  return (
    <div className={styles.handoff}>
      <ChatBubble
        testId="conversation-handoff"
        external={{ icon, label }}
        time={time}
        actions={[
          { icon: 'arrow-up-right', label: 'Open again', onClick: onOpenAgain },
          { icon: 'copy', label: 'Copy prompt', onClick: onCopy },
          {
            icon: 'list',
            label: prompt ? 'Hide prompt' : 'Show prompt',
            onClick: onToggle,
          },
        ]}
      >
        {ask}
      </ChatBubble>
      {prompt}
    </div>
  );
}
