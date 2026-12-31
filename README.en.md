<p align="center">
  <img src="packages/dsh-memory-plugin/assets/icon.svg" width="84" height="84" alt="Personal Agent icon">
</p>

<h1 align="center">Personal Agent</h1>

<p align="center">
  <strong>Personal Agent — a modular personal-agent upgrade suite built on DSH 0.4+ and MCP</strong><br>
  First published core foundation (Beta): cross-tool long-term memory <code>pa-memory</code> v0.2.2
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-pa-memory"><img alt="npm dsh-pa-memory" src="https://img.shields.io/npm/v/dsh-pa-memory?label=dsh-pa-memory&color=4f46e5"></a>
  <a href="https://www.npmjs.com/package/pa-memory-mcp"><img alt="npm pa-memory-mcp" src="https://img.shields.io/npm/v/pa-memory-mcp?label=pa-memory-mcp&color=7c3aed"></a>
  <a href="https://www.npmjs.com/package/pa-memory-core"><img alt="npm pa-memory-core" src="https://img.shields.io/npm/v/pa-memory-core?label=pa-memory-core&color=0f766e"></a>
  <img alt="Node.js 22.19+" src="https://img.shields.io/badge/Node.js-%E2%89%A522.19-339933">
  <img alt="DSH 0.4.0-rc.1+" src="https://img.shields.io/badge/DSH-%E2%89%A50.4.0--rc.1-4f46e5">
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/License-Apache--2.0-blue"></a>
</p>

<p align="center"><a href="README.md">简体中文</a> | English</p>

---

Personal Agent is a modular personal-agent upgrade suite built on **DeepSeek Harness (DSH 0.4+) and standard MCP**. It aims to unify Chat (deep thinking and open discussion), Work (research, documents, office), Project (long-running multi-project follow-up), Code (coding and debugging), and proactive follow-up into one local-first, model-replaceable personal agent that can work with one person for years. It is not a small memory add-on for one chat window, nor is it a replacement for the agent runtime.

The first published core foundation (Beta) is the cross-tool long-term memory module **`pa-memory` v0.2.2** (`pa-memory-core` / `dsh-pa-memory` / `pa-memory-mcp`): the DSH plugin and any stdio MCP-capable agent share one local memory store. Cross-vendor cloud and web connectors (ChatGPT / Google, etc.), the deep-thinking enhancement that lets DeepSeek think longer and from multiple angles, rich Markdown / Office experience, and the rest of the Personal Agent modules are still planned — see [Module map](#personal-agent-module-map) and [`VISION.md`](VISION.md). Planned capabilities are never presented as shipped.

[Quick Start](#quick-start) · [Why memory first](#why-start-with-memory) · [Features](#features) · [How It Works](#how-it-works) · [Configuration](#configuration) · [Privacy and Data](#privacy-and-data) · [FAQ](#faq) · [Development](#development) · [Module map](#personal-agent-module-map) · [Community](#community)

---

## Quick Start

> The installation and usage below cover the published P0 long-term memory module (`pa-memory` v0.2.2) only; the other modules are not released yet. For the full positioning, see [`VISION.md`](VISION.md).

Requirements: **Node.js ≥ 22.19** (Node 24 recommended; uses built-in `node:sqlite`, no Python or C++ toolchain) and **DSH ≥ 0.4.0-rc.1** (not needed when you only use MCP).

### 1. DSH plugin

1. Open DSH → **Plugins** → **Add plugin** → **Install third-party plugin**.
2. Enter `dsh-pa-memory` in the “package or address” field, click **Install**, and restart DSH when prompted.
3. Open **Settings → Long-Term Memory**, or type `/memory status` in a chat to confirm it is loaded.

The plugin package bundles the matching `pa-memory-core`, so there is nothing to clone, build, or install separately.

> Offline? Run `npm run pack:release` and paste the absolute path of `release/dsh-pa-memory-0.2.2.tgz` into the same field.

### 2. Other agents (MCP)

All you need is Node.js and `npx` — DSH is not required. Any agent that supports standard stdio MCP can connect through `pa-memory-mcp` and reads/writes the same `~/.dsh/pa-memory/memory.db` as DSH by default.

Send the prompt below to your agent and let it configure the connection:

```text
Please connect this agent to the local long-term memory MCP server pa-memory-mcp: first verify Node.js >= 22.19 and that npx -y pa-memory-mcp --help works; add a stdio MCP server named pa-memory with command npx and args ["-y", "pa-memory-mcp", "--source", "mcp"] (if npx cannot be launched directly on Windows, use command cmd and args ["/c", "npx", "-y", "pa-memory-mcp", "--source", "mcp"]); if this agent supports Skills, install the repository's skills/pa-memory directory; restart or reload the MCP connection, call memory_status to verify, and report which config file you changed, whether the connection succeeded, and the storage path it returned. Do not delete or modify ~/.dsh/pa-memory.
```

For manual setup steps and troubleshooting, see [`docs/cross-tool-setup.md`](docs/cross-tool-setup.md).

### 3. Verify all clients share one store

- DSH: `/memory status` shows counts and the storage path.
- Other agents: call `memory_status`; the session, memory-unit, and dossier counts should match DSH.
- Anything recorded from one client is immediately searchable from the others — no export, import, or sync daemon.

---

## Why start with memory

Long-term memory is Personal Agent's P0 first foundation module and currently the only published, installable one. It first answers whether an AI can genuinely remember a person across models, tools, and time; see the [Module map](#personal-agent-module-map) at the end for the full scope.

- **One core, many clients.** The DSH plugin and the MCP server both run on `pa-memory-core`: the same storage, retrieval, Dreaming, and forgetting rules. Session sources differ; the memory store is the same.
- **Verbatim turns are evidence; summaries are only an index.** Layer 0 keeps immutable raw turns (with `thinking` / `reasoning` blocks stripped). Distilled units bind real `[session:turn]` coordinates and speaker tags `U@` / `A@`, so unconfirmed assistant output never silently becomes a user decision.
- **No extra model calls during everyday chat.** Hot context is injected as a stable system-prompt prefix (`order: 50`, `interpolate: false`) that can hit prompt cache. Search, dossier expansion, and verbatim reads are entirely local. Only idle Dreaming calls your configured model.
- **White-box, deletable, portable.** Memories live in your SQLite database with a readable Markdown mirror. `forget` deletes derived records, redacts raw turns, and writes a permanent tombstone in one transaction; re-running Dreaming cannot resurrect it.
- **Model- and vendor-agnostic.** No proprietary memory API. Dreaming defaults to the current DSH model but accepts a dedicated provider/model/endpoint; Embedding can be disabled or pointed at any OpenAI-compatible service.

```mermaid
flowchart TB
    subgraph clients["Your clients"]
        DSH["DeepSeek Harness<br/>dsh-pa-memory plugin"]
        CC["Claude Code"]
        CX["Codex CLI / other MCP clients"]
    end
    DSH -->|"Cordis plugin API"| CORE["pa-memory-core<br/>one core · zero third-party runtime dependencies"]
    CC -->|"stdio MCP · pa-memory-mcp"| CORE
    CX -->|"stdio MCP · pa-memory-mcp"| CORE
    CORE --> DB[("memory.db<br/>SQLite WAL + FTS5")]
    CORE --> MIRROR["mirror/<br/>Markdown mirror"]
    CORE -.->|"Dreaming / Embedding only"| LLM["Your configured model service"]
```

---

## Features

### The automatic memory loop

| Stage | What happens |
|---|---|
| **Capture (0 LLM)** | Listens to DSH session events and stores user/assistant text from main sessions only; sub-agent sessions are skipped and thinking blocks are stripped. |
| **Hot context (0 LLM)** | New sessions receive the core profile, collaboration rules, explicit Bio, dossier directory, and a recent 21-day verbatim window. `interpolate: false` keeps user text from breaking the prompt template. |
| **On-demand recall (0 LLM)** | The model searches locally with `memory_search` → `memory_open` / `memory_read_turns`, instead of stuffing the whole store into context. `excludeSessionId` prevents the current session's own words from being recalled as history. |
| **Idle Dreaming** | After a completed turn and 5 idle minutes, unprocessed sessions run through a 0-LLM noise gate (small talk, pure setup/error dumps are skipped), then the model distills memory units and merges dossiers. |
| **Forgetting** | An explicit “forget X” writes a permanent tombstone, cascades deletions across units/Bio/seeds, redacts raw turns, and updates indexes. |

### DSH panel: Settings → Long-Term Memory

| Tab | What you can do |
|---|---|
| **Overview & Cost** | Session/raw-turn/unit/dossier counts, last Dreaming time, and module-only token/cost/quota estimates (read-only integration with `dsh-cost-meter`, falling back to built-in reference prices). |
| **Live Dossiers** | Current state, locked metrics, timeline, and open gaps for every topic dossier. |
| **Memory Units** | Filter by tag (fact / correction / constraint / preference / plan / assistant output) or keyword, and open the supporting raw turns. |
| **Search Test** | Zero-token, model-free recall testing and ranking. |
| **Sessions / Forgetting** | Session distillation and noise-skip status, explicit Bio, tombstones, manual permanent forgetting. |
| **Settings** | Toggle automatic Dreaming, idle threshold and window parameters, billing mode, Embedding and dedicated dreaming model configuration with a connectivity test. |

### Slash commands (DSH)

| Command | Purpose |
|---|---|
| `/memory status` | Storage path, store counts, Embedding state, cumulative usage and cost/quota estimate |
| `/memory search <query>` | Zero-token local search |
| `/memory open <slug>` | Expand a live dossier |
| `/memory dream [--force]` | Trigger background consolidation manually (`--force` to re-merge) |
| `/memory forget <term>` | Permanent forgetting with a resurrection-proof tombstone |
| `/memory refresh` | Re-export the Markdown mirror and clear the hot-context cache |

### Tools

**Registered in the DSH plugin (4, called on demand by the DSH model)**:

| Tool | Purpose |
|---|---|
| `memory_search` | Hybrid memory search with attribution tags, dates, `[session:turn]` coordinates, and 1-hop dossier links |
| `memory_open` | Expand a live dossier (`all / current / metrics / timeline / gaps`) |
| `memory_read_turns` | Read verbatim turns by session and turn range (hard cap: 10 turns / 3200 chars) |
| `memory_bio` | Explicit `save / update / forget`, only when the user asks for it |

**Exposed by the MCP server (7, for other agents)**:

| Tool | Purpose |
|---|---|
| `memory_context` | Hot-context baseline (profile, rules, Bio, dossier directory, workspace-matched dossiers, recent turns) |
| `memory_search` | Hybrid search, accepts `exclude_session_id` |
| `memory_open` | Expand a live dossier |
| `memory_read_turns` | Verbatim turns with a `next_start_turn` paging hint |
| `memory_bio` | Explicit `save / update / forget` |
| `memory_record` | Append key conclusions to Layer 0 for later Dreaming (does not write memory units directly) |
| `memory_status` | Store size, Embedding status, and cumulative usage |

Resources: `pa-memory://hot-context`, `pa-memory://dossier/<slug>`.

---

## How It Works

### Three memory layers

| Layer | Contents | Notes |
|---|---|---|
| **Layer 0 · Raw experience** | `raw_turns` | Immutable conversation transcript with `session_id`, `turn_idx`, `U@`/`A@`, and timestamps; `forget` redacts it and marks `redacted`. |
| **Layer 1 · Memory units** | `memory_units`, `bio_items`, `seed_pool`, `tombstones` | Atomic memories with tags, speaker, epistemic status, validity, optional vectors, and evidence coordinates; plus explicit Bio, seed pool, and permanent tombstones. |
| **Layer 2 · Live dossiers** | `dossiers`, `dossier_links` | Evolving topics/projects with current state, locked metrics, timeline, open gaps, triggers, and links. |

The database lives at `~/.dsh/pa-memory/memory.db` by default (`WAL`, `foreign_keys = ON`, `busy_timeout = 5000`); the Markdown mirror is exported to `~/.dsh/pa-memory/mirror/`. See [`docs/memory.md`](docs/memory.md) for table and field details.

### What happens to a conversation

```text
turn ──(0 LLM)──▶ raw_turns ──(5 idle min / manual)──▶ noise gate ──▶ Dreaming
                                                                 │
                                                                 ├▶ memory_units ([session:turn], U@/A@)
                                                                 ├▶ dossiers (state / locked metrics / timeline / gaps)
                                                                 └▶ mirror/*.md (white-box mirror)
new session ──▶ stable-prefix hot context (no extra model call)
               └─ details on demand: memory_search → memory_open / memory_read_turns
```

- **Retrieval**: Chinese bigram/trigram FTS5 indexes plus optional Embedding cosine similarity; a unit hit links to its dossier, with raw excerpts only as a fallback.
- **Dreaming guardrails**: long turns are chunked without silent truncation; evidence and speaker attribution are enforced; expired unverified plans get `[EXPIRED_PLAN]`; `content_hash` makes consolidation incremental and idempotent.
- **Concurrency**: DSH and multiple MCP processes share one WAL database with short write transactions and no long-held locks.
- **Credentials**: API keys entered in Settings are written to the `refs:` section of `~/.dsh/.credentials.yaml`; `ui-prefs.json` holds no plaintext keys and the UI only shows a masked summary.

Architecture details: [`docs/architecture.md`](docs/architecture.md).

---

## Configuration

Most options live in **Settings → Long-Term Memory → Settings**. Changes are saved to `<storageDir>/ui-prefs.json` and take effect without a restart (Embedding, Dreaming toggle, idle threshold, billing mode, and more).

Static defaults for a profile's `cordis.patch.yml`:

| Field | Type | Default | Description |
|---|---|---|---|
| `enabled` | boolean | `true` | Enable/disable the plugin |
| `storageDir` | string | `~/.dsh/pa-memory` | Memory directory (empty follows `DSH_HOME`) |
| `autoDreamEnabled` | boolean | `true` | Run Dreaming after idle |
| `autoDreamIdleMs` | number | `300000` | Idle trigger (ms, default 5 minutes) |
| `dreamingProvider` | string | `""` | Dreaming model provider (empty follows the host default) |
| `dreamingModel` | string | `""` | Dreaming model id (empty follows the host default) |
| `dreamingBaseUrl` | string | `""` | Optional OpenAI-compatible endpoint for a dedicated dreaming model |
| `dreamingApiKeyEnv` | string | `""` | Credential/env name for the dedicated dreaming model key |
| `billingMode` | string | `auto` | Cost display: `auto` (uses `dsh-cost-meter`) / `official_cny` / `plan_quota` |
| `priceTier` | string | `auto` | Official pricing tier: `auto` / `off_peak` / `peak` |
| `recentWindowDays` | number | `21` | Days of recent verbatim turns in hot context |
| `coreProfileMaxChars` | number | `5500` | Character cap for the long-term profile |

```yaml
- id: dsh-pa-memory
  name: dsh-pa-memory
  config:
    enabled: true
    autoDreamEnabled: true
    billingMode: auto
```

**Embedding (optional, off by default)**: Chinese FTS5 works out of the box. For recall across different phrasings, choose the free SiliconFlow preset `BAAI/bge-m3` in Settings (do not pick the paid Pro variant), or enter any OpenAI-compatible Embeddings endpoint and save the API key; run the connectivity test to apply it live. The MCP server reuses the same `ui-prefs.json` and credential store. Environment overrides: `PA_MEMORY_EMBEDDING_BASE_URL`, `PA_MEMORY_EMBEDDING_MODEL`, `PA_MEMORY_EMBEDDING_API_KEY_ENV`, `PA_MEMORY_EMBEDDING_DIMENSIONS`.

**Custom MCP store path**: `--storage-dir <path>` takes precedence over `PA_MEMORY_DIR`; with neither, the default is `~/.dsh/pa-memory`. The plugin side uses `storageDir`. Point every client at the same directory to share one store.

---

## Privacy and Data

**Stored locally by default:**

- `~/.dsh/pa-memory/memory.db` — SQLite store (raw turns, memory units, dossiers, Bio, tombstones, usage stats)
- `~/.dsh/pa-memory/mirror/` — readable Markdown mirror
- `~/.dsh/pa-memory/ui-prefs.json` — UI preferences (no plaintext API keys)
- `refs:` in `~/.dsh/.credentials.yaml` — API keys saved from Settings (managed by the DSH credential store)

**What leaves your machine** (stated plainly):

1. **Dreaming** sends pending session content to the model you configure (the current DSH model by default, or a dedicated `dreamingProvider / dreamingModel / dreamingBaseUrl`).
2. **Embedding**, when enabled, sends text to the embedding provider you configure; when disabled, everything stays on local FTS5.
3. **Tool results**: after Claude Code / Codex calls MCP, returned memory excerpts enter that client's model context under that client's data policy.

Automatic outbound redaction and `normal / local-only / off-the-record` privacy tiers are **not implemented yet** (P0 roadmap). Until then, do not paste API keys, ID numbers, bank card numbers, or other secrets into conversations. What is implemented: local storage, credential-store isolation, and permanent tombstones. **Uninstalling the plugin does not delete the store** — remove `~/.dsh/pa-memory/` manually to erase everything, or use `/memory forget <term>` / the Sessions & Forgetting tab. To back up or migrate, copy the whole `~/.dsh/pa-memory/` directory and point clients at the new location.

---

## Compatibility and limitations

| Component | Version | Requirements |
|---|---|---|
| `dsh-pa-memory` | 0.2.2 | DSH `>=0.4.0-rc.1 <0.5.0-0`, Node.js `>=22.19.0` |
| `pa-memory-mcp` | 0.2.2 | Node.js `>=22.19.0`; stdin/stdout JSON-RPC 2.0 (newline-delimited JSON and `Content-Length`), protocol versions `2025-03-26` / `2024-11-05` |
| `pa-memory-core` | 0.2.2 | Node.js `>=22.19.0`; zero third-party runtime dependencies |

Verified on **Windows, Node.js 24.19.0, DSH Desktop 0.4.1-alpha.1** (build, packaging, isolated install, tests). macOS / Linux and DSH Web / CLI have not been tested one by one yet.

**Known limitations (not pretending otherwise):**

- Automatic privacy redaction, outbound regex/vocabulary redaction, three privacy tiers, and old-store cleanup remain on the P0 roadmap.
- Long-horizon incremental quality is still being measured: dossier merging and conflict resolution after dozens of new sessions need more real-world samples; current evaluation comes from historical imports and short-term use.
- Pure FTS5 has limited recall for completely reworded queries; whether the free Embedding preset improves it consistently has not been formally benchmarked yet.
- The management panel currently has a Chinese-only UI.
- Cost and quota numbers are **estimates** based on `dsh-cost-meter` or built-in reference prices; your provider's bill is authoritative.

---

## FAQ

**I restarted DSH after installing, but Settings has no “Long-Term Memory”.**

Check Node.js and DSH versions against the table above, and confirm `dsh-pa-memory` is installed and enabled in Plugins. Fully quit and restart DSH. If you installed a local package produced by `npm run pack:release`, make sure you entered the absolute path to `release/dsh-pa-memory-0.2.2.tgz`.

**I previously installed it from a local directory link; how do I switch to the npm package?**

Uninstall the existing `dsh-pa-memory` in Plugins, then add it again via Plugins → Add plugin → Install third-party plugin by entering `dsh-pa-memory`, and restart. Memory data lives in `~/.dsh/pa-memory/`, not in the plugin directory, so nothing is lost.

**I just chatted for a few lines — why does `/memory status` show nothing distilled yet?**

Automatic Dreaming triggers after 5 idle minutes by default. Very short small talk or pure troubleshooting noise is skipped by the 0-LLM gate. Run `/memory dream` to test immediately.

**Which embedding model should I use?**

Use the free preset `BAAI/bge-m3` in Settings — not the paid `Pro/BAAI/bge-m3`; any OpenAI-compatible Embeddings endpoint also works.

**Why doesn't the model always consult memory?**

Memory tools are on-demand and not forced every turn. For past experiences, project decisions, and numbers the model calls `memory_search` / `memory_open` / `memory_read_turns`; for pure general questions or sufficient current context it does not.

**Does uninstalling delete my memories?**

No. Uninstalling the plugin or removing the MCP entry leaves `~/.dsh/pa-memory/` untouched so you can reinstall later and continue.

**Does my data leave this machine?**

See [Privacy and Data](#privacy-and-data). Storage is local by default; Dreaming and Embedding send the relevant content to the model provider you configure, and MCP tool results enter the calling client's model context.

---

## Development

```bash
npm install
npm run build                  # build core, plugin, and MCP
npx tsc -p tsconfig.tests.json # compile tests
npm test                       # run tests
npm run pack:release           # produce three standalone .tgz files in release/
```

| Package | npm name | Role |
|---|---|---|
| [`packages/memory-core`](packages/memory-core) | `pa-memory-core` | The single core: SQLite + WAL, Chinese FTS5, optional vectors, hot context, Dreaming, tombstones, Markdown mirror, importers |
| [`packages/dsh-memory-plugin`](packages/dsh-memory-plugin) | `dsh-pa-memory` | Native DSH 0.4+ plugin: hot-context injection, 4 tools, `/memory` commands, 6-tab UI, credentials and cost integration |
| [`packages/memory-mcp`](packages/memory-mcp) | `pa-memory-mcp` | Standard stdio MCP server: 7 tools + resources, reusing DSH's Embedding and credential configuration |
| [`skills/pa-memory`](skills/pa-memory) | — | Memory discipline skill and config templates for Codex / Claude Code |

**About standalone installs**: the release tarballs of `dsh-pa-memory` and `pa-memory-mcp` each bundle the same version of `pa-memory-core` via `bundledDependencies`, so either package installs alone in an empty directory with no monorepo or local `file:` dependency. `pa-memory-core` is also published separately for direct use in other projects. When the core version changes, bump all three packages and re-run `npm run pack:release`.

`pack:release` verifies that each tarball actually contains the bundled core and `LICENSE`. Publish those tarballs directly (not the package folders, or `bundledDependencies` will be left out) in the order `pa-memory-core` → `pa-memory-mcp` / `dsh-pa-memory`. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for contribution flow and [`AGENTS.md`](AGENTS.md) for repository guardrails.

---

## Personal Agent module map

Long-term memory is Personal Agent's P0 first foundation, not the whole product. See [`VISION.md`](VISION.md) for the complete blueprint, hard constraints, and evaluation approach, and [`TODO.md`](TODO.md) for the actionable list:

| Priority / status | Module | Now and target |
|---|---|---|
| **Shipped v0.2.2 (Beta)** | **Unified long-term memory** `pa-memory` | Local SQLite, Layer 0 verbatim evidence, hot context, on-demand retrieval, Dreaming, tombstones, DSH plugin + MCP cross-tool sharing. Deeper attribution safeguards, multi-granular recall, and metric locks are still being built. |
| **P0 (highest priority; partly planned)** | **Memory privacy sovereignty** | Outbound local redaction, local pseudonym/codename gateway (bidirectional, per-platform switches), `normal / local-only / off-the-record` privacy tiers, old-store scan and cleanup; a P0 hard requirement of unified long-term memory. |
| **P1 (planned)** | **Deep-thinking enhancement** | Without changing model weights, a DSH thinking plugin + agent orchestration drives multi-angle decomposition, counter-arguments, evidence/tool verification, and independent review on complex problems; on-demand trigger under a total cost ceiling. |
| **P1 (planned)** | **General personality & weak-model behavior correction + program-level supervision** | Configurable general framework for risk aversion, unauthorized overreach, blind certainty / fake completion / defensive filler, swaying under challenge, and dead loops; includes a three-state mode lock, timeout/exit-code checks, circuit breakers, and manual takeover. |
| **P1 (planned)** | **Multi-plugin conflict scheduling governance** | Inventory prompts/tools/ordering; scenario-based dynamic trimming of tools and prompts; separate invisible background middleware from explicit tools; priority and mutual-exclusion arbitration; push host-level pieces upstream to DSH. |
| **P1 (later-discussion addition)** | **Free threads + project spaces + concurrent dialogue governance** | Folder-free free threads; path-independent `project_id`; archive inactive projects and pause their scheduled checks; `subagent_fork` concurrency; ~93% context handoff; separation of final, process, and history documents. |
| **P2 (planned)** | **Proactivity & background tasks** | Thin layer on DSH's native `dsh-schedule`: 0-token preflight, dedupe ledger, completion closure; distinguish casual mentions from confirmed tracking and research from authorized execution; offline persistence and recovery; explicit authorization for proactive actions; transparent execution. |
| **P2 (planned)** | **Cross-platform connectors + multi-agent collaboration** | Multi-device cloud sync/backup; web connectors for ChatGPT Work, Gemini Task, and other web AIs so all vendors share one memory bidirectionally without manual transfer; DSH as a hub for external agents with goals, rounds, budgets, structured reports, isolated workdirs, and approval boundaries. |
| **P2 (planned)** | **Intelligent UI + AI-native office + interaction surface** | On-demand interactive UI under scheduling and cost gates; rich Markdown + renderer/editor, Office export and viewer; draggable overlay widgets; acceptance based on real end-to-end UX. |

> Except for the first row (`pa-memory` v0.2.2), every module above is planned or under design and is not shipped.

---

## Community

Join the Personal Agent co-creation group to report issues, share counterexamples, or discuss next steps.

![Personal Agent community QR code](assets/community-qr-2027-01-07.png)

> This QR code is valid for 7 days, until 2027-01-07. If it has expired, open an [issue](https://github.com/AIxiaolong275/personal-agent/issues) for the latest invite.

---

## License

[Apache-2.0](LICENSE).
