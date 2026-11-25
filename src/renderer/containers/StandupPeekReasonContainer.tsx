import { standupPlaces } from '../../shared/standup';
import { useStandup } from '../data/useStandup';
import { useActivityCursor } from '../hooks/useActivityCursor';
import { StandupReasonContainer } from './StandupReasonContainer';

/**
 * Why an issue is on the Standup view, over its peek: the reason bar a
 * timesheet draft has (`Worked on: 2 commits, 7 status moves · 4h 30m`,
 * Signals); nothing for an issue the day doesn't hold.
 */
export function StandupPeekReasonContainer({ issueKey }: { issueKey: string }) {
  const [cursor] = useActivityCursor();
  const standup = useStandup(cursor.day).data;
  const place = standup ? standupPlaces(standup).get(issueKey) : undefined;
  return place ? <StandupReasonContainer line={place.line} /> : null;
}
