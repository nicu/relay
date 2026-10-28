import { dataLines } from '../../shared/dev-logs';
import { useLogsCursor } from '../hooks/useLogsCursor';
import { useStore } from '../hooks/useStore';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { EditorHeaderPresenter } from '../presenters/EditorHeaderPresenter';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { LogEntryPanelPresenter } from '../presenters/LogEntryPanelPresenter';
import { LEVEL_TONES, logTime } from '../view/logsShape';

/**
 * The Logs page's side panel: the entry picked in the list, whole. One
 * cleared or pushed out of the buffer shows nothing picked.
 */
export function LogEntryPanelContainer() {
  const { entries } = useStore('dev.logs');
  const [cursor] = useLogsCursor();
  const entry =
    cursor.current === null
      ? undefined
      : entries.find((e) => e.id === cursor.current);
  if (!entry) return <EmptyPanelPresenter kind="log" />;
  return (
    <DetailPanelLayout
      name="logs"
      header={
        <EditorHeaderPresenter icon="list" title="Log entry" saved={false} />
      }
      body={
        <LogEntryPanelPresenter
          tone={LEVEL_TONES[entry.level]}
          level={entry.level}
          time={logTime(entry.at)}
          scope={entry.scope}
          message={entry.message}
          {...(entry.data !== undefined
            ? { data: dataLines(entry.data).join('\n') }
            : {})}
        />
      }
    />
  );
}
