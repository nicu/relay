import { useEffect, useRef, useState } from 'react';
import { assistantSetUp } from '../../shared/assistant';
import { currentPage, EPIC_PAGE, isAssistantPage } from '../../shared/pages';
import { DEFAULT_PREFERENCES, type Preferences } from '../../shared/settings';
import { issuePage } from '../../shared/tabs';
import { runCommand, useCommandHandler } from './useCommands';
import { showStandup } from './useActivityCursor';
import { askForHandover } from './useHandoverDrafts';
import { readIssueCursor, setIssueCursor } from './useIssueCursor';
import { useNavigation } from './useNavigation';
import { useKnowledgeCommands } from './useKnowledgeCommands';
import { useRememberSelection } from './useRememberSelection';
import { readStore, useStore } from './useStore';
import { renameInSnapshots } from './useTabSnapshots';

/**
 * The window's page: where it opens, the pages that follow an issue's new
 * key, and the `nav.*` commands. Also says whether the Assistant is on: with
 * no model set up its pages close.
 */
export function useWindowPage() {
  const prefs =
    (useStore('app.preferences') as Preferences | undefined) ??
    DEFAULT_PREFERENCES;
  // Read once: the window opens on its last tab, else a tab on the "Open
  // to" page (or where it was).
  const [start] = useState(() => {
    const home = prefs.openTo === 'last' ? 'needs-me' : prefs.openTo;
    const place = prefs.openTo === 'last' ? readStore('app.place') : null;
    return {
      home,
      page: place ? currentPage(place.page) : home,
      tab: place?.tab,
      history: place?.history && {
        stack: place.history.stack.map(currentPage),
        index: place.history.index,
      },
    };
  });
  const navigation = useNavigation(start);
  useRememberSelection(prefs.openTo === 'last');

  // An issue created in the app got its Jira key: its selection follows
  // (its pages in the tabs move in main).
  const renamed = useStore('issues.renamed');
  // Those before this window opened aren't its to apply.
  const renamedSeen = useRef(renamed.seq);
  useEffect(() => {
    for (const { seq, from, to } of renamed.recent) {
      if (seq <= renamedSeen.current || to === null) continue;
      const cursor = readIssueCursor();
      if (cursor.key === from) setIssueCursor({ ...cursor, key: to });
      renameInSnapshots(from, to);
    }
    renamedSeen.current = renamed.seq;
  }, [renamed]);

  useCommandHandler('nav.open', ({ page }) => navigation.go(page));
  useCommandHandler('nav.inbox', () => navigation.go('needs-me'));
  useCommandHandler('nav.myWork', () => navigation.go('my-work'));
  useCommandHandler('nav.triage', () => navigation.go('triage'));
  useCommandHandler('nav.timesheet', () => navigation.go('week'));
  useCommandHandler('nav.activity', () => navigation.go('activity'));
  // The Activity page on its Standup view (page `standup`, so a tab keeps
  // it), at the day asked.
  useCommandHandler('standup.show', (params) => {
    showStandup(params?.date);
    navigation.go('standup');
  });
  useCommandHandler('activity.setView', ({ view }) => navigation.go(view));
  // My work readied for a handover before a day off: its Handover grouping,
  // and its panel open on the Handover pane (shared/handover.ts).
  useCommandHandler('handover.prepare', () => {
    askForHandover();
    void runCommand('issues.setDisplay', {
      view: 'my-work',
      change: { grouping: 'handover' },
    });
    navigation.go('my-work');
  });

  useCommandHandler('nav.errors', () => navigation.go('errors'));
  useCommandHandler('nav.rules', () => navigation.go('rules'));
  useCommandHandler('nav.assistant', () => navigation.go('assistant'));
  useCommandHandler('nav.skills', () => navigation.go('skills'));
  // A release's issues: its page's Release filter, and the page, unless
  // it shows already (an epic's also as its issue tab). On its page, the
  // release it shows alone shows every issue again.
  useCommandHandler('issues.showRelease', ({ page, name }) => {
    const shown = navigation.activeId;
    const epicTab = page.startsWith(EPIC_PAGE)
      ? issuePage(page.slice(EPIC_PAGE.length))
      : null;
    const onPage = shown === page || shown === epicTab;
    const now = readStore('issues.filters')[page]?.release ?? [];
    const again = onPage && now.length === 1 && now[0] === name;
    void runCommand('issues.setFilter', {
      view: page,
      field: 'release',
      values: again ? [] : [name],
    });
    if (!onPage) navigation.go(page);
  });
  useKnowledgeCommands();
  useCommandHandler('nav.back', navigation.back);
  useCommandHandler('nav.forward', navigation.forward);
  useCommandHandler('tabs.new', navigation.newTab);
  useCommandHandler('tabs.show', ({ id }) => navigation.show(id));

  // No model set up: no Assistant anywhere (its pages, its side panel). Its
  // pages close when the model goes (or a restored place names one).
  const assistantOn = assistantSetUp(prefs.assistant);
  const onAssistantPage = isAssistantPage(navigation.activeId);
  useEffect(() => {
    if (!assistantOn && onAssistantPage) navigation.go('needs-me');
  }, [assistantOn, onAssistantPage, navigation]);

  return { navigation, prefs, assistantOn };
}
