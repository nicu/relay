import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';

const COPY = {
  issue: {
    title: 'No issue selected',
    note: 'Pick an issue to see its description, comments and activity.',
  },
  item: {
    title: 'No item selected',
    note: 'Pick an item to see what happened and why it needs you.',
  },
  'caught-up': {
    title: 'Nothing needs you',
    note: "You're all caught up. New activity on your issues shows up here.",
  },
};

/**
 * The right panel with nothing open: on issue lists (`issue`) or Needs me
 * (`item`, or `caught-up` when the inbox is empty).
 */
export function EmptyPanelContainer({ kind }: { kind: keyof typeof COPY }) {
  return <EmptyPanelPresenter {...COPY[kind]} />;
}
