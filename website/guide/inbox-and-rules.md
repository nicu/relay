---
title: Inbox and rules
description: How Relay decides what reaches your Inbox, and how to change it with rules.
sidebar_position: 3
---

Inbox exists to hide what doesn't need you. Every change from Jira, every issue's state and every workday is checked against your **rules**, and only what a rule sends to Inbox shows in the list. Everything else is hidden: kept, and visible in the issue's activity, but never in the list or the badge.

Relay comes with rules that cover the usual cases (mentions, assignments, reviews you're asked for). You can turn them off, change them, or add your own on the Rules page.

## Working through Inbox

- Open an item to see what changed, with the issue beside it.
- Mark it read, snooze it until later, or clear it when you're done.
- Act on the issue right there: move it, reply, assign it. Each change can be undone with ⌘Z.

## What a rule says

A rule reads like a sentence: **when** something happens, **if** the issue is a certain way, **then** do something.

- **When**: a change arrives (a comment, a status change, a mention), an issue is in a certain state (waiting on you for two days), or a workday is a certain way (time not logged).
- **If**: conditions on the issue or the change: project, status, who did it, what field changed.
- **Then**: send it to Inbox, hide it, notify you, snooze it, ask the Assistant, or change the issue in Jira (move it, comment, set a field, add it to a release). A rule that changes Jira can ask you first: its change waits in Inbox until you approve it.

Rules run on your computer, the same way every time, and need no model. Before you save a rule, its preview shows what it would have done with what's already stored.

## Changing your mind

Changed rules apply to what arrives from then on. To apply them to what's already stored, save with "Re-check" or run **Re-check Inbox** from ⌘K.
