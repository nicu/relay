import { useState } from 'react';
import { formatStorageSize, plural } from '../../shared/format';
import {
  CLEAR_DATA,
  clearDataIds,
  type ClearDataTarget,
  type SettingsInfo,
} from '../../shared/settings';
import { runCommand } from '../hooks/useCommands';
import {
  ClearDataPresenter,
  type ClearDataGroupView,
} from '../presenters/ClearDataPresenter';
import { ClearDataLossPresenter } from '../presenters/ClearDataLossPresenter';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';

const JIRA = CLEAR_DATA.filter((choice) => choice.kind === 'jira');
const YOURS = CLEAR_DATA.filter((choice) => choice.kind === 'yours');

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
  const [ticked, setTicked] = useState(() => clearDataIds(JIRA));
  const [confirming, setConfirming] = useState(false);
  const sizes = info?.clearSizes;
  const sizeOf = (id: ClearDataTarget) => sizes?.[id] ?? 0;
  const sumOf = (list: Iterable<ClearDataTarget>) =>
    [...list].reduce((total, id) => total + sizeOf(id), 0);

  const same = (preset: Set<ClearDataTarget>) =>
    preset.size === ticked.size && [...preset].every((id) => ticked.has(id));
  const presets = [
    { label: 'All', set: clearDataIds(CLEAR_DATA) },
    { label: 'Jira data', set: clearDataIds(JIRA) },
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
      size: formatStorageSize(sumOf(choices.map((choice) => choice.id))),
      items: choices.map((choice) => ({
        id: choice.id,
        label: choice.label,
        description: choice.description,
        size: formatStorageSize(sizeOf(choice.id)),
        checked: ticked.has(choice.id),
      })),
    };
  });

  const permanent = YOURS.filter((choice) => ticked.has(choice.id));
  const freed = formatStorageSize(sumOf(ticked));
  const summary =
    ticked.size === 0
      ? 'Nothing selected'
      : permanent.length > 0
        ? `Frees ${freed} · ${permanent.length} can’t be undone`
        : `Frees ${freed} · downloads again on the next sync`;
  const total = info
    ? formatStorageSize(info.dbSize + info.attachmentCache.bytes)
    : undefined;

  const confirmLabel =
    ticked.size === 0 ? 'Clear' : `Clear ${plural(ticked.size, 'item')}`;
  const clear = () => {
    void runCommand('settings.clearData', { targets: [...ticked] });
    onDone();
  };

  if (confirming) {
    return (
      <ConfirmPresenter
        testId="clear-data-confirm"
        title="This can’t be undone"
        detail="These exist only on this computer. Once cleared, they’re gone for good:"
        confirmLabel={confirmLabel}
        cancelLabel="Back"
        danger
        closable
        onConfirm={clear}
        onCancel={() => setConfirming(false)}
        onDismiss={onDone}
      >
        <ClearDataLossPresenter
          permanent={permanent.map((choice) => choice.label)}
          others={ticked.size - permanent.length}
        />
      </ConfirmPresenter>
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
