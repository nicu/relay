---
title: Offline and sync
description: Why everything opens at once, what happens to changes made offline, and what to do when Jira refuses one.
sidebar_position: 4
---

Relay keeps your issues on your computer. Everything you open comes from there at once, and Relay refreshes it from Jira in the background.

## Changes reach Jira in the background

When you change an issue (move it, comment, log time), the change shows at once and waits in line to be sent. The title bar shows how many changes are on their way. Offline, they wait, in the order you made them, and go when you're back online.

Every change can be undone with ⌘Z. A change not yet sent is simply taken back; one Jira already has is changed back in Jira.

## When Jira refuses a change

Sometimes Jira says no: a field the project doesn't allow, a move its workflow doesn't have, a permission you lack. The title bar then says a change was refused. Open it to see each one, marked **Not saved**, with what Jira said. You can try again or discard it; discarding puts the issue back as Jira has it.

## When a reply gets lost

If the connection drops after Jira took a change but before Relay heard back, Relay checks with Jira before sending it again, so nothing is made twice.

## Refreshing

Relay refreshes what's shown on its own. ⌘R refreshes the current page now, and **Refresh Everything** in ⌘K reads everything again, for the times you want to be sure.
