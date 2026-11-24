# Incremental sync

Status: Built, not yet tried on a real site.

Ask Jira for what changed, not for everything again. The background sync keeps its cache rule (Sync every, ⌘R bypasses it, docs/data-layer.md › The cache rule) and needs no server, so it works with both sign-ins.

## What a sync asked before

- **Inbox** looks like it reads what changed, and doesn't: `jqlDate` takes 24 hours off every date (`JQL_MARGIN`, because a quoted JQL date is in the Jira profile's time zone). Each sync reads every involved issue updated in the last day with its changelog and comments, one more request per long thread among them, and the mentions and linked issues of the same day. Activity (`fetchOwnActivity`) does the same.
- **The involved set's keys** (`fetchInvolvedKeys`) are read whole each sync, a request per 100, to see what was unwatched or left.
- **My work, Triage and Epics** are read whole each sync: a request per 100, up to 1,000, 500 and 200 issues.

Seen in two launch logs of 22 Nov 2026: Inbox 3 and 7 requests, My work 1, Triage 2, Epics 2.

## What it saves

Measured: an hour at Sync every 5 minutes (10 syncs, one the full pass) on the real code of `main`, of phase 1 and of all three, with Jira faked.

| Site                    | Requests before | Phase 1 | All three | Saved | Points before | All three |
| ----------------------- | --------------- | ------- | --------- | ----- | ------------- | --------- |
| Small                   | 90              | 72      | 36        | 60%   | 2,990         | 434       |
| Small, no long threads  | 70              | 70      | 34        | 51%   | 2,970         | 432       |
| Medium                  | 180             | 108     | 45        | 75%   | 7,180         | 1,105     |
| Medium, no long threads | 100             | 100     | 37        | 63%   | 7,100         | 1,097     |
| Large                   | 360             | 180     | 63        | 82%   | 13,780        | 2,017     |
| Large, no long threads  | 160             | 160     | 43        | 73%   | 13,580        | 1,997     |

- The sites are assumed, not measured (My work / involved / updated in a day / long threads / Triage / Epics / changes each sync): small 30/120/15/2/80/40/2, medium 60/250/40/8/250/90/8, large 120/450/90/20/500/180/20.
- Not counted: versions, statuses, worklogs, Activity, open pages' own lists. The Releases page open is a search per release each sync (7 releases: 70 an hour), untouched here.
- Sync every 15 saves less, 30 about half as much, an hour nothing: every sync is then the full pass.
- Main's own work per sync is no heavier (the lists' shared search adds 30 ms of waiting, not work).

Browser sign-in gains most. Jira charges an OAuth app a point per request and per issue it returns, from [65,000 an hour shared by all its users](https://developer.atlassian.com/cloud/jira/platform/rate-limiting/). By that rule the medium site was about 7,200 points an hour per user (9 users filled the app's hour) and is about 1,100 (58 users). API tokens only have burst limits.

## Rules for every phase

- When Jira is asked doesn't change: no new timer, nothing inside the window, no `force` from anything automatic.
- **The hourly full pass** is the first due sync an hour after the last one, never a timer of its own. It is today's read, unchanged. ⌘R, Refresh Everything, a first sync, a cursor older than an hour (sleep, offline) and anything that changes what a list means (projects, Keep history for, extra fields, Clear data, the account) are full passes too.
- A cursor is when the request **began**, and moves only once what it read is stored: not on a failure, a rate limit, a pause or a reset.
- Each search looks 15 minutes before its cursor: Jira's search [can lag by minutes](https://developer.atlassian.com/cloud/jira/platform/search-and-reconcile/), and clocks differ. Reading an issue twice changes nothing.
- What's pending in the outbox goes back over what's read, as today.
- Nothing changed: no row written.

## Phase 1: Inbox and Activity ask for exactly what changed (built)

- `updated >= 1795348800000`: unquoted, JQL reads [milliseconds since 1970](https://support.atlassian.com/jira-software-cloud/docs/jql-fields/), so the time zone and the day's margin go. First step: check it on the real site against the quoted form. If Jira refuses it, format the date in the profile's time zone (`/myself` `timeZone`) with an hour's margin.
- `updatedBy` takes [whole days only](https://support.atlassian.com/jira-software-cloud/docs/jql-functions/) (`"yyyy/MM/dd"`, `"-1d"`), and `fetchOwnActivity` sends it a time as well. First see whether Jira refuses that today (`[jira] updatedBy refused`: Activity then silently sees only watched and reported issues) and send a day either way. A change of the user's bumps `updated`, so between full passes the whole search is narrowed by it.
- The hourly pass keeps the 24 hours and counts events since the last full pass, so what search showed late still arrives. `inbox.unknownIds` already keeps it from notifying twice.
- **Trap, linked issues:** their changes are found through the involved issues the search returned. With a narrow search, a blocker closing would go unseen unless the blocked issue changed too. Their keys come from the stored issues the last full pass found and those read since instead (a day in UTC wouldn't be the same set: the quoted day moves with the profile's zone), and a deleted one mustn't fail Inbox.
- **Test yourself:** a comment, a mention, an assignment and a blocker closing each reach Inbox within a sync, once; the `[jira] inbox` log line drops.

## Phase 2: the involved set's keys hourly (built)

- `fetchInvolvedKeys` runs on the full pass only. Assigning, unassigning and commenting still come through the changed search (`assignee CHANGED FROM`).
- **What you'd notice:** watching or unwatching an issue in Jira shows in Relay up to an hour later, or at ⌘R (neither changes the issue's `updated`).
- **Test yourself:** watch an issue in Jira, press ⌘R, it's there; unwatch, ⌘R, it's gone.

## Phase 3: one search for My work, Triage and Epics (built)

- The three topics stay. Due together, they share one search (gathered as `topics/epics.ts` does): `(project in (…) OR assignee = currentUser() OR assignee CHANGED FROM currentUser() AFTER -1d) AND updated >= <cursor>`. More than three pages: that sync is a full pass.
- Membership is a pure function in `src/shared/list-membership.ts`, beside the JQL it mirrors:
  - My work: assigned to the user, open or updated within Keep history for.
  - Triage: in the projects, no assignee, no parent, not an epic, not done.
  - Epics: in the projects, an epic, not done. An epic is told by its type's id as the last full pass read it, since type names are translated.
- Issues match by id, so a move to another project replaces the old key. One repository method upserts what changed and sets the list's order and cap. A capped list that loses an issue is refilled on the full pass.
- **Trap, copies inside other issues:** an issue carries its links' statuses and its parent's summary, and none of that changes its `updated`. A changed issue is written into the copies others hold of it (`sync/issue-copies.ts`, no request), or "Blocked by" would be an hour out of date.
- **What you'd notice:** deleted issues, lost permissions, a status moved to another category and renamed versions, sprints, components or people show up to an hour later, or at ⌘R; so does a translated epic type Relay hasn't seen.
- **Test yourself:** in Jira assign, unassign, close and reopen an issue, give a Triage one an epic, rename an epic, close a blocker; each shows within a sync.

## Tests

- Phase 1: on a faked Jira with a clock, a narrow sync finds what today's finds (each event type, linked issues included); late-indexed issues arrive on the full pass; no event twice; profiles in other time zones.
- Phase 2: keys asked once an hour and on a manual refresh; nothing dropped in between.
- Phase 3: the parity test. Over seeded random edits, the lists kept incrementally equal a full read after every sync, but for the delays named above. Also: caps, a moved key, pending writes, a failure leaving the cursor.
- All: an hour's budget per phase (phase 1's in `incremental-inbox.test.ts`, which has Inbox composed); `cache-rule`, `everything-cached` and `jira-callers` stay green (`jira-callers` names the one new search).
- The existing e2e flows before each commit; demo mode can't reach Jira, so the steps under Test yourself are done on the real site.

## As built

- All three on branch `incremental-sync` at once, to be tested together on the real site. No migration, no setting, no new UI; `main` reads the new cursors as a first or plain sync, so switching back is safe.
- Not yet tried on the real site: milliseconds, the shared search, and whether `updatedBy` was being refused. Each refusal falls back to reading as before (`exact times refused`, `search of what changed refused`, `updatedBy refused` in the log).
- Bugs found on the way, fixed: a mention written into a description was told again as the reporter's, dated at creation; a sync's window started when the last ended, so a slow one skipped what happened meanwhile; things from before an issue's first mention came into Inbox.
- Replayed against `main`, 120 random days of 90 syncs (50 issues of the user's and others', 8 with long threads, four time zones): no real event lost; none later, but one linked move in the days with 16-56 minutes of search lag; what that lag lost now arrives (some 280 events); a few more linked moves told (32 in about 7,900); an out-of-date Blocked by went from 1,068 sightings to 2 in the days without lag.

## Not in it

- Push (webhooks through a Worker): weigh again afterwards, if a sync every 5 or 6 minutes is still too slow.
- Open pages' own lists (project, epic, release) and the versions.
- The background dropping the Releases page and past worklog weeks after a sleep: a bug of its own.
