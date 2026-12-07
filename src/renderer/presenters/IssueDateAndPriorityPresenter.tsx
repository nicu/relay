import type { PriorityLevel } from '../../shared/workflow';
import { Chip, PropDotMark } from '../primitives';

/**
 * An issue's due date and priority as outlined pills, the same on a row and a
 * card: the due date's dot red once late, Jira's own priorities with their dot.
 */
export function IssueDateAndPriorityPresenter({
  due,
  priority,
  testIdPrefix,
}: {
  due?: { label: string; late: boolean };
  priority?: { name: string; level?: PriorityLevel };
  /** `issue-row` or `issue-card`: `-due` and `-priority` follow. */
  testIdPrefix: string;
}) {
  return (
    <>
      {due && (
        <Chip
          variant="outlined"
          shape="pill"
          size="sm"
          lead={
            <PropDotMark dot={due.late ? { tone: 'bad' } : { plain: true }} />
          }
          title={due.late ? 'Late' : 'Due date'}
          testId={`${testIdPrefix}-due`}
        >
          {due.label}
        </Chip>
      )}
      {priority && (
        <Chip
          variant="outlined"
          shape="pill"
          size="sm"
          lead={
            priority.level && <PropDotMark dot={{ priority: priority.level }} />
          }
          title="Priority"
          testId={`${testIdPrefix}-priority`}
        >
          {priority.name}
        </Chip>
      )}
    </>
  );
}
