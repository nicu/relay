import { useEffect, useRef } from 'react';
import { assistantSetUp } from '../../shared/assistant';
import { currentPage, EPIC_PAGE, isAssistantPage } from '../../shared/pages';
import { DEFAULT_PREFERENCES, type Preferences } from '../../shared/settings';
import { issuePage } from '../../shared/tabs';
import { runCommand, useCommandHandler } from './useCommands';
import { setActivityView, showStandup } from './useActivityCursor';
import { readIssueCursor, setIssueCursor } from './useIssueCursor';
import { useNavigation } from './useNavigation';
import { useDiagramOpen } from './useDiagramCommands';
import { useKnowledgeCommands } from './useKnowledgeCommands';
import { useRememberSelection } from './useRememberSelection';
import { readStore, useStore } from './useStore';

/**
 * The window's page: where it opens, the pages that follow an issue's new
 * key, and the `nav.*` commands. Also says whether the Assistant is on: with
 * no model set up its pages close.
 */
export function useWindowPage() {
  const prefs =
    (useStore('app.preferences') as Preferences | undefined) ??
    DEFAULT_PREFERENCES;
  // Read once: the window opens on the "Open to" page, or where it was,
  // with back and forward as they were.
  const place = prefs.openTo === 'last' ? readStore('app.place') : null;
  const navigation = useNavigation(
    prefs.openTo === 'last'
      ? currentPage(place?.page ?? 'needs-me')
      : prefs.openTo,
    place?.history && {
      stack: place.history.stack.map(currentPage),
      index: place.history.index,
    },
  );
  useRememberSelection(prefs.openTo === 'last');

  // An issue created in the app got its Jira key: its page and selection
  // follow (its tab moves in main); a draft discarded: they go.
  const renamed = useStore('issues.renamed');
  // Those before this window opened aren't its to apply.
  const renamedSeen = useRef(renamed.seq);
  useEffect(() => {
    for (const { seq, from, to } of renamed.recent) {
      if (seq <= renamedSeen.current) continue;
      // Gone (a draft discarded): its page leaves the history.
      if (to === null) navigation.remove([issuePage(from)]);
      else navigation.rename(issuePage(from), issuePage(to));
      const cursor = readIssueCursor();
      if (cursor.key === from) setIssueCursor({ ...cursor, key: to });
    }
    renamedSeen.current = renamed.seq;
  }, [renamed]);

  useCommandHandler('nav.open', ({ page }) => navigation.go(page));
  useCommandHandler('nav.inbox', () => navigation.go('needs-me'));
  useCommandHandler('nav.myWork', () => navigation.go('my-work'));
  useCommandHandler('nav.triage', () => navigation.go('triage'));
  useCommandHandler('nav.timesheet', () => navigation.go('week'));
  useCommandHandler('nav.activity', () => navigation.go('activity'));
  // The Activity page on its Standup view, at the day asked.
  useCommandHandler('standup.show', (params) => {
    showStandup(params?.date);
    navigation.go('activity');
  });
  useCommandHandler('activity.setView', ({ view }) => {
    setActivityView(view);
    navigation.go('activity');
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
  useDiagramOpen(navigation.go, navigation.activeId);
  useCommandHandler('nav.back', navigation.back);
  useCommandHandler('nav.forward', navigation.forward);

  // No model set up: no Assistant anywhere (its pages, its side panel). Its
  // pages close when the model goes (or a restored place names one).
  const assistantOn = assistantSetUp(prefs.assistant);
  const onAssistantPage = isAssistantPage(navigation.activeId);
  useEffect(() => {
    if (!assistantOn && onAssistantPage) navigation.go('needs-me');
  }, [assistantOn, onAssistantPage, navigation]);

  return { navigation, prefs, assistantOn };
}
