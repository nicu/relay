// What `DraftActionsPresenter` draws, shaped.

/** A draft's Publish and Discard (nothing of it is in Jira yet). */
export interface DraftActions {
  onPublish: () => void;
  onDiscard: () => void;
}
