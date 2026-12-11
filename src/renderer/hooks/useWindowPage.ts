import { useEffect, useRef, useState } from 'react';
import { assistantOn as assistantShown } from '../../shared/assistant';
import { pageOn, settingsOn } from '../../shared/modules';
import {
  currentPage,
  isAssistantPage,
  releasePage,
  settingsNavOf,
  settingsPage,
} from '../../shared/pages';
import { DEFAULT_PREFERENCES, type Preferences } from '../../shared/settings';
import { useCommandHandler } from './useCommands';
import { showStandup } from './useActivityCursor';
import { readIssueCursor, setIssueCursor } from './useIssueCursor';
import { useNavigation } from './useNavigation';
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
    const home = prefs.openTo === 'last' ? 'inbox' : prefs.openTo;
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
  useCommandHandler('nav.inbox', () => navigation.go('inbox'));
  useCommandHandler('nav.myWork', () => navigation.go('my-work'));
  useCommandHandler('nav.triage', () => navigation.go('triage'));
  useCommandHandler('nav.releases', () => navigation.go('releases'));
  useCommandHandler('nav.timesheet', () => navigation.go('timesheet'));
  useCommandHandler('nav.activity', () => navigation.go('activity'));
  // My work's Standup view (page `standup`, so a tab keeps it), at the day
  // asked.
  useCommandHandler('standup.show', (params) => {
    showStandup(params?.date);
    navigation.go('standup');
  });
  useCommandHandler('myWork.setView', ({ view }) => navigation.go(view));

  useCommandHandler('nav.errors', () => navigation.go('errors'));
  useCommandHandler('nav.captures', () => navigation.go('captures'));
  useCommandHandler('nav.rules', () => navigation.go('rules'));
  useCommandHandler('nav.assistant', () => navigation.go('assistant'));
  useCommandHandler('nav.skills', () => navigation.go('skills'));
  // A release's page, across projects: here, or in a tab of its own.
  useCommandHandler('releases.open', ({ name, tab }) => {
    const page = releasePage(name);
    if (tab) void navigation.openTab(page);
    else navigation.go(page);
  });
  useCommandHandler('nav.back', navigation.back);
  useCommandHandler('nav.forward', navigation.forward);
  useCommandHandler('tabs.new', navigation.newTab);
  useCommandHandler('tabs.show', ({ id }) => navigation.show(id));

  // No model set up: no Assistant anywhere (its pages, its side panel). Its
  // pages close when the model goes (or a restored place names one).
  const assistantOn = assistantShown(prefs);
  const onAssistantPage = isAssistantPage(navigation.activeId);
  useEffect(() => {
    if (!assistantOn && onAssistantPage) navigation.go('inbox');
  }, [assistantOn, onAssistantPage, navigation]);

  // A module turned off (Settings › Features) takes its pages with it: its
  // page goes to Inbox, its part of Settings to Features, where it went.
  const activeId = navigation.activeId;
  const settingsNav = settingsNavOf(activeId);
  const moduleOff = !pageOn(prefs.modules, activeId);
  const settingsOff = !!settingsNav && !settingsOn(prefs.modules, settingsNav);
  useEffect(() => {
    if (moduleOff) navigation.go('inbox');
    else if (settingsOff) navigation.go(settingsPage('features'));
  }, [moduleOff, settingsOff, navigation]);

  return { navigation, prefs, assistantOn };
}
