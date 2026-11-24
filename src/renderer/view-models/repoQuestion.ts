// What a repository question in the Assistant shows, shaped.

/** What a repository question shows (reference/assistant-current §4). */
export type RepoQuestionView =
  /** `Which repository? [northwind ⌄] [Continue]` */
  | {
      state: 'ambiguous';
      /** The ticked repositories as the button says them. */
      picked: string;
      menuOpen: boolean;
      canContinue: boolean;
    }
  /** `No repository linked [Link… ⌄] Skip` */
  | { state: 'missing'; menuOpen: boolean }
  /**
   * `⚠ No branch or commits mention PAY-12 in web, api [Choose repositories ⌄]
   * Answer from Jira only · Retry`; Continue once repositories are ticked.
   */
  | {
      state: 'notFound';
      /** "No branch or commits mention PAY-12 in web, api". */
      text: string;
      /** The ticked repositories as the button says them, or its prompt. */
      picked: string;
      menuOpen: boolean;
      canContinue: boolean;
    }
  /** `Using northwind · Change` */
  | { state: 'answered'; answer: string };
