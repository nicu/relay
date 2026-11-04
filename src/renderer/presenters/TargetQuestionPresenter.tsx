import { Button, ChatDivider, Notice } from '../primitives';

/** What "Which issue is this for?" shows (built as the repository question). */
export type TargetQuestionView =
  /** `Which issue is this for? [PAY-12] [PAY-14]` */
  | { state: 'asking'; text: string; candidates: string[] }
  /** `For PAY-12 · Change` */
  | { state: 'answered'; text: string }
  /** Something else was asked instead: a quiet note, no action. */
  | { state: 'dropped'; text: string };

/**
 * A chat's question about which issue a turn is for: while it waits, a
 * `Notice` with a button per tagged issue (none tagged: it asks for a
 * `#tag`); answered, a system event (`For PAY-12 · Change`).
 */
export function TargetQuestionPresenter({
  view,
  onPick,
  onChange,
}: {
  view: TargetQuestionView;
  onPick: (key: string) => void;
  onChange: () => void;
}) {
  if (view.state === 'answered') {
    return (
      <ChatDivider
        testId="target-question-answered"
        icon="sparkle"
        action={{ label: 'Change', onClick: onChange }}
      >
        {view.text}
      </ChatDivider>
    );
  }
  if (view.state === 'dropped') {
    return (
      <ChatDivider testId="target-question-dropped" icon="sparkle">
        {view.text}
      </ChatDivider>
    );
  }
  return (
    <Notice
      testId="target-question"
      icon="sparkle"
      actions={
        view.candidates.length > 0 && (
          <>
            {view.candidates.map((key) => (
              <Button
                key={key}
                testId={{ id: 'target-question-pick', 'data-issue-key': key }}
                size="xs"
                onClick={() => onPick(key)}
              >
                {key}
              </Button>
            ))}
          </>
        )
      }
    >
      {view.text}
    </Notice>
  );
}
