import { useState } from 'react';
import { formatBytes } from '../../shared/format';
import {
  CLEAR_DATA,
  type ClearDataTarget,
  type SettingsInfo,
} from '../../shared/settings';
import { runCommand } from '../hooks/useCommands';
import {
  ClearDataPresenter,
  type ClearDataGroupView,
} from '../presenters/ClearDataPresenter';
import { ClearDataConfirmPresenter } from '../presenters/ClearDataConfirmPresenter';

const GB = 1024 * 1024 * 1024;

/** "0 B", "480 KB", "148 MB", "1.2 GB". */
const sizeLabel = (bytes: number) =>
  bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : formatBytes(bytes);

const JIRA = CLEAR_DATA.filter((choice) => choice.kind === 'jira');
const YOURS = CLEAR_DATA.filter((choice) => choice.kind === 'yours');
const ids = (choices: typeof CLEAR_DATA) =>
  new Set<ClearDataTarget>(choices.map((choice) => choice.id));

/**
 * Settings › Data › Clear data: copies of Jira data start ticked, the user's
 * own data doesn't. Presets pick all, the Jira copies or none; a group's
 * header ticks or unticks all of it. Ticking anything permanent turns Clear
 * red, and Clear then opens a confirmation naming what can't be undone.
 */
export function ClearDataContainer({
  info,
  onDone,
}: {
  info: SettingsInfo | undefined;
  onDone: () => void;
}) {
  const [ticked, setTicked] = useState(() => ids(JIRA));
  const [confirming, setConfirming] = useState(false);
  const sizes = info?.clearSizes;
  const sizeOf = (id: ClearDataTarget) => sizes?.[id] ?? 0;
  const sumOf = (list: Iterable<ClearDataTarget>) =>
    [...list].reduce((total, id) => total + sizeOf(id), 0);

  const same = (preset: Set<ClearDataTarget>) =>
    preset.size === ticked.size && [...preset].every((id) => ticked.has(id));
  const presets = [
    { label: 'All', set: ids(CLEAR_DATA) },
    { label: 'Jira data', set: ids(JIRA) },
    { label: 'None', set: new Set<ClearDataTarget>() },
  ].map((preset) => ({
    label: preset.label,
    on: same(preset.set),
    onPick: () => setTicked(preset.set),
  }));

  const toggle = (id: ClearDataTarget, on: boolean) =>
    setTicked((all) => {
      const next = new Set(all);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const groups: ClearDataGroupView[] = [
    {
      choices: JIRA,
      title: 'Downloaded from Jira',
      tag: 'Downloads again',
      tone: 'safe' as const,
    },
    {
      choices: YOURS,
      title: 'Made in this app',
      tag: 'Gone once cleared',
      tone: 'danger' as const,
    },
  ].map(({ choices, ...group }) => {
    const on = choices.filter((choice) => ticked.has(choice.id)).length;
    return {
      ...group,
      state: on === 0 ? 'off' : on === choices.length ? 'on' : 'some',
      size: sizeLabel(sumOf(choices.map((choice) => choice.id))),
      items: choices.map((choice) => ({
        id: choice.id,
        label: choice.label,
        description: choice.description,
        size: sizeLabel(sizeOf(choice.id)),
        checked: ticked.has(choice.id),
      })),
    };
  });

  const permanent = YOURS.filter((choice) => ticked.has(choice.id));
  const freed = sizeLabel(sumOf(ticked));
  const summary =
    ticked.size === 0
      ? 'Nothing selected'
      : permanent.length > 0
        ? `Frees ${freed} · ${permanent.length} can’t be undone`
        : `Frees ${freed} · downloads again on the next sync`;
  const total = info
    ? sizeLabel(info.dbSize + info.attachmentCache.bytes)
    : undefined;

  const confirmLabel =
    ticked.size === 0
      ? 'Clear'
      : `Clear ${ticked.size} ${ticked.size === 1 ? 'item' : 'items'}`;
  const clear = () => {
    void runCommand('settings.clearData', { targets: [...ticked] });
    onDone();
  };

  if (confirming) {
    return (
      <ClearDataConfirmPresenter
        permanent={permanent.map((choice) => choice.label)}
        others={ticked.size - permanent.length}
        confirmLabel={confirmLabel}
        onBack={() => setConfirming(false)}
        onConfirm={clear}
        onCancel={onDone}
      />
    );
  }

  return (
    <ClearDataPresenter
      total={total ? `${total} on this computer` : ''}
      presets={presets}
      groups={groups}
      summary={summary}
      confirmLabel={confirmLabel}
      danger={permanent.length > 0}
      disabled={ticked.size === 0}
      onToggleGroup={(index) => {
        const choices = index === 0 ? JIRA : YOURS;
        const all = choices.every((choice) => ticked.has(choice.id));
        for (const choice of choices) toggle(choice.id, !all);
      }}
      onToggle={(id, checked) => toggle(id as ClearDataTarget, checked)}
      onCancel={onDone}
      // Anything permanent asks once more, on its own screen.
      onConfirm={() => (permanent.length > 0 ? setConfirming(true) : clear())}
    />
  );
}
