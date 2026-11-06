import { useState } from 'react';
import type { CommandParams } from '../../shared/commands';
import {
  checkPluginAnswers,
  pluginAsksOf,
  pluginFormValues,
  type PluginAnswer,
} from '../../shared/plugins/forms';
import { cleanIpcError } from '../lib/ipcError';
import { runCommand } from './useCommands';

/** A plugin's form the window shows (`plugins.ask`). */
export type PluginFormRequest = CommandParams<'plugins.ask'>;

/**
 * A plugin's form (docs/plugins.md › Forms): its answers as typed, the
 * errors to show (Relay's own checks, then the plugin's), and submitting,
 * which runs the command again with the answers. When the plugin asks again
 * (it refused an answer), main opens the form anew with its errors and what
 * was typed; anything else it returns closes it.
 */
export function usePluginForm(request: PluginFormRequest, onClose: () => void) {
  const { asks } = request;
  const [values, setValues] = useState(() =>
    pluginFormValues(asks.fields, request.answers),
  );
  /** Errors by field: Relay's checks, until the field changes. */
  const [checked, setChecked] = useState<Record<string, string>>({});
  /** The plugin's errors, until their field changes. */
  const [refused, setRefused] = useState(asks.errors);
  const [error, setError] = useState(asks.error);
  const [busy, setBusy] = useState(false);
  /** What a pick shows for its value (an issue's summary, someone's name). */
  const [shown, setShown] = useState<Record<string, string>>({});

  const set = (key: string, value: PluginAnswer, label?: string) => {
    setValues((now) => ({ ...now, [key]: value }));
    if (label !== undefined) setShown((now) => ({ ...now, [key]: label }));
    const clear = (now: Record<string, string>) => {
      if (!(key in now)) return now;
      const next = { ...now };
      delete next[key];
      return next;
    };
    setChecked(clear);
    setRefused(clear);
    setError(undefined);
  };

  const submit = () => {
    if (busy) return;
    const { answers, errors } = checkPluginAnswers(asks.fields, values);
    setChecked(errors);
    if (Object.keys(errors).length > 0) return;
    setBusy(true);
    runCommand('plugins.run', {
      command: request.command,
      ...(request.params === undefined ? {} : { params: request.params }),
      ...(request.context === undefined ? {} : { context: request.context }),
      answers,
    }).then(
      (result) => {
        // Asked again: main has opened it anew, with the plugin's errors.
        if (pluginAsksOf(result)) return;
        onClose();
      },
      (failed: unknown) => {
        setBusy(false);
        setError(
          cleanIpcError(
            failed instanceof Error ? failed.message : String(failed),
          ),
        );
      },
    );
  };

  return {
    asks,
    values,
    errors: { ...refused, ...checked },
    error,
    busy,
    shown,
    set,
    submit,
  };
}
