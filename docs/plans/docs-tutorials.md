# Docs: guided tutorials with video

Status: Phase 1 built (recorder, captions, Timesheet and Inbox clips scripted); recording needs the app to run outside the sandbox.

The Guide has prose for most areas but few pictures and no video. This plan rebuilds it as guided tutorials: every feature from setup to edge cases, each step a one-line caption with a screenshot or a short clip, recorded from the real app by the guide scripts (`e2e/guides/`), as personas doing their actual work.

## Decisions

How to make a clip, from working out the feature as a user to recording it: [clip-spec.md](../clip-spec.md).

- **The feature map is the checklist** (`docs/plans/feature-map.json`, drawn as `feature-map.html` by `node scripts/feature-map.mjs`): every user-visible feature, from the code, the e2e flows and the git history, placed by tier (basic, everyday, power, hidden gem), persona and what the Guide has for it (clip, clip scripted, screenshot, nothing). The inventory below is its first draft.
- **A clip is a small story, not a feature tour** (15–30 s):
  1. It starts where the persona would be (My work, an issue), not on the feature.
  2. The first caption is their question or task: "Is 4.2 going to make it?"
  3. It shows getting there: the click or the shortcut.
  4. Each next caption says what's on screen _and what it means_ ("4.2: due in 7 working days, 2 of 7 done"), and the ring is on exactly that, at the same moment.
  5. One action answers the question, and its result is on screen.
  6. The last caption is the takeaway ("Five still open, a week left: time to decide").
  - One idea per caption, ten words or so. Never a list of labels ("Shipped, current and next").
- **Written for someone who has never opened Relay**: they may be browsing the docs before installing it. Every caption reads as plain speech to a stranger.
  - Name things, never point: "the issue we just picked", "the panel on the right", "this release" — not "it", "this", "here" on their own.
  - Say what a thing is the first time it appears: "A peek opens the issue in a panel on the right, without leaving the board", not "Space peeks at it".
  - Say why it matters to them: "so you can check it without losing your place".
  - Shortcuts come after the words, as a tip: "Press Space to peek at it (open it on the right)", never the shortcut as the subject.
  - Jira words are fine (issue, fix version, epic, sprint); Relay words (peek, Inbox levels, drafts, signals, rules, playbooks, lanes) are explained on first use in each clip.
  - Full sentences, a little longer is fine (up to ~16 words); no telegraphic fragments, no colons as shorthand ("4.2: 7 left").
  - Everything a caption names on screen is marked as it's said. The ring (`clip.spotlight`) is the one main thing. Anything else the line names (a column, the release a card moves to, the value in a panel, a menu, where something came from) gets a flash (`clip.caption(text, { flash, label })` or `clip.flash`): an amber outline that pulses and fades, leaving the ring in place. `hold: true` keeps it until `clip.flash(null)`, for "where it's going" during a move.
  - Bad: "Space peeks at it: fix version 4.2". Good: "Press Space to open the issue beside the board. Its fix version, 4.2, is the release it's planned for."
- **Each clip stands alone**: it plays on its own, on any page, so its first caption never leans on another clip (no "Or…", "Again…"), and says what's on screen once it's there.
- **Clips explain themselves without sound**: a caption bar (`clip.caption`) says what's happening in one line, and a ring (`clip.spotlight`) dims all but what to look at. Each caption is also spoken in Siri Voice 2 (`scripts/speak.swift`, `RELAY_GUIDE_VOICE`); the page plays clips muted, with the browser's controls (pause, move through it, sound) and a label saying it's a video and how long. The caption moves out of the way like a subtitle: to the top while at the foot it would cover the ring, a flash, an open menu, popover, dialog or toast, and back once the foot is clear.

- **Every feature page has the same four parts**: Setup → Everyday → Little-known → Edge cases. One caption line per step, then its 📷 shot or 🎬 clip. No paragraph longer than two sentences.
- **Clips are guide-script recordings** (Playwright `recordVideo`, `clip()` in `e2e/guides/shots.ts`): MP4 with the captions spoken, played once, 5–40 s, in the recording system's theme (light or dark, as System Settings says). A drawn cursor and a key-hint overlay (demo only) show what the hand does. Animations stay on and actions are paced like a person's.
- **One persona tour per persona** (2–3 min), stitched from the same recordings.
- **The inventory below is the checklist**: a feature is documented when every bullet has its caption and media.

## Personas

| Persona                    | Who                        | Tours                                                                       |
| -------------------------- | -------------------------- | --------------------------------------------------------------------------- |
| **Dana, freelancer**       | Bills hours to two clients | Timesheet, drafts, timers, invoice, work report, calendar days off          |
| **Theo, tech lead**        | Lives in git and reviews   | Repos, signals, Assistant, Open in…, agents, skills, playbooks, standup     |
| **Priya, product manager** | Runs epics and releases    | Projects, epics, releases, notes, bulk updates, triage, decisions, timeline |
| **Sam, tester**            | Must not miss what matters | Inbox, rules, snooze, notifications, menu bar, offline, testing handovers   |
| **Alex, power user**       | Keyboard only              | Tabs, ⌘P/⌘K, palette, shortcuts, views, search operators, MCP, plugins      |

## Inventory

Legend: 🎬 clip · 📷 shot.

### Getting started (all)

- Setup: install, connect with OAuth 🎬, or with an API token 📷; first sync; the setup steps (projects, working days, repos) 🎬.
- Everyday: the window's layout (sidebar, tabs, side panel, peek) 📷.
- Little-known: second Jira account and switching 🎬; Run setup… again; Reconnect.
- Edge: a refused sign-in or token, cancelling, Back.

### Tabs (Alex)

- Everyday: open in new tab (⌘⌥↵, middle-click) 🎬; next/previous (⌘⇧] / ⌘⇧[); ⌘T new tab; back/forward within a tab (⌘[ / ⌘]).
- Pin / unpin (⌘⌥P) 🎬; drag to reorder 🎬; close (⌘W), close others, close all 🎬.
- Reopen closed (⌘⇧T, more than once) 🎬; Recently viewed (⌘⇧H) 📷.
- Little-known: tabs come back after a restart; rename an issue tab; Forget issue tabs.
- Edge: closing the last tab; pinned tabs and Close all; a tab whose issue was deleted.

### Navigation and finding (Alex)

- ⌘P go to issue 🎬; ⌘K search or run any command 🎬; ⌘⇧K Search page with operators 🎬.
- Search from anywhere (global shortcut) 🎬; Search Jira with JQL; look up an issue that isn't local.
- Find in page (⌘F, ⌘G); sidebar show/hide (⌘\\) and close completely; side panel (⌘I); peek (Space) 🎬.
- Little-known: search history and clearing it; search operators reference; "Search Jira for this query".
- Edge: offline search (local only); an issue not yet fetched.

### Issue lists and views (all)

- List / board / timeline / calendar (⌘⌥L/B/T) 🎬; View options: group, sort, reverse (⌘⇧O), fields 📷.
- Filter (⌘⇧F), clear filters 🎬; fold groups; select with X, range, Escape 🎬.
- Board: drag between columns 🎬 (move asks for required fields 📷).
- Timeline: zoom in/out/fit, today 🎬. Calendar: drag a due date 🎬, calendar by, calendar events.
- Little-known: last-used view sticks per page; "Only my worklogs".
- Edge: a move that needs fields; a column with no transition.

### The issue page (all)

- Read: description, comments and activity (⌘⌥O reverse order) 📷, attachments, viewer, copy image.
- Edit inline: status S, assignee A, assign to me I, priority P, labels L, epic ⌥E, sprint, points, dates, fix versions, reporter 🎬.
- Comment, reply (⌥R), edit, delete, attach file 🎬; edit description; rename.
- Links: link to issue (⌘L), blocked by (⌥B), web links, link an issue that mentions it 🎬.
- Copy key / link / branch name; open in browser (⌘↵); More fields….
- Little-known: due a day earlier/later; Record as decision…; Notify me when…; Hide changes like this….
- Edge: a field Jira refuses; editing offline.

### New issue and drafts (Priya)

- New issue (⌘N) with options 🎬; drafts saved before publishing; publish / publish and open 🎬; discard.
- Little-known: draft keys; drafts made by the Assistant or MCP.
- Edge: publish refused; publishing offline.

### Bulk updates (Priya)

- Select many → change field, assign, move, labels/fix versions 🎬; undo it all (⌘Z) 🎬.
- Edge: some issues refuse; mixed projects.

### Inbox (Sam)

- Everyday: read/unread U, done E, not mine ⌥N, comment ⌥C 🎬; snooze H and bring back 🎬; show snoozed.
- Mark all read (⌥⇧U), mark unread from here, clear read (⌘⌥⌫), clear all.
- View options 📷; Show in Inbox from anywhere.
- Little-known: Inbox shows only what rules send; Re-check Inbox.

### Rules (Sam)

- Setup: the default rules 📷; new rule ⌘N 🎬; conditions and actions 📷.
- Everyday: turn on/off (Space) 🎬; Preview / dry run 🎬; What saving changes; drag to reorder 🎬.
- From the app: "Hide changes like this…" from an event 🎬; "Notify me when…" on an issue 🎬.
- Rules that ask: approve / dismiss the rule's change 🎬.
- Little-known: run after sync; duplicate ⌘D; export / import; restore saved; draft a rule with the Assistant.
- Edge: a rule that would hide everything (preview); conflicting rules; testing instructions field.

### Testing a handover (Sam)

- What's ready to test: a release by Readiness, In review or QA 🎬; pass with a comment, then Done 🎬.
- Send back: comment the steps, attach a screenshot (⇧⌘U), back to In Progress 🎬; file the bug found, linked (⌘N, ⌘L) 🎬.
- Little-known: a browser recording from the extension, attached from Captures 🎬.

### Notifications and menu bar (Sam)

- Desktop notifications from rules 📷; menu bar / tray 📷; quick actions and editing them 🎬.

### My work, Standup, Triage, Handover (Theo, Priya)

- My work views 📷; Standup: show, copy (⌘⇧S), the issue's signals 🎬.
- Triage: suggestions, accept assignee/epic/all, dismiss 🎬.
- Handover: copy 📷.

### Time tracking (Dana) — pilot

- Setup: working days, calendar feed, days off 🎬; repositories and commit emails 🎬.
- Drafts: Create timesheet drafts (⌘⌥G) 🎬; why a draft is there (signals) 📷.
- Adjust: drag to move / resize 🎬; edit draft…; pin / unpin; auto-fit 🎬.
- Accept one (⌥A), accept all (⌥⇧A), discard 🎬; undo.
- Timesheet: day / week / month (⌘⌥E/W/M), today, previous/next 🎬; log time by hand (⌘⇧L) 🎬; edit / delete worklog.
- Timers: start, stop, switch, adjust, add time 🎬.
- Little-known: drafts go out of date; only my worklogs; Activity page.
- Edge: a day already full; a refused worklog; a day off with signals.

### Invoice and work report (Dana)

- Turn on the Invoice plugin 🎬; make an invoice (period, client, rate) 🎬; both open in Relay's viewer; Make work report 🎬.
- Edge: no worklogs in the period; plugin access level.

### Git repositories (Theo)

- Add repository…, change folder, check repositories 🎬.
- What you get: commit/branch signals for drafts, Activity, standup, the Assistant reading the branch 📷.
- Playbooks offered on a new branch or a merge 🎬.
- Edge: a moved folder; commits under another email.

### Projects, epics, releases (Priya)

- Projects: pin / hide / show 🎬. Epic page: progress, filter by person (⌘⌥F), only mine (⌥M), epics at risk 🎬.
- Releases: add to release, move to next, reopen, release notes (edit, copy) 🎬; readiness 📷.
- Decisions: record, edit, remove 🎬.

### Releases, developer side (Alex)

- My work grouped by Release, a release's page from its group 🎬; a fix version added from ⌘K 🎬; done on the release's page, only mine (⌥M) 🎬; a line of the notes reworded 🎬.

### Assistant and agents (Theo)

- Setup: model endpoint or API key, test, warm up 🎬; link repositories.
- Everyday: ⌘J beside an issue 🎬; ask, stop (⌘.), regenerate; reply draft → apply / edit / discard 🎬; post as comment.
- Generate a field; propose changes → review (⌘⌥A) → apply 🎬; history; new chat.
- Open in another app (Claude Code, Codex, ChatGPT) 🎬; note a handoff.
- Skills: run, edit, export/import, restore defaults 🎬.
- Edge: no model; repo question (which repo, skip, answer without code).

### Playbooks (Theo)

- New, edit, triggers (new branch, merge), run, plan, export/import 🎬.

### Browser extension and captures (Theo)

- Connect Chrome extension; allow / forget a site; screenshot / record a tab 🎬.
- Captures page: open, copy, attach to issue, delete 🎬.

### Offline and sync (Sam)

- Work offline 🎬; changes not in Jira… (outbox) 📷; send now, retry, discard, keep mine 🎬.
- Fetch everything for offline; cache attachments; refresh (⌘R) and refresh all.
- Edge: a conflict; a refused change in Errors.

### MCP and access (Alex)

- Turn server on, add client, copy config, levels off/read/read-write 🎬; trusted sites.
- Example prompts run against the demo 📷.

### Plugins (Alex, Dana)

- Turn on, set access, settings, restart, open folder 🎬.

### Settings (all)

- Sidebar and search 🎬; theme; keyboard shortcut editor 🎬; reset; clear data / download again / sign out.

### Diagnostics (all)

- Errors: retry, discard, copy, restart plugin 📷; Activity; logs and database file; Report an issue…; updates.

## Phases

1. Video pipeline (`clip()`, cursor, key hints, MP4) and the Timesheet pilot. You review the look.
2. Restructure the Guide to the four-part template; one area per step, in persona order (Dana, Sam, Alex, Priya, Theo).
3. Persona tours on the overview page.
