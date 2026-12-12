# Guide clips

How to make a clip for the Guide (the docs site in `website/`) and the tutorial section that shows it. You're given a feature name; you end with a clip script in `e2e/guides/*.clip.ts` and a section of a page in `website/guide/`.

The order is fixed:

1. **Become a user** of the feature: find out how it really works.
2. **Write the caption script** and get the user's OK. No code before that.
3. **Write the clip and the page.**
4. The user records it.

The rules for a good clip (a small story, captions for strangers) are in [plans/docs-tutorials.md](plans/docs-tutorials.md) › Decisions. This doc says how to follow them.

## 1. Become a user

You can't guess how Relay works. Every caption, click and value in a clip comes from the code, the app's own words or the demo. Work through these steps and write down what you find; it becomes the script.

### 1.1 The feature's commands

- Search `src/shared/commands.ts` and `src/shared/features/<area>/` (`operations.ts`, `views.ts`, …) for the feature's commands. Note each one's `title`, its `palette` (`keywords`, `appliesTo`) and its `keys`.
- Check `docs/reference/commands.md` (generated) for the default shortcut and the title as the palette shows it.
- A shortcut not in `keys` or the reference doesn't exist. The palette title is what ⌘K shows, so a caption that says "type …" must use words from the title or its `keywords`.

### 1.2 The words the user sees

Captions use the app's exact words. Find them where they're drawn:

- Menu rows, button titles and `title=` hover text, in `src/renderer/containers/` and `src/renderer/presenters/`.
- Toasts: the text the command returns, or a `toast(…)` call. The e2e flow usually checks it (`toHaveText('Moved NW-118 to Done')`).
- Empty states, group headers ("No release"), page titles, and the names in View options (Group by › Release).
- The glossary in [copy.md](copy.md): "fix version", not "Release", for the Jira field; "side panel", "issue draft".

### 1.3 What the feature is for

- The area's doc: `docs/*.md` (for example [rules.md](rules.md), [epic-page.md](epic-page.md)) and its plan in `docs/plans/`.
- The Guide's existing page in `website/guide/`. Your clip must agree with it, or you fix the page.
- The e2e flow in `e2e/flows/*.spec.ts` (for example `release-page.spec.ts`). It has the real steps in order, the test ids and the assertions. Most clip steps are a flow's steps at a person's pace.
- The persona's row in [plans/docs-tutorials.md](plans/docs-tutorials.md) › Personas, and the feature's line in its Inventory.

Then answer **why someone would do this**. What does the persona want at that moment, and what would they do without the feature? If you can't say it in one sentence, read more before writing.

### 1.4 What the demo allows

A scenario uses only what's seeded, by its real keys and names. Read `src/main/demo/seed.ts`:

- People: Alex Morgan (the demo's "me", `DEMO_ME_ID`), Priya Nair, Tom Becker, Sam Okafor. Alex, Priya and Tom have pictures (`assets/demo-avatars/`, placed in the avatar cache at launch by `demo/avatars.ts`); Sam draws initials.
- Projects (NW, SHIP), epics, issues with their keys, summaries, statuses, assignees and fix versions, versions (`VERSION_IDS`: 4.1, 4.2, 4.3, v4.2.0), worklogs, day plans, commits and Development.
- The clock: every run is at `NOW` in `e2e/guides/shots.ts`, so "due in 4 working days" is fixed. Count from it.

Write down the keys and values you'll use, with the line in `seed.ts` where each one is. If the story needs something the demo lacks, change the story, or ask the user before changing the seed (it moves screenshots and tests).

### 1.5 Check every interaction

For each step you plan, find the code that makes it work, in that place:

- The test id you'll click, and where it's drawn. Many things are drawn in several places, and they act differently in each.
- What a click opens (a menu, a page, a dialog) and the ids of its rows (`menu-item-<id>`).
- Whether the step is possible on that page: a filter, a grouping, a key, a chip that opens something.

- What the page does with the demo's data. A grouping or sort follows the page's own rules, so check that the group you'll ring really appears.

Found in earlier clips:

- The fix version chip opens the release on an epic page's header. On an issue it doesn't, so the script can't click it there.
- A release's page keeps **Still open** above every other group. Grouped by Assignee, Alex's open issues stayed in Still open, there was no "Alex Morgan" group, and the clip failed when it was recorded. The page's assignee filter (⌥M, only mine) was the way.

When the flow in `e2e/flows/` already does the step, copy its locators. The recording is the final check: if a step fails, find out why in the code, then fix the script and the page.

### 1.6 The story

- **Persona**: from Personas (Dana, Theo, Priya, Sam, Alex), the one whose work this is. In the demo, the person using the app is Alex Morgan. A persona other than Alex is "me" in the story, but the screen will show Alex Morgan's name, so don't make a clip about whose name is shown.
- **Goal**: the persona's question or task, in their words ("Which of my issues ship in 4.2?").
- **The real reason**: the use case people actually have, which may not be the obvious one. Timers aren't about starting two by hand; they matter because each agent working on an issue gets its own timer, so you see the time spent on each.
- **The shortest real story**: start where the persona would be (My work, an issue), take the fewest steps to the answer, and end on the result on screen and what it means.
- **Show it used, not only set up**: a tutorial about invoices shows the invoice, readable; one about worklogs on a calendar shows the calendar, not only its settings.
- **Show the result everywhere it changes**: a move on a board also changes the issue's fix version in the peek; ring both, and both again after ⌘Z.
- One clip per idea, 15–40 s. A tutorial is a few clips about one persona's day or week.

### Mistakes to avoid

- A UI you haven't seen in the code: a button, filter, menu row or chip that isn't there, or that doesn't act there.
- A shortcut that isn't in `keys`, or a palette search word not in the title or `keywords`.
- A value the demo doesn't have: a key, person, version, status or date.
- Words that aren't the app's ("Release" for the Jira field, "ticket", "dismiss").
- A feature tour: the clip lists labels instead of answering one question.
- Showing setup that isn't the point (setting a grouping before the clip about finishing an issue).

## 2. The caption script

Write the script as a few lines per clip: each caption, and under it what the hand does and what's ringed or flashed. Show it to the user and wait for their OK. Then write code. Each change they ask for goes back to step 1 if it touches what the app can do.

Caption rules (the full list is in [plans/docs-tutorials.md](plans/docs-tutorials.md) › Decisions):

- A caption is both the subtitle and the voice-over: the clip's MP4 says it aloud. Write it to be heard: a full sentence, about 10–16 words, with no colons as shorthand.
- Write for a stranger who never opened Relay. Name things ("the 4.2 group", "the panel on the right"), never just "it", "this" or "here". Explain a Relay word the first time a clip uses it ("a peek opens the issue in the side panel").
- Give the shortcut after the words, as a tip: "Press S to change its status."
- Use no gendered pronouns for a persona the docs don't give pronouns to: say their name ("Alex's issues").
- Mark what a caption names as it's said: `clip.spotlight` rings the one main thing, and `clip.caption(text, { flash, label })` or `clip.flash` outlines anything else it names.
- The first captions give the context a stranger needs: who, what they're doing, how and why. A clip that starts on a click with no context is wrong. The last caption is the takeaway.
- Each clip stands alone: it never starts with "Or…" or "Again…".
- Say keys as symbols (⌘Z, ⌥M, ↵); the voice reads them as "Command Z".

## 3. The clip

### Writing it

A clip is a Playwright test in `e2e/guides/<area>.clip.ts`, using `test` and `expect` from `e2e/guides/clips.ts`. Read that file's comments. Open with a comment naming the persona, the tutorial page, and the demo values used.

Before `clip.record`, set up what the clip doesn't show:

- `ready(page)` waits for the app; `show(page, 'myWork')` opens a page (both from `e2e/helpers.ts`).
- `run(page, 'issues.setDisplay', { view, change: { grouping } })` sets a view's grouping without showing it. Any command can be run this way.
- Wait for toasts to go (`expect(toast(page)).toHaveCount(0)`) so the clip starts clean.
- Only show a change on screen when the clip is about that change.

Inside `clip.record('<area>/<what>', async () => { … })` (the name is the file under `website/static/clips/`):

| Call                                    | Does                                                                              |
| --------------------------------------- | --------------------------------------------------------------------------------- |
| `clip.caption(text, { flash, label })`  | Shows and speaks a line, and waits until it's read and heard; `null` hides it.    |
| `clip.spotlight(locator)`               | Rings one thing and dims the rest (scrolled into view); `null` removes it.        |
| `clip.flash(locators, { label, hold })` | An amber outline that pulses and fades; `hold` keeps it until `clip.flash(null)`. |
| `clip.click(locator)`                   | The drawn pointer glides there, then clicks.                                      |
| `clip.point(locator)`                   | Glides there without clicking (shows a hover).                                    |
| `clip.keys('Mod+K')`                    | Presses keys and shows them in the key hint; `Mod` is ⌘ or Ctrl.                  |
| `clip.type(text)`                       | Types a key at a time.                                                            |
| `clip.drag(source, to)`                 | Drags as a hand does.                                                             |
| `clip.beat(ms)`                         | A pause to read what changed.                                                     |

Between steps, `expect` what should be on screen before the next caption names it (`await expect(group(page, '4.2')).toBeVisible()`).

What `clips.ts` does for you, so the script doesn't:

- Pacing: a pause before a clip starts and after it ends, a person's hover and key speed, and captions held until spoken (`spokenCaption` reads ⌘K as "Command K").
- The caption moves to the top while at the foot it would cover the ring, a flash, a menu, popover, dialog or toast.
- Recording: Chromium's screencast over CDP, made into `<name>.mp4` (with the voice) and a still of the last frame, `<name>.jpg`, by ffmpeg.
- A step that fails throws: that clip isn't written, and its old file stays.

### The page

Each tutorial is a page in `website/guide/<area>-tutorial.mdx`, added to `website/sidebars.ts` beside its feature page. It has the four parts **Setup → Everyday → Little-known → Edge cases**. In Everyday, each step has a heading, a sentence or two that name what it uses, then:

```mdx
<Clip
  name="releases/dev-add"
  alt="What happens on screen, step by step, with the keys and values shown."
  caption="One or two sentences: who does what, and what comes of it."
/>
```

`alt` describes the whole clip for someone who can't see it. On the site, `Clip` (`website/src/components/Clip.tsx`) has the browser's controls, plays once when scrolled to (muted until the reader turns the sound on), stops on its last frame, and is labelled as a video with its length.

Add or update the feature's line in [plans/docs-tutorials.md](plans/docs-tutorials.md) › Inventory.

## 4. Recording and publishing

The user runs these; don't run them unasked.

```bash
npm run docs:build-app
```

```bash
npm run docs:clips -- e2e/guides/releases-dev.clip.ts
```

```bash
npm run docs:deploy
```

- `docs:build-app` packages the app and copies it to `.vite-guide/`, which the clips run.
- `docs:clips` records the clips in the given file (`-g "<test name>"` for one). The voice is Siri Voice 2 on macOS (`RELAY_GUIDE_VOICE`, `off` for none).
- Clips are not in git (`website/static/clips/` is gitignored). `docs:deploy` publishes them from this computer and refuses while a `<Clip>` on any page is missing its files ([updates.md](updates.md) › The docs site).

## A worked example: release week, developer side

`e2e/guides/releases-dev.clip.ts` and `website/guide/releases-dev-tutorial.mdx`. Alex, a developer, during the week 4.2 ships.

From the seed first: Alex has three issues in 4.2 (NW-112 in review, NW-118 and NW-204 in progress) and a bug in no release, NW-221. Moving work to the next release was left out on purpose: that's Priya's decision, and [her tutorial](../website/guide/releases-tutorial.mdx) shows it.

The script the user agreed:

1. **Am I in this release?** In My work, NW-118 shows a 4.2 chip. Alex clicks it and 4.2's page opens, due Friday. Readiness, filtered to Alex's issues, shows what's on Alex.
2. **A fix that has to go in.** Alex selects NW-221 and adds it to 4.2; it joins 4.2's page as Not started.
3. **Done counts.** On the release page, Alex sets NW-118 to Done with S, and the count goes up.
4. **Your line in the notes.** Alex opens Notes and rewords NW-118's line ("Price list error states") for users.

What checking the code changed, reported back to the user with the finished clips:

- **Clip 1.** The 4.2 chip opens a release only on an epic page's header, not on an issue. My work's View › Group by › Release does the job better: a 4.2 group with Alex's three issues, a header saying when it's due and how many working days are left, a **No release** group, and an arrow on the header (`group-header-open`) that opens 4.2's page.
- **Clip 2.** "Add to release" needs a release page. From My work, the command is **Change fix version…** (`issues.changeFixVersions`); "fix version" is in its title, so typing it in ⌘K finds it. It opens a checklist of versions (`menu-item-4-2`).
- **Clip 3.** First written with 4.2's page grouped by Assignee. Recording it failed: the page keeps Still open above every other group, so there was no "Alex Morgan" group. The fix was the page's own filter: select NW-118, ⌥M for only Alex's issues ("3 of 7 issues"), S, Done, and the summary goes from two done to three.
- **Clip 4.** As agreed. Notes is a toolbar button (`button-releases-show-notes`); Enter edits a line, and an edited line is marked (`data-edited`).
- Captions say "Alex", never "he" or "she": the docs don't say which.
