# Code diagrams

**Pictures of the code from the code index**: a folder's modules and the imports between them, every route with its handler and types, what a route does step by step across classes and services, the linked repositories and the HTTP calls between them, and the files an epic's commits changed with what they import. Each comes out as a diagram in Relay and as Mermaid text to paste into Jira, Confluence or GitHub.

Nothing is guessed. A diagram is a **view spec** (pure data) drawn over the code graph ([code-index.md](code-index.md)) and product knowledge's links ([product-knowledge.md](product-knowledge.md)) by one pure function; every node is a node of the graph (or a folder, service or host made of them), every edge one or more of its edges, and a line found only by a name is drawn dashed. A model may narrow a diagram, never add to it.

Both indexes are local, so diagrams draw offline. The optional model step works with the Built-in model as well as Claude: some people have no Claude, and everyone is offline sometimes.

Status: **first slice (Nov 11)**: five kinds, Mermaid, a page laid out by ELK, ⌘K › Diagram…, an epic's rail entry, `code_diagram` for MCP and the Assistant.

---

## 1. What it answers

| Question                                           | Kind (`spec.kind`) | Root                                        | Drawn as                                                                                                                                         |
| -------------------------------------------------- | ------------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| How is this repository or folder put together?     | `modules`          | `shop`, `shop/src/orders`, none (all)       | Folders cut `depth` levels below the root, their parent folders as layers, imports between them (counted)                                        |
| What routes are there, and what do they take/give? | `routes`           | a repository, none (all)                    | Each route grouped by service and controller, with its handler, `body T` and `→ T` where the signature says them                                 |
| What happens when this route is called?            | `sequence`         | `GET /api/orders/:id`, a route id, a symbol | A sequence: caller → handler → service → repository → I/O, across services, DI resolved                                                          |
| Which services call which?                         | `services`         | none                                        | Linked repositories, the HTTP calls between them (by route), hosts outside the index                                                             |
| What did this epic touch, and what's around it?    | `epic`             | an issue key (an epic, or any issue)        | The files its (and its issues') commits changed, marked, and what they import or are imported by, `depth` steps                                  |
| How does this work? ("the 3DS handling")           | `topic`            | words naming it: `3ds`, `invoice total`     | The functions and methods named like them, marked, the calls and implementations between them and `depth` steps beyond (0-2, default 1), by file |

Every kind takes `methods` (only edges found these ways: leave out `name-match` for only sure ones), `exclude` (`repo/path` prefixes: tests, generated code) and `overlays` (`issues`, `commits`: on each file or folder, the issues whose commits changed it and its commits of the last 30 days). `modules` and `epic` take `edges` (`imports` by default; `calls`, `implements`, `requests`, `runs` aggregated to the files they're in). `routes` and `services` take `repos`.

---

## 2. The rules

All pure, in `src/shared/code/`, so the code index's reader, MCP, the Assistant's worker, the window and tests draw the same diagram.

- **A spec has one written form** (`normalizeSpec`: fields in order, lists sorted and unique, depth within its kind's range), kept as the page id `diagram:{json}` (`diagramPage`, `specOfPage`), so Back, a restart and a link land on the same picture.
- **Deterministic**: nodes, edges and groups come out sorted; a sequence's steps in call order (the call's line). Two runs over the same index give equal models.
- **Aggregation**: edges between the same two parts and of one kind merge, counting how many they stand for (`weight`, the label `3`) and keeping the surest way any was found (`exact` > `resolved` > `name-match`). A part never links to itself.
- **Modules**: a file belongs to its folder cut `depth` levels below the root; a folder's own files sit in its layer beside its subfolders; links to files outside the root are counted in a note, not drawn.
- **Routes**: a handler's request and response types come from its one-line signature (`signatures.ts`): a parameter marked `@Body()` / `[FromBody]` or named `body`/`dto`/`input`, and the return type with `Promise`, `Observable`, `Task`, `ActionResult` taken off; `IActionResult`, `void`, `any` say nothing and are left out.
- **Sequence**: a step is a call from one part to another; a part is a class (or a file's functions), a service (a route of another repository), a host (an HTTP call to nothing indexed) or a command. Calls inside one part are followed but not drawn. An interface's method stands for the implementations registered for it (bases, DI): `find() via OrdersRepo.find`. An HTTP call to a route of another repository goes on into its handler there. `depth` counts steps between parts (default 4); at most 60 steps.
- **Services**: only calls across repositories; a host is named from the URL (`api.stripe.com`, `external` for a path alone).
- **Topic**: its words without stop words and generic ones (`handling`, `flow`, `how`: `topicWords`); the most specific word (fewest hits in the index's search) chooses where it starts, the others order it; only functions, methods and classes, never types, interfaces or tests (`isCallable`), those that call something first, at most 12 (`topicSeeds`). From them it follows calls, HTTP requests and implementations `depth` steps. A call found by name alone is drawn only to a name one symbol in the index has, so a local `setStatus` doesn't join an unrelated one. At most 60 nodes.
- **A sequence starts only at what its root names**: a route, an id, or a function whose name it is and that calls something. Other words (`3ds`, a type) draw their topic instead, with a note saying so; nothing named like them at all keeps the sequence's own message.
- **Epic**: product knowledge's files for the key (`knowledgeIssueCode`, an epic's issues' commits too), only those still at HEAD; a changed file the index doesn't have (gone, a language it doesn't read) is counted in a note.
- **Limits**: at most 120 nodes; past that the ones with the most links stay (an epic's changed files and the routes first), and a note says how many were left out.
- **Mermaid** (`diagram-mermaid.ts`): a `flowchart` (TB; LR for routes and services) with nested `subgraph`s, routes as stadiums, services as subroutines, hosts as cylinders, `-.->` for name-matches, `==>` for HTTP, focus nodes classed; or a `sequenceDiagram` with participants boxed by repository, `->>` for calls and `-)` for what leaves the process. Labels are escaped (`#quot;`, `#lt;`…). The first line says what it is and that Relay drew it; the second (`%% relay-diagram {spec}`) carries its spec, which `diagramSpecInMermaid` reads back, so a chat answer holding it gets **Open diagram** (its page, drawn and clickable) over the Mermaid (`useDiagramCodeBlocks`, `MarkdownPresenter`'s `renderCodeBlock`).

### The small agent

A model may look at a diagram and choose: `keep` (some of its node ids) and `groups` (a name and ids each). `applyChoice` (`diagram-choice.ts`) holds it to the diagram: ids it doesn't have are returned as `ignored` and never drawn, edges are only those among kept nodes, names are cut to 40 characters, at most 12 groups; keeping nothing it knows draws the whole diagram. So a model can say _"these are the payment parts, call them Payments"_ but can't invent a box or an arrow.

It runs where the tools are: `code_diagram` for MCP and for the Assistant takes `keep` and `groups` in its schema, which the Built-in model's grammar enforces like any tool's (short, structured, one call), and Claude follows the same. The Assistant's answer lists the node ids (`diagramOutline`) so a second call can name them.

---

## 3. Engine

```
spec ─► codeDiagram (main) ─► knowledgeIssueCode (epic's files) ─► code index's reader: buildDiagram(code.db, spec, { root, focus }) ─► overlays (knowledgeCodeIssues per file/folder) ─► model
                                                                                                                                                   ├─► toMermaid ─► MCP, Copy Mermaid, the Assistant
                                                                                                                                                   └─► ELK (window) ─► DiagramCanvas
```

- **The query** `codeDiagram { spec }` (topic `code`; `dependsOn: knowledge` when it read knowledge) is composed in main (`code/diagram-queries.ts`): an epic's files from product knowledge's process, the drawing from the code index's reader process (its `codeDiagram`, which finds a sequence's root as the other tools find names and reads `code.db` through `GraphSource` plus `nodesOfKind`), then overlays. Neither index is written; main holds nothing.
- **Layout** runs in the window: ELK's layered algorithm (`elkjs` 0.11.1, `elk.bundled.js`, no worker file to ship) with groups as compound nodes, every coordinate from the root (`elk.json.shapeCoords`/`edgeCoords: ROOT`), model order kept so the same model lays out the same. A sequence has its own rule (parts across, steps down, numbered). Sizes come from tokens, so text fits its box at any font size.

---

## 4. Where it lives

| Part               | Where                                                                                                                                                                                                                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spec, model, build | `src/shared/code/diagram.ts` (`DiagramSpec`, `DiagramModel`, `buildDiagram`, `memoryDiagramSource`)                                                                                                                                                                                                  |
| Types of a handler | `src/shared/code/signatures.ts` (`signatureTypes`)                                                                                                                                                                                                                                                   |
| Mermaid            | `src/shared/code/diagram-mermaid.ts` (`toMermaid`)                                                                                                                                                                                                                                                   |
| Choice, overlays   | `src/shared/code/diagram-choice.ts` (`applyChoice`, `overlayOf`, `applyOverlays`, `diagramOutline`)                                                                                                                                                                                                  |
| Queries            | `src/main/code/queries.ts` (`codeDiagram` in the reader process), `src/main/code/diagram-queries.ts` (the registry's, with knowledge)                                                                                                                                                                |
| MCP                | `src/main/mcp/tools/code.ts`: `code_diagram { spec, keep?, groups? }` (read mode), under Code index in Settings                                                                                                                                                                                      |
| Assistant          | `src/main/assistant/tools/code-index.ts`: `code_diagram { kind, root?, depth?, keep?, groups? }` (no `epic`: the worker has no knowledge)                                                                                                                                                            |
| Commands           | `diagram.open { spec? }` (⌘K › Diagram…), `diagram.deeper` / `diagram.shallower` (⌥⌘= / ⌥⌘−), `diagram.copyMermaid` (⇧⌘M), `diagram.toggleOverlays`                                                                                                                                                  |
| Window             | `DiagramPageContainer` (page `diagram:{spec}`), `useDiagramOpen` / `useDiagramPage`, `useDiagramLayout`, `view-models/diagramLayout.ts`, `view-models/diagramChoices.ts`, `DiagramHeaderPresenter`, `DiagramBodyPresenter`, primitive `DiagramCanvas` (tokens `--diagram-*`), `EpicDiagramContainer` |

---

## 5. Screens

- **⌘K › Diagram…**: a menu of what can be drawn here: the shown issue's code (on an epic's page or an issue's tab), Services, each linked repository's Module map and Route catalogue, and Sequence of a route › each route with its handler. With a spec (MCP, a plugin, the rail), it opens that page directly.
- **The page** (`diagram:{spec}`): the title (`Module map · shop`) and what's drawn (`12 nodes · depth 2`), then Shallower, Deeper, Issues and commits (overlays, pressed while on), Copy Mermaid. Each is a command with its palette row and keys; a step is a new page, so Back returns. Notes say what was left out. The diagram scrolls both ways.
  - A file or folder (a module, a route's handler, a sequence's class) is a button: click, ↵ or Space opens its history menu (`knowledge.openFile`: the issues whose commits changed it, then those commits). A service opens its module map.
  - Colours are the theme's: cards on `--card`, layers on `--area`, lines `--faint`, the focus (an epic's changed files, a sequence's start) outlined in `--sel`, a host outside dashed on `--inset`, name-matches dashed, HTTP and commands heavier.
  - Nothing to draw (no index yet, no commit for the epic): the reason, centred. A failed read or layout: its message.
- **An epic's rail**: Diagram › Code diagram (`N files`), once its commits changed files still there; opens the `epic` diagram.

---

## 6. Tests

- `src/shared/code/diagram.test.ts`: specs and page ids; every kind on a hand-written graph (modules collapsing, layers, calls and implements aggregated, excludes; routes with types and callers, methods filtered; a sequence through DI into another service and out to a host, depth; services; an epic's changed files and their neighbourhood); a model's choice can't add; overlays; Mermaid text for a flowchart, a sequence and escapes; handler types in TypeScript and C#.
- `src/main/code/__tests__/diagram-queries.test.ts`: the registry's query: an epic's files from knowledge (only those at HEAD), only the overlays asked for, no knowledge read for a plain diagram.
- `src/main/mcp/__tests__/code-tools.test.ts`: `code_diagram` over the fixture's three repositories indexed for real: services, narrowing with an invented id ignored, a route's sequence from Nest through DI into the C# service and on through `AddScoped`, an epic's files.
- `src/main/assistant/tools/__tests__/code-index.test.ts`: the Assistant's `code_diagram` over a real `code.db`: Mermaid and node ids, narrowing and named groups, nothing to start from.
- `src/renderer/view-models/__tests__/diagram.test.ts`: ELK's graph and its real answer as boxes and lines (grouped nodes inside their group), a sequence's layout, ⌘K's choices, depth steps, overlays toggled.
- `src/renderer/containers/__tests__/diagram.test.tsx`: the page draws, a node opens its file menu by click and ↵, Deeper / Shallower / overlays and the shortcut open new pages, Copy Mermaid, the empty reason; ⌘K › Diagram…'s menu; the epic rail's entry.
- No e2e yet: the demo seed has no linked repository or code index to draw from.

---

## 7. Limits

- **As good as the index**: what the code index doesn't see (dynamic dispatch, Express mounts, path aliases; [code-index.md › Limits](code-index.md)) isn't drawn. Name-matches are dashed, not hidden; `methods` hides them.
- **Request/response types** only where a signature says them: an Express handler `(req, res)` has none; a type alias or DTO's fields aren't expanded.
- **Sequence** shows calls, not returns, conditions or loops; a call inside one part isn't a step; at most 60 steps.
- **Overlays** read knowledge per drawn file or folder (at most 60), so a big module map with overlays reads a little slower; a repository's root has none. They refresh with the code index's topic and with knowledge's.
- **Layout** runs in the window's thread (ELK is fast at this size: 120 nodes). No zoom or pan beyond scrolling; no search inside a diagram.
- **The Assistant's `code_diagram`** has no `epic` kind: its worker reads `code.db` only. MCP's has all five.
- **The small agent** is a tool's input, not a button: there's no "group this for me" in the page yet.

---

## 8. Later

- **A "Simplify" button** on the page: one Built-in model call with the diagram's outline and the choice schema as its only tool, its result applied with `applyChoice`, an undo step.
- **More kinds**: a class diagram (members, implements), a data-access view once the index knows EF Core / SQL as I/O, message queues (publish → subscribe by topic).
- **Find in a diagram** (⌘F over node labels, `findText`), zoom, a minimap; export SVG/PNG.
- **Diagrams in Jira**: post the Mermaid to an issue's description or a comment through the outbox (`assistant.postAnswer`-style), and as a skill's output.
- **Overlays**: the open issues' statuses on files; hot spots by commit count over a window.
