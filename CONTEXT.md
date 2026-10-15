# JiraAssistant

A desktop companion for Jira that keeps a local copy of the issues you're involved in and decides, through your rules, which of their changes need you.

## Language

**Issue**:
A Jira work item the user is involved in (assignee, reporter or watcher), with its current state.
_Avoid_: ticket

**Role**:
What the user is on an issue: assignee, reporter or watcher. Rules narrow by it with _My role_.

**Involved**:
Issues where the user has any role, open or done within _Keep history for_. What rules look at. Not what Needs me shows.
_Avoid_: mine, my issues

**My work**:
Issues assigned to the user, open or done within _Keep history for_. A list to work from; it never decides Needs me.
_Avoid_: assigned (in UI text), my issues

**Needs me**:
What rules sent there from the involved issues, events and workdays. An item leaves only when the user clears it (Done, Not mine) or a rule does (by default, the user's own change on the issue); it never expires. Pending MCP requests are the exception: they expire.
_Avoid_: inbox (in UI text), my work

**Keep history for**:
The one window (a setting, in days) for everything kept around: done issues, events, rule history, Searched for, cached images. Never Needs me items.
_Avoid_: retention, event window

**Event**:
One change on an issue that came from Jira (a status change, a comment, an @mention, an assignment, a linked issue moving, a field change). Rules decide each event on its own.

**Stop**:
A rule option: when the rule matches an event, the rules below it don't see that event. Other events on the same issue still go through every rule.
_Avoid_: stop for the issue, mute
