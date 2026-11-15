# Duplicates: finding the issues that may already report this one

Triage's Suggested block lists issues that may report the same problem as the one being triaged (docs/plans/triage-suggestions.md). The first version, _Same words_, searched the summary's words over other summaries. On real data it lists every issue about the same page: on "My account", every issue says "account", so they all match. This plan is what replaces it, from what research and practice say works.

## The rule: as much as possible without a model

Relay works with no model, a local one, a cloud one, or both. Duplicates follow the same order:

1. **No model** (this plan, built first): retrieval and scoring over what's stored. Always on.
2. **Local embedding model** (optional, later): adds meaning to the candidates (`hybrid.ts`'s fusion), only when the model is downloaded.
3. **A language model, local or cloud** (optional, later): extracts each report's "what fails, where" once, as better search input (CUPID), or reranks the top few. Never decides; on request, as a skill.

And the performance rule, above all: nothing here runs on main's thread, it reads only what one issue needs, it's cached, and if it can't be fast it isn't in the app (these are bonus features).

## Findings

**BM25 is a strong baseline, and embeddings aren't a clear win.** A practitioner benchmark of six self-hosted embedding models on Bugzilla found BM25 beats most of them, and bge-m3 gives no F1 advantage over BM25 on English plain-text bugs [5]. Academic comparisons find embeddings help mostly with _textually dissimilar_ duplicates, and can hurt on textually similar ones [3][2]. So: don't start with a model.

**Use the report's fields, not just its text (REP, BM25F).** Sun et al. extend BM25F (BM25 over several weighted fields: summary, description) to long queries, and REP adds the categorical fields (product, component, priority, type): a different component makes a duplicate unlikely [6][7]. Later re-evaluations keep BM25F and REP as the baselines to beat [8].

**Domain terms decide.** Enriching reports with explanations of domain terms raised BM25's recall@5 on textually dissimilar duplicates by 56% [4]. The other side of the same coin is our bug: words every report of an area shares ("account") say nothing within that area. Weighting words by how distinctive they are among the issue's neighbours, not across the whole site, is the model-free answer.

**Meaning-based search, as Linear does.** Linear's Similar issues compares issues by embeddings (cosine similarity), per workspace, at issue creation, in Triage and in support integrations [9]. Rectilinear, an open-source tool for Linear, fuses full-text and vector search by Reciprocal Rank Fusion, weighting vectors 0.7 to text 0.3 for duplicates, with a local GGUF model as an option [10]. Relay already has that fusion (`shared/knowledge/hybrid.ts`) and a local embedding model for knowledge search.

**A model as an extractor, not a judge (CUPID).** CUPID asks ChatGPT, zero-shot, for each report's essential information, and feeds those keywords to REP. It beats the previous state of the art by 5–8% recall@10 (0.60–0.65), without asking the model to compare every pair [11].

**Retrieve, then rerank.** The standard two-stage design: a fast first pass for recall (BM25, a bi-encoder), then a precise reranker on the top few (a cross-encoder reading both texts together) [12].

**Published numbers are optimistic.** Under a realistic evaluation, duplicate retrieval performs considerably lower than its papers report [8][1]. The only number to trust is one measured on the user's own data, which Relay has: Jira's _Duplicate_ links are the answers.

## Decisions (built, no model)

- **Retrieval:** FTS5's `bm25()` over `issue_search` with per-field weights (summary 2, description 1, comments 0): BM25F (`TriageRepository.neighbours`). The query is the issue's summary words and its description's first 8 (`DESCRIPTION_TERMS`; more found nothing more), each stem once, no stop words. **Every stored project**, not only the issue's: a third of the workspace's misses were duplicates filed in another project. The `NEIGHBOURS` (40) best, with their text and records (type and versions from the payload).
- **Area words:** in a real neighbourhood (`AREA_MIN`, 10 or more), a word more than half of the neighbours hold is the area's ("account" among My-account issues) and weighs nothing; the rest weigh by how few hold it, the summary's twice.
- **Series:** a title word more than a quarter of the neighbours' titles hold is a template (`TEMPLATE_SHARE`) and never counts as shared; and two titles whose shared words another neighbour's title also holds are siblings of a series (Add / Update / Delete … Payment Method; RCI Clubs / Points / Weeks – Requirements v16.0; Set up certificates each quarter), never shown (`SERIES_OTHERS`).
- **Symptoms:** paths (of URLs too), HTTP status codes, error and exception names, quoted messages of two words or more, identifiers of five characters or more with a digit, underscore or inner capital; never issue keys.
- **The score** (0..1): title to title (0.35), its summary's words anywhere in the other (0.2), symptoms (0.25), all distinctive words (0.1), BM25F's rank (0.1); REP's fields: same component +0.1, disjoint −0.15, same type +0.05, shared version +0.05, created within two weeks +0.05, same reporter +0.03, another project −0.05.
- **Shown:** not a series, a distinctive word in both titles or a symptom both state, a score of at least `SHOW_AT` (0.35), at most 3, done ones within 90 days; each row's tooltip says why (`Both state HTTP 500 · Both titles name invoice, pdf`). Named _Similar issues_; Link as duplicate on the row under the cursor and in its menu.
- **Where it runs:** product knowledge's reader process, for the one issue open, cached until the database is written. 4–5 ms per issue (median), 8 ms p95, on a 286 MB workspace.
- **Like with like:** an epic holds work and doesn't report it, so epics are compared with epics only, and the rest with the rest (an epic "Hotels Support" is no duplicate of a task "Accommodations Support", however alike their titles mean).

## Measured (14 Nov 2026)

`RELAY_DB=… npm run eval:duplicates` on the real workspace: 123 Jira _Duplicate_ pairs, 82 with both issues stored, each replayed as triage would have seen it (from the newer issue, when it was filed, among issues that existed then).

|                                             | Found among the 40 | In the top 3, no gate | Shown at 0.3 | Shown at 0.35 | Others shown per issue at 0.35 |
| ------------------------------------------- | ------------------ | --------------------- | ------------ | ------------- | ------------------------------ |
| First version (summary words, same project) | —                  | —                     | 25%          | 25%           | 1.36                           |
| Built                                       | 61%                | 51%                   | 38%          | 33%           | 0.83                           |

The 39% never found are worded differently from their duplicate ("Cancel and Refund for new Verticals" against an error message about cancellation quoting): no word search reaches them.

## Meaning, with the local embedding model (built, optional)

When search's embedding model is on this computer (BGE small, 35 MB, Settings › Model › Search), Similar issues adds meaning:

- **Nearest summaries:** the issues whose summary is nearest the open issue's in meaning (`NearestPassages.issues`, product knowledge's reader process), from the summary vectors the embeddings cache already holds: the open issue's own summary is cached too, so no model runs (no GPU, no CPU inference) unless it's new. Only summary vectors are loaded (not every passage's), once per index run, refreshed when the cache changes (`PRAGMA data_version`, never a count).
- **Fused:** those words didn't find join the candidates with their text (`withMeaning`, `TriageRepository.texts`); each candidate's cosine, above the model's floor (0.55), is its _meaning_ (0..1).
- **Scored as either-or evidence:** `1 − (1 − words) × (1 − 0.6 × meaning)`, so a duplicate worded differently can be carried by meaning; titles meaning much the same (≥ 0.6) count as a reason (`Their titles mean much the same`). Bar `SHOW_AT_WITH_MEANING` (0.6), scores running higher.
- **The model runs on the GPU** when there is one (Metal, CUDA, Vulkan), with two threads feeding it; else on the CPU (the same build with no GPU layers, then a CPU-only build where there is one). A model that fails leaves words working.

|                              | Found among the candidates | In the top 3, no gate | Shown | Others shown per issue | Time per issue |
| ---------------------------- | -------------------------- | --------------------- | ----- | ---------------------- | -------------- |
| Words (bar 0.35)             | 61%                        | 51%                   | 33%   | 0.83                   | 4 ms           |
| Words and meaning (bar 0.6)  | 74%                        | 56%                   | 34%   | 0.76                   | 14 ms          |
| Words and meaning (bar 0.55) | 74%                        | 56%                   | 37%   | 1.03                   | 14 ms          |

Meaning raises the ceiling (74% found, 68% in the top 10, against 61% and 54%) more than it sorts real duplicates from look-alikes at a given noise: at the same noise it's a point or two better. That's what the research says of a small model on bug reports [3][5]. A reranker reading both issues together was tried and didn't turn that ceiling into more shown (› Reranker).

## Series, revisited (measured)

With meaning on, the RCI Clubs / Points / Weeks – Requirements v16.0 series came back ("their titles mean much the same"): a series of three has one other sibling, and the rule asked for two. With one (`SERIES_OTHERS`), at the same bars:

|                         | Shown | Others shown per issue |
| ----------------------- | ----- | ---------------------- |
| Words (0.35)            | 30%   | 0.60                   |
| Words and meaning (0.6) | 32%   | 0.56                   |

At equal noise that's better in both modes (words at 0.40 before: 24% with 0.59; with meaning at 0.65: 28% with 0.52). The bars stay, for quiet; 0.3 and 0.55 would show 34% and 33% at the old noise.

## Reranker (tried, removed)

A cross-encoder reads the issue and a candidate _together_ and scores the pair (0..1), so in principle it tells "Add payment method" from "Delete payment method", or matches a duplicate worded differently. It was built (a downloadable model in Settings › Model, run in product knowledge's reader process, on the GPU when there is one) and measured on the workspace's 82 replayed duplicate pairs, then removed: it costs a download and 30–80 ms per issue and shows no more duplicates.

- **Jina reranker v1 tiny (37 MB): broken.** Flat scores: real duplicates 0.50–0.56, everything else 0.49–0.55; the same refund problem twice 0.516 against an unrelated pair 0.501. Its GGUF holds `cls.weight` and `cls.bias` but not the classifier's output layer (`cls.output.*`), so every pair comes out ~0.5. One of the two `bge-reranker-base` conversions has no classifier at all.
- **BGE reranker base (304 MB at Q8_0, the whole head): it ranks, in aggregate.** Real duplicates median 0.657 (p90 1.0), everything else median 0.035 (p90 0.844); under 0.1: 10% of duplicates, 64% of the rest; 0.8 or more: 43% of duplicates, 12% of the rest. Sanity: the same problem twice 0.997, unrelated 0.000.
- **It doesn't show more duplicates.** As the app would show them (drop under 0.1, keep at 0.8+, sort by it): words 30% → 29% with 0.58 → 0.57 others per issue; words and meaning 32% → 32% with 0.55 → 0.65 others. Letting it decide alone (pools of 5–15, cuts 0.5–0.98): at best 27–28% shown at 0.62–0.80 others, below what's shown without it. Time: 33 ms median, 81 ms p95 for 15 pairs, on top of words (4 ms) or words and meaning (12–14 ms).
- **Why:** its high scores go to near-identical siblings (series, templates, versions of one request) as much as to duplicates; the gate and REP fields already throw most of those out, so what's left for it to re-sort is mostly what the bar would show anyway.

What stays from it: the GPU-or-CPU loader (`loadOnGpuOrCpu`, `knowledge/llama.ts`), which the embedder uses.

## Later, optional

- **Local embeddings:** fuse the meaning-nearest issues into the candidates (`hybrid.ts`, RRF), when the model is on this computer. Kept only if the eval says so.
- **A language model:** per issue, once, a short "what fails, where" line (CUPID) as an extra query; or a skill, _Find duplicates_, that reads the top candidates and answers in the chat with its reasons. Local or cloud, either or none.

## References

1. Sigma-RAD thesis, a comprehensive study with duplicate bug report detection: https://raise.cs.dal.ca/thesis/Sigma-RAD.pdf
2. A Comparative Analysis of Text Embedding Models for Bug Report Semantic Similarity: https://www.researchgate.net/publication/380473291_A_Comparative_Analysis_of_Text_Embedding_Models_for_Bug_Report_Semantic_Similarity — and A Comparative Study of Text Embedding Models for Semantic Text Similarity in Bug Reports: https://arxiv.org/pdf/2308.09193
3. Towards Understanding the Impacts of Textual Dissimilarity on Duplicate Bug Report Detection: https://arxiv.org/pdf/2212.09976
4. Understanding the Impact of Domain Term Explanation on Duplicate Bug Report Detection: https://arxiv.org/html/2503.18832
5. How I Chose an Embedding Model for Bug Report Deduplication (practitioner benchmark): https://dev.to/alexbudanov/how-i-chose-an-embedding-model-for-bug-report-deduplication-1lgb
6. Sun et al., Towards More Accurate Retrieval of Duplicate Bug Reports (BM25F extension, REP): https://cs.uwaterloo.ca/~cnsun/publication/ase11/ase11.pdf
7. Towards more accurate retrieval of duplicate bug reports (summary page): https://swag.uwaterloo.ca/publications/towards-more-accurate-retrieval-of-duplicate-bug-reports.html
8. Revisiting the Performance Evaluation of Automated Approaches for the Retrieval of Duplicate Issue Reports (TSE 2017): https://sail.cs.queensu.ca/data/pdfs/TSE2017_RevisitingThePerformanceEvaluationOfAutomatedApproachesForTheRetrievalOfDuplicateIssueReports.pdf
9. Linear, Using AI to detect similar issues: https://linear.app/now/using-ai-to-detect-similar-issues
10. Rectilinear (hybrid search for Linear, RRF 0.7/0.3): https://docs.rs/crate/rectilinear/0.7.0/source/README.md
11. CUPID: Leveraging ChatGPT for More Accurate Duplicate Bug Report Detection: https://arxiv.org/abs/2308.10022
12. Sentence-Transformers, Retrieve & Re-Rank: https://sbert.net/examples/applications/retrieve_rerank
