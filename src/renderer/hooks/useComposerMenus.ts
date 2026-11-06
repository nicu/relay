import type { RefObject } from 'react';
import type { Issue } from '../../shared/data/models';
import { issueTagNodes, mentionNodes } from '../../shared/rich-text';
import { caretAnchor, type RichTextEditorHandle } from '../primitives';
import {
  composerAddEntries,
  composerIssueEntries,
} from '../view-models/composer';
import {
  useContextMenu,
  useMenuButton,
  type MenuEntry,
} from './useContextMenu';
import { readIssueFields } from '../data/useIssueDetails';
import { useChatPageKeys } from './useChatPanelKey';
import { useIssueCandidates } from './useIssueCandidates';
import { usePeopleMenu, type Person } from './usePeopleMenu';

/**
 * The ask box's menus. `#`: an issue's tag (`#PAY-12`, a tag node) where
 * the `#` was, what the page selects or shows first (This page), in a new chat as in one asked in: the chat is about what it
 * tags. `/` (typed, or its button): Recipes, People and Issues, each its
 * own submenu; a person goes in as `@Name`, an issue as `#` puts it. A
 * menu takes focus (its field filters it), and gives it back on closing.
 */
export function useComposerMenus(
  editor: RefObject<RichTextEditorHandle | null>,
  /** The chat's recipes (`useChatRecipes`'s `menu`), run on pick. */
  recipes: MenuEntry[] = [],
) {
  const openMenu = useContextMenu();
  const button = useMenuButton();
  const candidates = useIssueCandidates();
  const peopleMenu = usePeopleMenu();
  const pageKeys = useChatPageKeys();

  const pickIssue = (issue: Issue) => {
    editor.current?.insertNodes(issueTagNodes(issue.key));
  };
  const pickPerson = (person: Person | null) => {
    if (person) editor.current?.insertNodes(mentionNodes(person));
  };
  const issueRows = () =>
    candidates.issues.map((issue) => candidates.row(issue, pickIssue, false));

  /** The issues the page selects or shows, as rows (This page). */
  const pageRows = async () => {
    const fields = await Promise.all(
      pageKeys.map((key) => readIssueFields(key).catch(() => null)),
    );
    return fields.flatMap((one) =>
      one?.issue ? [candidates.row(one.issue, pickIssue, false)] : [],
    );
  };

  /** `#`: what the page shows first (This page), then the issues, at the caret. */
  const openIssues = async () => {
    const label = 'Tag an issue';
    // Where the caret is now, before the page's issues are read.
    const at = caretAnchor();
    const page = await pageRows();
    void openMenu(
      composerIssueEntries({ label, page, rows: issueRows() }),
      at,
      {
        ...candidates.options(pickIssue),
        label,
      },
    );
  };

  /** `/`: at the caret when typed, else under its button. */
  const openAdd = (atCaret?: boolean) => {
    // People load when their submenu opens (or a search reaches it).
    let people: ReturnType<typeof peopleMenu> | undefined;
    const loadPeople = () =>
      (people ??= peopleMenu({ label: 'People', pick: pickPerson }));
    const entries = composerAddEntries({
      recipes,
      people: async () => (await loadPeople()).entries,
      findPeople: async (query) =>
        (await loadPeople()).options.find?.(query) ?? [],
      issues: issueRows,
      findIssues: candidates.find(pickIssue),
    });
    const options = { label: 'Add to question' };
    if (atCaret) void openMenu(entries, caretAnchor(), options);
    else void button.show(entries, options);
  };

  return {
    openIssues,
    openAdd,
    addButton: { ref: button.buttonRef, open: button.open },
  };
}
