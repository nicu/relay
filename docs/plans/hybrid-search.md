# Hybrid search

**Search by meaning as well as words**, over product knowledge's passages (issues, comments, commit messages, docs, and any kind added later), entirely on this computer: a small embedding model Relay downloads once, vectors in a local file, and full-text search's BM25 list fused with nearest-neighbour search's list. Searching for _reimburse_ finds "Refunds are paid back to the original card", which shares no word with it.

It works for everyone: the Claude integration is always there, but not everyone has Claude, and everyone is sometimes offline. Nothing here calls a provider: the embedding model runs in product knowledge's utility process with `node-llama-cpp`, as the Built-in chat model does in the Assistant's. Without the model (the default) search is by words alone, exactly as before.

Status: **exploration (Nov 11)**, branch `explore/hybrid-search`. Built and unit-tested with a fake embedder; the real model was not run here (see §7).

---

## 1. What it answers

| Question                                            | Where                                                  | From                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Where is this written down, whatever words it used? | ⌘K › Commits, docs and files; MCP `knowledge_search`   | Passages full-text search matched (BM25) fused with the passages nearest in meaning (cosine)    |
| Was a hit found by its words or by its meaning?     | Each hit's `match`: `words`, `meaning` or `both`       | Which of the two lists held it                                                                  |
| Only exact words, please                            | `knowledgeSearch { mode: 'words' }`, the tool's `mode` | Full-text search alone                                                                          |
| Only commits (docs, comments…)                      | `kinds`, as before                                     | Both lists keep to the kinds: BM25 in SQL, nearest neighbours in memory                         |
| Is search by meaning on, and how far has it read?   | Settings › Model › Search › **Search by meaning**      | Store `assistant.models` (the download), `knowledge.status.meaning` (passages read of how many) |

It finds; it never answers. A hit is still a passage quoted as written, with its source, as product knowledge's search always was (docs/plans/product-knowledge.md).

---

## 2. The rules

All pure, in `src/shared/knowledge/hybrid.ts`, so the workers, MCP and tests rank alike:

- **What is embedded** (`embeddingText`): a passage's headings, then its text, cut to 2,000 characters (the model reads ~512 tokens; `embedder.ts` cuts by tokens too). Every passage the index holds is embedded, read from the generic passage table, so a kind added later (more docs, mail) is embedded with no change here.
- **The cache key** (`embeddingKey`): the model's id and the hash of that text. The same text is embedded once per model, whatever passage or index run it's in.
- **Nearest** (`nearest`): vectors are normalised to length 1, so cosine is a dot product; brute force over every vector, best first, ties by id, at most 50, in the search's kinds, and none under the model's floor (`minSimilarity`, 0.55 for BGE small): nearest-neighbour search always finds _something_, and an unrelated passage shouldn't be fused in.
- **Fusion** (`fuseRanks`, `hybridRanking`): Reciprocal Rank Fusion, each passage scoring Σ 1 / (60 + rank) over the lists that hold it; ties keep first-seen order; the first 50. A passage both lists rank well beats a lone first place. Without vectors (no model, `mode: 'words'`, or the model failing) it's full-text search's order, unchanged, and hits carry no `match`.
- **Files** whose path holds the text are found as before, above the passages.

---

## 3. Engine

```
knowledge.db passages ─► embedPassages (index worker) ─► embeddings.db ─► NearestPassages (query worker) ─┐
                         only texts the cache lacks        (model, text hash) → float32                     ├─► hybridRanking (RRF) ─► SearchResult
FTS5 / BM25 (query worker) ─────────────────────────────────────────────────────────────────────────────────┘
```

- **The model** is a catalog entry beside the Built-in chat models (`EMBEDDING_MODELS` in `src/shared/builtin-models.ts`): BAAI's **bge-small-en-v1.5**, Q8_0 GGUF from `ggml-org`, MIT, 384 dimensions, **35 MB**, pinned to a Hugging Face commit, its size and SHA-256 (from Hugging Face's LFS record at that commit). The same download manager fetches it (`main/models/download.ts`: Hugging Face hosts only, resumable, size and checksum checked, through `context.outbound.download`, so demo mode records it and never fetches).
- **Embedding runs in a utility process, never in main.** The index worker (`knowledge/worker.ts`) loads it with `node-llama-cpp` (`knowledge/embedder.ts`, `getEmbeddingFor`, `build: 'never'`, half the CPU cores) after each index run, and when the model arrives. It embeds only the texts the cache has no vector for, 64 at a time, each batch written as it's done (a stopped run goes on from there), then drops vectors no passage uses any more. The query worker loads the model too, to embed a search's text (with the model's retrieval instruction, `queryPrefix`).
- **The cache** is its own file, `embeddings.db` beside `relay.db` and `knowledge.db` (`db/embeddings.ts`): `(model, text_hash) → vector` (float32 BLOB). Rebuilding `knowledge.db` replaces every passage, but the texts are mostly the same, so a rebuild re-embeds only what changed. Like the index, it's a cache: a schema change drops it (`user_version`); signing out of the account deletes it (`accounts.ts`). Removing the model (or switching to another) drops its vectors on the workers' next call.
- **Search** (`knowledge/meaning.ts` › `searchByWordsAndMeaning`, in the query worker): BM25 ids from FTS5 as before, the nearest ids from vectors held in memory (loaded once per index run, model and cache size), fused, then quoted (`searchResult`). A model that fails to load leaves search by words working; a failed embedding run goes to the Errors log (`context.errors.record`, ref `knowledge:embed`).
- **Kept fast:** a dot product per passage is a few milliseconds for tens of thousands of 384-float vectors; ~1.5 KB each, so 100k passages hold ~150 MB in the query worker. Embedding a search's text is one short model call after the first load.

### Spike: sqlite-vec or brute force?

Electron 44's `node:sqlite` (Node 24.22, SQLite 3.53) has `allowExtension` and `loadExtension`: a `dlopen` is attempted. Loading `sqlite-vec` itself (0.1.6, `vec0.dylib`) couldn't be tried here: the sandbox refused to run a downloaded native library. **Brute force with vectors as BLOBs** was chosen anyway, because:

- sqlite-vec is pre-1.0, and a native library per platform and architecture (macOS arm64/x64, Windows, Linux), to unpack from the asar and sign with the app; Relay has no Developer ID yet, and macOS's library validation and quarantine make an unsigned extension `dlopen` a risk on users' machines;
- at the sizes product knowledge sees (tens of thousands of passages) brute force answers in milliseconds, and up to ~100k is fine;
- vectors keyed by text hash in a plain table are what a vec0 table would be fed from anyway: moving to sqlite-vec (or int8 vectors) later changes `nearest`'s caller, not the cache or the ranking.

---

## 4. Where it lives

| Part                 | Where                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ranking (pure)       | `src/shared/knowledge/hybrid.ts`: `embeddingText`, `embeddingKey`, `normalized`, `nearest`, `fuseRanks`, `hybridRanking`, `meaningLine`                                                                                                                                                                                                                                   |
| Hit's `match`        | `src/shared/knowledge/api.ts` (`SearchHit.match`, `KnowledgeStatus.meaning`), `search.ts` (`searchResult`)                                                                                                                                                                                                                                                                |
| Catalog              | `src/shared/builtin-models.ts`: `EMBEDDING_MODELS`, `CATALOG_MODELS`, `catalogModel`; store `assistant.models` holds every catalog download                                                                                                                                                                                                                               |
| Cache                | `src/main/db/embeddings.ts` (`embeddings.db`)                                                                                                                                                                                                                                                                                                                             |
| Model runtime        | `src/main/knowledge/embedder.ts` (`Embedder`, `createLlamaEmbedder`); `vite.knowledge-worker.config.mts` keeps node-llama-cpp external                                                                                                                                                                                                                                    |
| Embedding and search | `src/main/knowledge/meaning.ts` (`embedPassages`: 64 passages a batch, then a rest twice as long as the batch took, at most 2 s, `REST_RATIO`, so a long run, thousands of passages after a sync, keeps the model, GPU or CPU, busy a third of the time and the computer usable; `createNearestPassages`, `searchByWordsAndMeaning`); worker call `embed` (`protocol.ts`) |
| Query                | `knowledgeSearch { text, kinds?, mode? }` (`src/main/data/knowledge-queries.ts`, `hybridSearch`); MCP `knowledge_search { text, kinds?, mode? }`                                                                                                                                                                                                                          |
| Feature and commands | `src/main/features/knowledge.ts`: embeds after each index run and when the model arrives; `knowledge.downloadSearchModel`, `knowledge.removeSearchModel` (⌘K, run `assistant.downloadModel` / `assistant.removeModel` with the model's id)                                                                                                                                |
| Settings             | Settings › Model › Search › Search by meaning (`AssistantPart` `searchModel`; the Built-in model's download row, reused)                                                                                                                                                                                                                                                  |

---

## 5. Screens

- **Settings › Model › Search › Search by meaning**: the same row as a Built-in model's Status: `Not downloaded · 35 MB` with Download, `Downloading 42%` with Pause, `Paused at 42%` with Resume and Remove, `Ready` with Remove, or why it failed with Try again. Once ready, its line says how much it has read: _Finds passages by meaning as well as words: 3,120 passages read. Nothing leaves this computer._ While reading, it counts every passage read so far, earlier runs included, and updates each batch: _Reading passages: 109,312 passages of 206,386. Search uses the ones read; reading goes on while Relay is open._ A run stopped by quitting goes on from there at the next start (a real index of 206k passages takes more than one sitting). It shows whatever the Assistant's provider, Off included.
- **⌘K**: Download Search Model, Remove Search Model (App section).
- **Indexing** shows in the title bar's sync list as product knowledge's does: _Reading passages for search by meaning · 640 of 3,120_.
- **⌘K › Commits, docs and files** gets the fused hits with no change to its rows; a hit found by meaning alone has no words marked.

---

## 6. Tests

- `src/shared/knowledge/hybrid.test.ts`: fusion and its ties, words alone without vectors, each hit's `match`, nearest with the floor, kinds and ties, normalising, what is embedded and its key, the Settings line.
- `src/main/db/__tests__/embeddings.test.ts`: the cache per model and hash, missing, pruning, other models dropped, kept across opens, a new schema starting empty; needs no Electron.
- `src/main/knowledge/__tests__/meaning.test.ts`: on the real knowledge schema with a **fake embedder** (concept vectors, so _reimburse_ is near _refund_): every passage embedded once, a rebuilt index embedding only the new comment; a passage found by meaning alone, `both` for one matching both ways; `mode: 'words'`, kinds, a failing model falling back to words, nothing by meaning before passages are read.
- `src/renderer/containers/__tests__/settings.test.tsx`: the row downloads the embedding model by id, then shows Ready, how much it read, and Remove.
- `src/main/assistant/__tests__/builtin-provider.test.ts`: every catalog entry, embedding models too, pinned to a commit, a size and a checksum.
- `e2e/privacy.spec.ts`: in demo mode `knowledge.downloadSearchModel` only records the pinned Hugging Face file (not run here: e2e packages the app).

---

## 7. Limits

- **Not run with the real model here.** The sandbox this was built in could neither run the GGUF through node-llama-cpp in a utility process nor download the file into the app; the size and SHA-256 are Hugging Face's LFS record at the pinned commit, not a local hash of a download. Before keeping it: download it in the app (Settings › Model › Search by meaning), let it read a real index, and check the floor (0.55) against real searches; measure embedding speed (passages per second on Metal and CPU) and the query worker's memory.
- **English.** bge-small-en reads English; text in other languages is embedded poorly and found by its words. EmbeddingGemma 300M (`ggml-org/embeddinggemma-300M-qat-q4_0-GGUF`, multilingual, 278 MB, Gemma terms) is the candidate; the catalog takes it as one more entry with its own prefixes.
- **One model**, chosen by the app (`DEFAULT_EMBEDDING_MODEL`); no menu to pick another yet.
- **Brute force** in memory: fine to ~100k passages; past that, sqlite-vec or int8 vectors.
- **Passages are cut** to 2,000 characters / ~500 tokens: the end of a long doc section is found by its words only.
- **The first read** of a large index takes minutes on the CPU; search by words works throughout, and passages join search by meaning as their batch is written.
- **⌘K's rows don't yet say** a hit was found by meaning; MCP clients see `match`.

---

## 8. Later

- A multilingual model as a second catalog entry, with a choice in Settings.
- int8 vectors (a quarter of the memory), or sqlite-vec once it's 1.0 and signable.
- Show _by meaning_ on ⌘K's rows, and let the Assistant's Built-in model use `knowledge_search` as a tool, so a small local model answers from the right passages offline.
- Rerank the fused list with a small cross-encoder (node-llama-cpp's `LlamaRankingContext`) for the first few hits.
