import { MIN_ANSWERS } from '../../shared/turn-timings';
import { useTurnTimingStats } from '../data/useConversations';
import { AnswerTimesPresenter } from '../presenters/AnswerTimesPresenter';
import { SettingsStatusPresenter } from '../presenters/SettingsStatusPresenter';
import { answerTimesView } from '../view-models/answerTimes';

/**
 * Settings › Model › Answer times: how the model in use has answered
 * lately, from the timings stored with its answers.
 */
export function SettingsAnswerTimesContainer({ model }: { model: string }) {
  const stats = useTurnTimingStats(model).data;
  if (!stats) {
    return (
      <SettingsStatusPresenter
        tone="muted"
        text={`Shows after ${MIN_ANSWERS} answers from ${model || 'the model'}.`}
      />
    );
  }
  return <AnswerTimesPresenter {...answerTimesView(stats, model)} />;
}
