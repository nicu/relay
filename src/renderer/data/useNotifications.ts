import type { NotificationEntry } from '../../shared/data/notifications';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NO_PARAMS = {};

/** Desktop notifications the rules showed, newest first (Notification history). */
export function useNotifications(): ReadResult<NotificationEntry[]> {
  return useDataQuery('notifications', NO_PARAMS);
}
