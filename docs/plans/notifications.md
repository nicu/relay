# Notifications and attention

Status: Built. Playbook steps from plugins come next (Later).

Relay already shows desktop notifications from three places, each its own way: rules sending to Inbox (`features/rules.ts`, with quiet hours, digest and sound), the git watcher offering a playbook on a new or merged branch (`features/git-watch.ts`, beside a sticky toast), and a timer that may have ended (`features/timers.ts`). None of them looks at whether the window is in front, none has buttons, and nothing draws the eye when Relay is behind other windows or hidden. This plan makes notifications one thing with one set of rules, adds buttons, and adds attention (the dock bounce, the badge) as a separate signal.

## Model

- **One command, `notify.post`** (main), the only way anything notifies. Rules, the git watcher, timers and the outbox run it. It has no effect yet, so MCP and plugins can't run it: a notice's buttons run any command on a click, so what an outside caller may put there is decided with plugins, next.

  `Notice` (`src/shared/notices.ts`):

  ```ts
  {
    key: string;          // one showing per key ("git:branch:PAY-12:pay-12-x")
    title: string;
    body?: string;
    message?: string;     // the toast's text, when it reads otherwise
    open: CommandCall;    // what a click does: the deep link
    actions?: { label: string; call: CommandCall }[];
    when: 'unfocused' | 'always';
    sticky?: boolean;     // it asks: a dialog, never a toast, until acted on or dismissed
    issueKey?: string;    // for the history
    history?: boolean;    // false: the caller keeps its own (rules)
  }
  ```

  `CommandCall` is `{ id, params }`. A click and every button run a command by id in the main window (`runInMainWindow`), so a deep link is a command (`issues.peek`, `nav.open`, `playbooks.open`, `timers.show`, `outbox.showChanges`) and a button does what the same command does from ⌘K. No URL scheme: no `relay://` links. `attention` comes with phase 2.

- **What shows is decided by a pure function**, `planNotice` in `src/shared/notices.ts`, from the notice and the conditions (`features/notices.ts` reads them: a Relay window focused, the main one showing, the screen locked):

  | Window                         | `when: 'unfocused'`                | `when: 'always'`                   | `sticky` (asks)                |
  | ------------------------------ | ---------------------------------- | ---------------------------------- | ------------------------------ |
  | Focused                        | toast only                         | toast and notification             | dialog only                    |
  | Visible, not focused           | notification                       | notification                       | notification; the dialog waits |
  | Minimised, hidden or no window | notification                       | notification                       | notification; the dialog waits |
  | Screen locked                  | held until unlock (latest per key) | held until unlock (latest per key) | held; the dialog waits         |

  A notice that tells (something happened) is a toast; one that asks for an answer is `sticky`, a dialog. Notify for Off and quiet hours take the notification away, never the toast or dialog. Rules keep their own hold (quiet hours and digest, kept in settings, released as a summary) and post when they release. Sound applies to every notice.

- **The toast** reads `message`, else title · body, and shows the first action, else Open (the primitive has one button, and no notice has more than one yet). A notification's click closes the toast it put up.
- **The dialog** (`NoticeDialogContainer`, the Confirm dialog, `notice-dialog`): a sticky notice waits in the store `app.notices` (oldest first; one per key, a repost replacing it) and the window shows the first: its title, its body, Dismiss (`notify.dismiss { key }`, Esc too) and the first action, else Open. Either closes it and the next follows; so does the notification's click or a button there. No bottom toast ever asks for an answer: a window's own question (Log overtime on the Timesheet) posts a sticky notice too.
- **History**: every notice that shows a notification goes into the `notifications` history (MCP `get_notifications`); rules add theirs per event, as before.
- **Kept until closed**: each shown notification is held by key (`outbound/system.ts`), so its click isn't lost to garbage collection; one with the same key replaces it. Rules' each have their own key, so a later one never takes an earlier one away.

## Buttons by system

The click works everywhere; buttons are extra, and never the only way to do something.

- **macOS**: `actions` (buttons) show only for a signed app with the Alerts style; with Banners they sit under Options. Relay has no Developer ID yet, so expect them missing until it's signed.
- **Windows**: `actions` as buttons (Electron 44 has them without `toastXml`); clicks while Relay is closed need a COM activator, not in this plan. `timeoutType: 'never'` for sticky ones.
- **Linux**: buttons depend on the desktop; the click, and `urgency: 'critical'` for sticky ones.

The system side is `outbound/system.ts` (`OutboundNotification`'s `actions`, `onAction`, `sticky`): a button runs its action's command in the main window and closes its dialog or toast, as a click runs `open`.

## Attention

Separate from notifications: drawing the eye to Relay itself (`Notice.attention`, `outbound.attention`), only while no Relay window is focused. Quiet hours silence it; Notify for Off doesn't (a notice held while locked for its attention alone is decided again on unlock).

- **Bounce**: `once` is macOS `dock.bounce('informational')`, Windows and Linux `flashFrame` for three seconds; `until-focused` is `dock.bounce('critical')` (the system stops it) and `flashFrame` until the window is focused.
- **Badge is Inbox's**, as it was: Settings › Startup › Dock badge (unread in Inbox, the default; all of Inbox; off), through `outbound.setBadge` now: macOS's dock and Linux launchers (`app.setBadgeCount`); Windows' taskbar a dot overlay (`setOverlayIcon`, "N in Inbox"; the taskbar has no number), on every window, one opened later too. Nothing else counts in it. Demo mode records a change of count rather than badging the dock.

## What notifies

`always` and `sticky` (they ask for something whether or not you're looking: a dialog in front, a notification away):

- **A new or merged branch** offering its playbook: **[Run Start work]**, its dialog waiting, attention `once`.
- **A timer that may have ended**: "Still working on PAY-123?" **[End at 16:40]** (the sidebar's answer, `timers.stop { ids, at }`), opening Show in Timesheet, attention `once`. Dismissing it keeps it running.
- **A change Jira refused** (the outbox's refusals): **[Show changes]**, Changes not in Jira…, its dialog waiting, attention `once`. A move Jira turned down opens Log work and move at once while a window shows, else notifies with it as its button, attention `until-focused`.

`unfocused`: everything else, rules' notifications among them.

## Asks

Whatever asks for the user's decision shows the moment it arrives, never left to be found in the sidebar's `N to review`: a change set, an MCP client's, the Assistant's or a plugin's write, a rule's Jira action (`registerReviewAsks`, `features/review-asks.ts`, following `change_sets`, `mcp_requests` and `rule_asks`, whoever wrote them; `reviewAsks` and `newAsks`, `shared/review-asks.ts`). Its review opens in the main window (`changes.review { id }`). While Relay isn't in front, a notification names it ("Status walk wants to move issue now (PAY-1)") with **[Review]**, and attention `until-focused`; with no main window, it notifies whatever is in front. What waited at startup isn't told again. A plugin run from a click asks once for the whole run, waits for the decision and goes on (docs/plugins.md).

## Start work from the notification

1. A branch `PAY-12-refunds` appears: "Start work on PAY-12?" **[Run Start work]**; a click opens the run dialog (`playbooks.open`).
2. **Run Start work** is `playbooks.runOffered { id, key }` (main): it plans the run (`playbooks.plan`) and decides with `needsPick` (shared/playbooks.ts):
   - **Nothing to pick** (every move that would run has its status found; optional steps as they start, `offByDefault`): main runs it (`playbooks.run`), from the main window while there is one, so its steps are the user's undo steps, and posts how it went: "Start work on PAY-12", its steps done and failed (`runSummary` in the toast), opening the issue, with **[Undo]** taking the whole run back (`app.undoSince`). The window stays where it is: a button whose command is main's runs where it is; only a window's command, or the click, brings the window forward.
   - **A status to pick**: the run dialog in the main window, with attention `until-focused`.
   - **A move whose screen wants more** (a worklog, a field; `issues.move` returned its asks): that step fails with `moveAsks`, and the notice offers **[Log work and move…]** (`issues.moveWithFields { logWork }`, the dialog Relay already opens for it), sticky (its own dialog), attention `until-focused`. A move along a route is walked by the outbox; Jira refusing a step of it comes back as the refused move above.
3. Dismissing it, or Esc, closes it; the branch isn't offered again (each change is offered once, as before).

**Undo as one** (`app.undoSince { after, through, label }`): each undo step has a number (`UndoStack.mark`); the run's steps are those after the mark taken before it, through the last one it recorded. It undoes them together only while that last one is still the newest step; anything done since, and it takes nothing back and says so ("Other changes came after it"). Redo goes step by step.

Construction's steps are walked by status routes as they are; nothing here is specific to one workflow.

**A notification the system refused** (Electron's `failed`, macOS and Windows) is on the Errors page (source Notification): macOS's "not allowed" (`UNErrorDomain` 1) says where to allow it, or, from `npm start`, how to sign the development build (below). macOS keeps a notification on screen only with Relay's Alert Style set to Persistent; the app can't ask for it per notification.

### Development build on macOS

`npm start` runs `node_modules/electron/dist/Electron.app`, which ships signed ad hoc. macOS refuses notifications to an ad-hoc-signed app without asking (`UNErrorDomain` 1), and never lists it in System Settings › Notifications, so there is nothing to allow. Sign it once with an Apple Development certificate:

1. Xcode › Settings › Accounts: add your Apple ID (a free one does), pick its team, **Manage Certificates…** › **+** › **Apple Development**.
2. The certificate is issued by Apple's **WWDR G3** intermediate; without it in the keychain the certificate isn't a valid identity. Install it if `security find-identity -v -p codesigning` shows none: open https://www.apple.com/certificateauthority/AppleWWDRCAG3.cer.
3. Quit any running dev build (closing its window keeps it running), then sign:

   ```sh
   codesign --force --deep --sign "Apple Development" node_modules/electron/dist/Electron.app
   codesign -dvv node_modules/electron/dist/Electron.app 2>&1 | grep Authority
   ```

   The second line shows the chain: your certificate, Apple Worldwide Developer Relations, Apple Root CA.

4. `npm start`. The first notification shows, and the app is listed as **Electron** (`com.github.Electron`) in System Settings › Notifications.

An `npm install` that replaces Electron undoes the signature; sign it again.

## Phases

On a branch, one phase at a time, each tried before the next.

1. **One way to notify** (built): `notify.post`, `planNotice` and the window's state, the toast carrying `open` and `actions`; rules, the git watcher, timers and the outbox's refusals moved onto it; notifications kept until closed.
2. **Buttons and attention** (built): system buttons where they work, bounce and flash, Inbox's badge through outbound with Windows' overlay.
3. **Start work from the notification** (built): `playbooks.runOffered`, its result notice with Undo for the whole run (`app.undoSince`), the run dialog when there's a status to pick, Log work and move when a move asks.

## Tests

- Unit: `planNotice` for each window state, `when`, quiet hours and attention (`shared/__tests__/notices.test.ts`); `notify.post` showing, holding, buttons and refusals (`main/features/__tests__/notices.test.ts`); `needsPick`, `offByDefault`, `runSummary`; `playbooks.runOffered`; `app.undoSince` (`main/__tests__/flows/undo-since.test.ts`).
- e2e (`RELAY_DEMO`, outbound recorded; `inFront` sets whether Relay counts as focused, `cutBranch` makes a branch in the demo's repository): `e2e/flows/notifications.spec.ts` (a new branch is only its dialog in front, notifies and bounces away, its dialog waiting; Run Start work moves NW-121 and starts its timer, Undo takes the run back; Inbox's badge follows its count); `e2e/flows/jira-notifications.spec.ts` (a move that wants a worklog: the run says so, Log work and move opens its dialog).

## Later

- **Playbook steps from plugins**: what a team's workflow needs per step beyond what routes know. Next, after this.

## Out of scope

`relay://` links; clicks while Relay is closed (Windows' COM activator); a page of past notifications.
