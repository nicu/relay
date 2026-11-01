import { useState } from 'react';
import { railFieldValue, type RailField } from '../../shared/issue-rail';
import { useMutation } from '../data/useMutation';

/** The Details row edited in place (one at a time), committed through `issueSetField`. */
export function useRailFieldEditor(issueKey: string) {
  const setField = useMutation('issueSetField');
  const [edit, setEdit] = useState<{ field: RailField; value: string } | null>(
    null,
  );
  return {
    edit,
    start: (field: RailField, value: string) => setEdit({ field, value }),
    change: (value: string) =>
      setEdit((current) => current && { ...current, value }),
    cancel: () => setEdit(null),
    commit: () => {
      if (!edit) return;
      setEdit(null);
      void setField.run({
        key: issueKey,
        field: edit.field,
        value: railFieldValue(edit.field, edit.value),
      });
    },
  };
}

export type RailFieldEditor = ReturnType<typeof useRailFieldEditor>;
