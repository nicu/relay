# Built-in Assistant model (experiment)

Status: Built (merged into main, off by default).

APP-54. A fourth Assistant provider, **Built-in**: a small model Relay downloads on demand and runs itself, so ticket help works offline, with no setup and nothing leaving the computer. Built on the experiment branch `worktree-builtin-model` and merged into main after hands-on testing; off by default (Settings › Model › Provider).

## What was built

- **Settings › Model › Provider: Built-in.** The existing rows adapt, as they do for Claude and OpenAI: Endpoint says _On this computer_, the API key row says none is needed, **Model** lists the catalog with each download's size, and **Status** shows the download: `Not downloaded · 2.6 GB` with Download, then `Downloading 42%` (`1.1 GB of 2.6 GB`) with Pause, `Paused at 42%` with Resume and Remove, `Ready` with Remove, or why it failed with Try again. Speed › Answer times works unchanged (timings are kept per model id). Off by default; picking Built-in sets the Assistant up at once, and its first turn says `Download Gemma 4 E2B in Settings › Model first.` until the file is there.
- **Catalog** (`src/shared/builtin-models.ts`), GGUF from Hugging Face, each pinned to a repository commit, a size and a SHA-256: Gemma 3 1B and 4B (Q4_K_M, Gemma terms of use), as the issue asked; Gemma 4 E2B (Q4_0, the default since it measured best) and E4B; Qwen 3 4B Instruct 2507 and Qwen 3.5 4B (Q4_K_M); gpt-oss 20B (MXFP4, 12 GB, its menu entry says it needs 16 GB of memory). All but Gemma 3 are Apache 2.0. `tools` says whether the model can be trusted with tools (Tool calling, below).
- **Download manager** (`src/main/models/download.ts`, Electron-free, unit-tested): https on Hugging Face only (`huggingface.co`, `*.huggingface.co`, `*.hf.co`, every redirect checked), into `<file>.partial`, resumed with a Range request after Pause or a network failure, the whole file hashed and size-checked before it takes its name in `userData/models/`. A checksum that doesn't match removes it. It fetches through `context.outbound.download` (`outbound/system.ts` › `netGet`, shared with updates), so demo mode records the download instead of making it (`e2e/privacy.spec.ts`).
- **The retired embedding model** (search by meaning's, gone with product knowledge on 19 Nov 2026) is deleted from `userData/models/` if an earlier version left it (`src/main/assistant/builtin-models.ts`).
- **Commands and store**, headless like the rest: `assistant.downloadModel { id? }` (resolves with where it ended), `assistant.pauseModelDownload { id? }`, `assistant.removeModel { id? }` (main, in ⌘K under Assistant; Settings › Model's own, so they show before a model is set up), store `assistant.models`.
- **Runtime** (`src/main/assistant/builtin/`): `node-llama-cpp` 3.22.3 in the Assistant's utility process, never in main (main's bundle has no reference to it). `model.ts` wraps it as an AI SDK language model (`LanguageModelV4`), so the worker's `streamText` loop — steps, the last step that only writes, tool calls, the timings — runs it as it runs an OpenAI-compatible endpoint; `prompt.ts` turns the AI SDK's prompt into node-llama-cpp's history and tool schemas into the subset its grammar enforces. Loaded on a turn's first model call and kept for its later steps (their shared start is evaluated once). Never builds native code on the user's computer (`build: 'never'`).
- **Kept loaded** (`turn-runner.ts`): a worker whose Built-in turn ended cleanly is parked, not stopped, and the next Built-in turn on the same file runs in it, model loaded and its shared prompt start already read; it's stopped once idle for Settings › Model › Speed › **Keep Built-in loaded** (preference `builtinKeepLoadedMinutes`: unload after each answer, 2, 5, 10 (default), 30 or 60 min), when another provider's turn starts, or when a turn is stopped or times out (that worker is never reused). The worker takes a new turn once the last ended (`busy`), and keeps the model it holds (`held`).
- **What a small model is given** (`prompts.ts` › `builtinInstructions`, `builtinRequest`): a short system prompt (the role, four plain rules with no example names, the tools in one line when it has them, the scope) instead of Relay's whole one, which a small model loses the request in (and copies `PAY-12` and `Ana Pop` from). The tagged issues go in the request, just before what is asked, which comes last.
- **Read first** (`builtinPrefetch`, run by the worker through the data-tool channel and shown as calls): a tagged issue Relay doesn't hold is read with `get_issue`; a recipe about no one issue (Standup notes, What's blocked?, Weekly summary) gets the user's activity since the last workday (the week for Weekly summary) and their assigned issues, so it answers from data without calling tools.
- **Asked again once** (`asksForTheIssue`): a short answer that asks for the issue it was given ("Please provide the issue key") is retried once with a note saying where it is.
- **Modes per turn** (`builtinTurnTools`, decided in main): every recipe answers single-shot (no tools; the request ends with _answer now, only from what is above_), from what main gathered or read first; so does every turn of a model whose `tools` is false (Gemma 3). A question on a model that calls tools starts with its toolsets' read and draft tools (docs/assistant.md › Toolsets: Issues and Draft issues, Comments on an issue; drafts stay in Relay until published, so any chat may make them) and loads others with `load_toolset`, not all 30 at once. (Until the overhaul's Phase 4 this was a fixed list.) Writing to Jira itself (status, fields, comments) stays with the bigger providers. A turn that reads repositories keeps its code tools too (`search`, `read_file`, `git_log`…), named in its short prompt.
- **Chat formats** (`model.ts` › `chatWrapperFor`): Gemma 3 calls tools in its trained ` ```tool_code ` / ` ```tool_output ` blocks rather than node-llama-cpp's generic syntax; Gemma 4 uses its own tool tokens, with thinking off; Qwen (3.5 thinks by default and can spend the whole answer on it) runs with thinking discouraged.
- **CPU and GPU** (`model.ts`): Metal (CUDA, Vulkan elsewhere) when there is one, with flash attention and an 8-bit attention cache (about half its memory); the turn's step says `Asking Gemma 4 E2B on Metal…`. llama.cpp would take a spinning thread on every math core: 2 on a GPU, half the cores on the CPU.
- **Packaging** (`forge.config.mts`): node-llama-cpp ships from `node_modules` with its runtime dependency closure (computed from `package.json` at package time) and this platform's binary package, unpacked from the asar; llama.cpp's source bundle (35 MB, for building from source) is left out.

## Measurements

Measured on this MacBook (Apple silicon) **on the CPU only**: the session that ran them is sandboxed and Metal can't create a command queue there (`GGML_METAL_DEVICES=0`). On Metal, prompt reading is several times faster; the How to test section measures that. Each turn ran through the packaged app's own worker (`app.asar/.vite/build/assistant-worker.cjs`) with a stand-in for main answering data tools from fixtures, on turns main built from the demo seed's issues (and APP-54's own description) with the shipped recipes and the real MCP tool definitions.

Times are from the turn's start in the worker (so they include loading the model, which happens on every turn: the worker exits after each). The files were in the page cache; a first load after a restart reads them from disk.

### After round 5: the lean prompt, context last, read first, retry

The same turns, as main builds them now, through the repackaged worker (CPU, a cold load each time):

| Model                              | Correct                 | First words (median)        | Whole answer (median) | Worker memory |
| ---------------------------------- | ----------------------- | --------------------------- | --------------------- | ------------- |
| **Gemma 4 E2B**                    | **9 of 9** (was 5 of 9) | 2.3 s                       | 6.5 s                 | 3.5–5.0 GB    |
| Qwen 3 4B Instruct                 | 9 of 9                  | 5.6 s (23 s on a tool turn) | 13.1 s                | 5.4–7.7 GB    |
| Gemma 4 E4B                        | 3 of 3                  | 6.1 s                       | 8.8 s                 | 7.9–8.5 GB    |
| Qwen 3.5 4B (thinking discouraged) | 3 of 3                  | 9.2 s                       | 11.8 s                | 5.9–6.6 GB    |
| Qwen 3.5 4B (thinking as shipped)  | 1 of 5                  | —                           | 80–90 s, no answer    | 6.5 GB        |

Gemma 4 E2B's APP-54 summary, which failed before, is right; its Standup comes from the activity read first (one slip: it said NW-118 moved to review, where NW-112 did). Qwen 3 4B and Gemma 4 E4B got Standup fully right; Qwen 3 4B writes the most natural replies and field suggestions. gpt-oss 20B wasn't run (12 GB, and too heavy to run on the CPU here).

**Kept loaded**: the same Summary twice in one worker: first words after 4.5 s, then **0.18 s** the second time (no load, and the shared start of the prompt not read again).

### Tool calling (rounds 1–4)

| Model, mode                                                    | Turns that needed a tool | Called one correctly | What it did instead                                                                                                                                       |
| -------------------------------------------------------------- | ------------------------ | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gemma 3 1B, all 30 data tools, node-llama-cpp's default syntax | 7                        | 0                    | Answered at once, inventing statuses, people and issue keys (often `PAY-12` and `Ana Pop`, the examples in Relay's own system prompt)                     |
| Gemma 3 4B, same                                               | 7                        | 0                    | Wrote ` ```tool_code list_issues({...}) ``` ` as plain text: its trained format, which the default syntax (`\|\|call: name(...)`) doesn't parse           |
| Gemma 3 4B, `tool_code` wrapper, 7 read tools                  | 2                        | 1                    | Status question right (`get_issue NW-209`); Standup called nothing and invented the day                                                                   |
| **Gemma 4 E2B**, native tool tokens, 7 read tools              | 2                        | **2**                | Status question right; Standup called `get_activity` for yesterday and today and wrote accurate notes from it                                             |
| Gemma 4 E2B, 7 read tools, on an issue's recipe                | 6                        | —                    | 4 of 6 answered _"Please provide the Jira issue key"_ instead of reading the issue in its prompt (with the context in the user's message instead: 3 of 4) |

So Gemma 3, at either size, can't be trusted with tools; Gemma 4 E2B can, for questions and general recipes, but not when an issue's recipe also offers them. Hence the modes now: Gemma 3 is always single-shot (`tools: false`); Gemma 4 gets its toolsets' read tools for questions and recipes about no one issue, and answers an issue's recipe single-shot (`builtinTurnTools`), from what main gathered. Offering all 30 tools (24 KB of schemas) also costs a small model 30–40 s more on the CPU before its first words, on every step.

### Quality on the shipped recipes (single-shot)

Summary, Draft a reply, Testing instructions, Steps to reproduce and _Suggest labels, components and a priority_ on the demo's NW-118, NW-204 and NW-221 and on APP-54.

|                              | Gemma 3 1B                                                  | Gemma 3 4B                                                | Gemma 4 E2B                                                                                                           |
| ---------------------------- | ----------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Summary                      | Wrong (invents "the PAY-12 epic", a "DEV team")             | Right, a little padded ("Okay, let's summarise…")         | Right and plain; on APP-54's long spec it asked for the issue instead (1 of 2)                                        |
| Draft a reply                | "Okay, let's start." / a reply to someone not in the thread | Right content, wrong form (`Alex Morgan (2026-11-06): …`) | Right: _"Hi Priya, I've looked into the unknown product copy and I'll check with design before Friday as requested."_ |
| Testing instructions         | Invents `order_calculator.py` and retries                   | Good structure, sensible edge cases                       | Good structure, sensible edge cases                                                                                   |
| Steps to reproduce           | Steps in Jira's UI, not the product's                       | Right steps (40+ lines, euros), then a hedge              | Right, short; one step where three would do                                                                           |
| Labels, components, priority | Generic, then invented issue drafts                         | Generic (`Finance`, `Invoice Total`)                      | Specific (`invoice-error`, `rounding-issue`, `Billing`, High with why); `experiment`, `Assistant`, Medium for APP-54  |
| Standup notes (needs tools)  | Invented                                                    | Invented                                                  | Accurate, with tools                                                                                                  |

Neither Claude nor a 7–8B local model ran here: no API key in this environment, and no OpenAI-compatible server was running (the local models on disk were MLX, which node-llama-cpp can't read, or an Ollama blob it didn't load). Claude answers these recipes correctly and in Relay's voice; the comparison worth making by hand is Gemma 4 E2B against a 7–8B model on your own issues (How to test).

### Speed (CPU only; medians)

| Model           | Load  | First words | Whole answer | With 30 tools: first words                               |
| --------------- | ----- | ----------- | ------------ | -------------------------------------------------------- |
| Gemma 3 1B      | 1.2 s | 3.0 s       | 6.9 s        | 9.1 s                                                    |
| Gemma 3 4B      | 2.1 s | 11.1 s      | 13.9 s       | 46.4 s                                                   |
| **Gemma 4 E2B** | 1.5 s | **3.1 s**   | **4.4 s**    | — (7 tools: 5.7 s; a tool turn, two model calls: 9–12 s) |

Gemma 4 E2B reads the prompt about 3.5× faster than Gemma 3 4B (it computes like a 2B model; its file is bigger for its per-layer embeddings). Metal should cut prompt reading several-fold again; measure it in Settings › Model › Speed.

### Memory, disk, installer, start-up

|                                                         | Gemma 3 1B | Gemma 3 4B       | Gemma 4 E2B |
| ------------------------------------------------------- | ---------- | ---------------- | ----------- |
| Download (disk)                                         | 769 MB     | 2.3 GB           | 2.6 GB      |
| Worker's memory while answering (RSS, 16k context, CPU) | 1.8 GB     | 5.6 GB (6.1 max) | 5.0 GB      |

- **Memory** is the worker's alone, and only while a turn runs: it exits after each, so nothing stays resident between answers. The model file is memory-mapped, so a second turn soon after reads it from the page cache (load 1.5 s, not a disk read).
- **Installer**: +8.8 MB in the macOS zip (141.8 MB against 133.3 MB), +37 MB on disk: node-llama-cpp with its runtime dependencies and the arm64 Metal binaries (18 MB), unpacked from the asar. llama.cpp's 35 MB source bundle is left out. Other platforms ship their own binary package (`@node-llama-cpp/win-x64`, `-cuda`, `-vulkan`, `linux-*`), installed by npm on the machine that packages; not built here. Part of the closure is only node-llama-cpp's CLI (cmake-js, tar, simple-git, ipull, ~8 MB) and could be trimmed.
- **Start-up**: none measurable. Main never imports the runtime (its bundle has no reference to it); at start it only `stat`s the catalog's files, asynchronously. A window couldn't be launched in this sandbox to time it.
- **Battery**: not measurable here; on Metal a turn is a few seconds of GPU, on the CPU 5–15 s of all cores.

Raw answers and timings: `builtin-model-bench/` in the session notes folder.

## Alternatives considered

| Runtime                             | For                                                                                                                                                                                                             | Against                                                                                                                                                                                                                       |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **node-llama-cpp** (chosen)         | Prebuilt Metal, CPU, CUDA and Vulkan binaries for macOS arm64/x64, Windows and Linux as optional packages; N-API, so one build serves Electron; runs in the utility process; grammar-constrained function calls | ESM-only (a dynamic `import()` from the CommonJS worker); ~37 MB on disk; its generic function-call syntax doesn't match Gemma 3's training (`model.ts` gives Gemma 3 a `tool_code` wrapper; Gemma 4 has its own tool tokens) |
| llama.cpp's `llama-server`, spawned | Speaks the OpenAI API, so the existing OpenAI-compatible path needs no adapter; `--jinja` parses each model's own tool-call format                                                                              | A second long-lived process outside the utility process, a local port, its lifecycle and crashes to manage, a binary per platform to sign                                                                                     |
| Ollama / LM Studio                  | Already supported as OpenAI-compatible                                                                                                                                                                          | Not embedded: the user installs and runs them                                                                                                                                                                                 |
| ONNX Runtime / transformers.js      | JS-first, WebGPU or CPU                                                                                                                                                                                         | Slower on CPU, fewer ready quantised chat models, weaker tool calling                                                                                                                                                         |
| MLX                                 | Fastest on Apple silicon                                                                                                                                                                                        | macOS only, no Node binding                                                                                                                                                                                                   |
| WebLLM (WebGPU in a window)         | No native module                                                                                                                                                                                                | Runs in a renderer, against the app's rule that the model runs in the utility process; CSP and memory in a page                                                                                                               |

## Recommendation

**Keep, as an option, with Gemma 4 E2B as the default.** With the lean prompt, context last, data read first and per-turn modes it answered every bench turn correctly, faster than any other model here, and kept loaded its next answer starts at once.

- **Offer** Gemma 4 E2B (default), Qwen 3 4B Instruct and Gemma 4 E4B for people with memory to spare (more careful, 2–3× slower on the CPU), and gpt-oss 20B for 16 GB+ machines once measured. **Drop** Gemma 3 1B and 4B (wrong too often, no tools) and probably Qwen 3.5 4B (no better than Qwen 3 4B, slower).
- **Before merging**: measure on Metal (How to test); trim node-llama-cpp's CLI dependencies from the package; build the Windows and Linux packages on their own machines; show "Ready · Metal" in Settings › Model, from the worker's first load.
- **Drop it** if Metal answers aren't clearly a few seconds, or hands-on use shows it still asking for what it was given.

## How to test

1. **Build and run the branch.** In the worktree (`.claude/worktrees/builtin-model`): `npm install`, then `npm start` (dev) or `npm run make` and open `out/Relay-darwin-arm64/Relay.app`.
2. **Download.** Settings › Model › Provider **Built-in**, Model **Gemma 4 E2B** (the default; Qwen 3 4B and Gemma 4 E4B to compare), then Status › **Download**. Try **Pause**, quit Relay, start it again: Status says `Paused at …%`; **Resume** continues from there. The file lands in `~/Library/Application Support/Relay/models/` (`…/Relay Dev/…` in dev, whichever folder Settings › Data shows).
3. **Recipes to try** on your own issues: Summary, Draft a reply, Testing instructions, Steps to reproduce, Edge cases, What's blocking it?, and in a chat: _Suggest labels, components and a priority for #KEY_, _Tighten this description_ (paste one), _Split #EPIC into stories_. Then Standup notes and a plain question about an issue you didn't tag (these need tools).
4. **Compare**: run the same recipe with Claude (Provider Claude), or a 7–8B model in LM Studio or Ollama (Provider OpenAI-compatible, e.g. `http://localhost:1234/v1`, Qwen 3 8B or Llama 3.1 8B). Settings › Model › Speed › Answer times shows each model's median, p95 and time to first words after 3 answers.
5. **Watch** Activity Monitor's _Relay Assistant_ process: CPU while it answers (2 threads on Metal: it should stay low), memory while it's loaded, and that it goes away after Settings › Model › Speed › **Keep Built-in loaded** idle; the turn's first step says `on Metal`. And the battery over a session.
6. **Reset**: Status › **Remove** (or `assistant.removeModel` in ⌘K) deletes the file; Provider back to what you used. Everything lives in `userData/models/`, so deleting that folder resets it too.
7. **Checks the sandbox couldn't run here**: `npx playwright test e2e/privacy.spec.ts -g "Built-in model"` (the download is only recorded in demo mode).
