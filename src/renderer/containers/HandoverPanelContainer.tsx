import { absenceSpan, type Handover } from '../../shared/handover';
import { formatDay } from '../../shared/format';
import { parseIsoDate } from '../../shared/calendar';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import {
  clearHandoverEdits,
  useHandoverEdits,
} from '../hooks/useHandoverDrafts';
import { usePlatform } from '../hooks/usePlatform';
import { HandoverPresenter } from '../presenters/HandoverPresenter';
import {
  handoverCards,
  handoverPost,
  postLabel,
} from '../view-models/handover';

/**
 * My work's Handover pane before a day off: a card per open issue, its
 * comment prefilled from stored facts, edited here; Post runs
 * `handover.post` (the outbox, one undo step), Copy `handover.copy`. Its
 * shortcuts are `handover.postShown` and `handover.copyShown`.
 */
export function HandoverPanelContainer({ handover }: { handover: Handover }) {
  const { shortcutFor } = usePlatform();
  const [edits, edit] = useHandoverEdits();
  const cards = handoverCards(handover, edits);
  const post = handoverPost(handover, cards);
  const count = post.comments.length;

  const postShown = async () => {
    if (count === 0) return;
    await runCommand('handover.post', post);
    clearHandoverEdits();
  };
  const copyShown = () =>
    void runCommand('handover.copy', {
      date: handover.date,
      ...(count > 0 ? { comments: post.comments } : {}),
    });
  useCommandHandler('handover.postShown', () => void postShown(), count > 0);
  useCommandHandler('handover.copyShown', copyShown);

  const { absence } = handover;
  const note = absence
    ? `Off ${absenceSpan(absence)}, back ${formatDay(parseIsoDate(absence.back))} · posted only when you say`
    : 'Posted only when you say';
  return (
    <HandoverPresenter
      note={note}
      cards={cards}
      postLabel={postLabel(count)}
      canPost={count > 0}
      postShortcut={shortcutFor('handover.postShown')}
      copyShortcut={shortcutFor('handover.copyShown')}
      onTick={(key, ticked) => edit(key, { ticked })}
      onBody={(key, body) => edit(key, { body })}
      onReassign={(key, reassign) => edit(key, { reassign })}
      onPost={() => void postShown()}
      onCopy={copyShown}
    />
  );
}
