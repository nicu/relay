---
title: Concepts
description: 'The ideas Relay is built on, and a plugin builds on too: headless first, commands, queries and mutations, stores, topics and rules.'
sidebar_position: 2
---

## Everything runs without a window

Every feature in Relay works without its interface. A click, a shortcut, a menu item, a rule, an AI app through MCP, and later a plugin, all run the same thing the same way. The window is one client among others: it shows results and asks you to choose when something needs choosing.

For a plugin, that means you can do anything Relay does, without drawing anything.

## Commands

Every action is a **command** with a name, such as `issue.move` or `inbox.markRead`. Commands take plain parameters and return a result. Whatever triggers an action runs its command by name; nothing calls a feature directly.

A command that needs a decision returns it rather than asking: moving an issue to a status whose screen needs fields returns what's missing, and the window opens a dialog for it.

## Queries and mutations

Data is read through **queries** and changed through **mutations**, both by name.

- Queries read your stored data and return at once, offline too. Each says which **topics** it depends on, so it's read again when one of them changes.
- Mutations apply locally first, are recorded as one undo step, and queue the change for Jira. If Jira refuses, the change is marked and can be retried or discarded.

## Stores and topics

- A **store** is live, app-wide state with a name (the connection, the sync status, your preferences). Any window or plugin can read it and watch it change; it changes only through commands.
- A **topic** names a piece of data ("this issue", "My work's list", "this week's worklogs"). When data changes, Relay announces its topics, and everything that depends on them refreshes.

## Rules

Rules are data, checked by one engine that runs on your computer and always gives the same answer. Every rule can be run as a dry run first, which says what it would do and why, without doing it.

## Offline first

Your data lives on your computer, and Jira is synced in the background. Reads never wait for the network, and changes made offline reach Jira in order when you're back online. A plugin gets the same for free.
