# Plans

A plan is how a feature was meant to be built, written before and while building it. What the app does now is in `docs/` (and the code); a plan keeps the why and what's still to come.

Every plan says where it stands on its third line, right under the title:

```markdown
# Feature

Status: Building. Phases 1 and 2 are built; the rest is next.
```

The status is one of four words, then at most a sentence or two:

- **Planned**: agreed or proposed, nothing built yet.
- **Building**: some of it is built (say which), the rest is still to come.
- **Built**: all of it is in the app; anything left is listed under Later.
- **Superseded**: replaced before or after it was built. Say by what, and why, in one line.

A change that builds part of a plan updates its status in the same commit. A superseded plan is kept for its decisions, not deleted; the plan or doc that replaced it is the one to read.
