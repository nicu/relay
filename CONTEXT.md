# JiraAssistant

A desktop companion for Jira that keeps a local copy of the issues you're involved in and decides, through your rules, which of their changes need you.

## Language

**Issue**:
A Jira work item the user is involved in (assignee, reporter or watcher), with its current state.
_Avoid_: ticket

**Event**:
One change on an issue that came from Jira (a status change, a comment, an @mention, an assignment, a linked issue moving, a field change). Rules decide each event on its own.

**Stop**:
A rule option: when the rule matches an event, the rules below it don't see that event. Other events on the same issue still go through every rule.
_Avoid_: stop for the issue, mute
