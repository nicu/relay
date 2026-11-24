import type { NewError } from '../shared/errors';
import type { ErrorRecorder } from '../main/errors/log';

/**
 * The error log at the edge of a test: what was recorded and resolved, in
 * order, with nothing stored.
 */
export function fakeErrors(): ErrorRecorder & {
  recorded: NewError[];
  resolved: string[];
} {
  const recorded: NewError[] = [];
  const resolved: string[] = [];
  const open = new Set<string>();
  return {
    recorded,
    resolved,
    record(error) {
      recorded.push(error);
      if (error.ref) open.add(error.ref);
      return recorded.length;
    },
    resolve(ref) {
      open.delete(ref);
      resolved.push(ref);
    },
    recovered(ref) {
      if (!open.has(ref)) return;
      open.delete(ref);
      resolved.push(ref);
    },
  };
}
