# Personal Agent

English | [简体中文](README.md)

> A local-first, memory-auditable general-purpose personal Agent that can actually use tools to get things done.

**Status: early prototype + public design phase.**

This is not a finished product, nor a feature list. This repository currently contains a mix of:

- prototypes that already run;
- architectures under validation;
- ideas not yet implemented.

We clearly distinguish these three, and never present design as done.

---

## Why we're building this

Existing Agents are not merely "not remembering well enough" — they are disconnected in six places:

1. **Disconnected memory**  
   Either chat summaries distort over time, or ever-growing piles of Markdown files with stale, contradictory, and duplicated entries left unmanaged. Neither gets back to the original words.

2. **Disconnected contexts**  
   Study, coding, work, and life are split into different apps, modes, personas, and even memories.

3. **Disconnected evidence**  
   The Agent says it's done, but it may only have produced a page or a paragraph of copy — no real files, tests, or run results.

4. **Disconnected ownership**  
   Data, memory, and conversation history stay in the platform's hands; switch models or providers and your past can't come along.

5. **Disconnected identity**  
   Files and folders become de facto identities; rename or move one and historical references and associations break.

6. **Disconnected expression**  
   Chinese tasks are forced to reason in English; tool names and prompts tie down the way of thinking too.

Looking further ahead, we want more than an efficiency tool:

> An Agent that can accompany a person for many years and truly understand their experiences, relationships, and judgment — not a chat box that starts from zero every time.

Personal Agent aims to fix these disconnections, not to build another chat interface.

---

## What it is

> **A general-purpose personal Agent kernel + scenarios you define yourself.**

The general kernel handles: tasks, tools, resources, artifacts, versions, memory, permissions.

A scenario is a combination you define for a kind of work: which capabilities to use, which resources to view, how the interface is laid out, how memory is used, and when to proactively remind you.

**Learning is just one example scenario, not the product itself.**  
Anyone can use general scenarios directly, or define scenarios for themselves; scenarios share the same tasks, resources, and memory.

### More than chat: three kinds of artifacts

| Artifact | Examples | Why |
|---|---|---|
| Interactive components | quiz cards, forms, charts, comparison cards | Operate directly in the conversation — no back-and-forth descriptions |
| Documents / slides / spreadsheets | Word, PPT, Excel, PDF | Real files you can open, edit, and export |
| Viewers | documents, spreadsheets, slides, images, diffs | See with your own eyes what "done" looks like, and remember where you left off |

### Five differentiators

| Differentiator | Meaning |
|---|---|
| Customizable scenarios | Study, coding, and writing are not hardcoded product modes; users compose their own scenarios and can share or install them |
| Memory continuous across scenarios | Switching scenarios doesn't switch persona or lose context; people, projects, goals, and decisions stay connected |
| Resources separate from paths | Folders are just locations, not identities; moving, renaming, or sharing across projects won't break |
| Evidence-based completion | Coding is verified by tests and diffs, documents by real artifacts, learning by whether the user can do it independently |
| Artifacts aren't web pages | Output components when interaction is needed, DOCX/PPTX/XLSX when files are needed; all can be opened and inspected |

---

## What runs today

> The following capabilities work in the author's local prototype; this repository publishes docs first — source code is not yet included.

| Capability | Status |
|---|---|
| Single-process app with in-process Codex | Available |
| Direct DeepSeek Responses API connection | Available |
| Chat, streaming output, stop generation | Available |
| Tool calls, file read/write, command execution | Available |
| Textbook / document import and parsing | Available |
| Study records, plans, review items | Example scenario prototype |
| Cost and token logging | Available |
| Long-term memory kernel | Early, still being validated in design |
| Scenario system (user-defined) | In design |
| Interactive components (Intelligent UI) | In design |
| Document / slide / spreadsheet generation | In design |
| Built-in viewer | In design |
| Multi-workspace resource identity | In design |
| Unified artifact versions and diffs | In design |
| Proactive behavior, multi-platform messaging | In design |

**Note**: items marked "In design" in the table are not yet implemented and should not be treated as existing features.

---

## Architecture overview

```text
Chat / editor / wiki / calendar / messages
                │
                ▼
     Unified task & execution kernel
  goal · plan · act · approval · stop · resume · verify
                │
     ┌──────────┼──────────┐
     ▼          ▼          ▼
  Scenarios   Resources &   Automated
  composition artifacts    runs
                │
                ▼
     Context & long-term memory kernel
  raw experiences / evidence / wiki / on-demand recall
                │
                ▼
  local SQLite · files · Codex · models · channels
```

What matters is not "having many features" but that all these parts share the same set of tasks, resources, versions, and memory.

---

## Design invariants

These are constraints the project must not break:

1. Raw events and derived understanding are kept separate.
2. Resource identity is not a file path.
3. Conversations, code, and documents can be restored separately or together.
4. Memory must have evidence; the model cannot write facts out of thin air.
5. When current understanding changes, history is not tampered with.
6. Preferences and persona are hypotheses with counter-evidence, not permanent labels.
7. Forgetting must cascade to derived content, not merely hide it.
8. Proactive behavior checks local conditions first, then decides whether to invoke a model.
9. Without real artifacts or verification results, never claim completion.
10. Scenarios cannot create isolated memory stores or silently expand permissions.
11. Local-first, replaceable models, exportable data.

---

## How to get involved

At this stage, the most valuable contributions are not piling on features, but:

- **Challenge the design**: point out which assumption doesn't hold;
- **Bring a scenario**: describe what you want to use it for and where it falls short today;
- **Bring a counterexample**: give a reproducible failure;
- **Bring a design idea**: propose an approach, trade-offs, and failure scenarios for an open question;
- **Bring a UI or document sample**: show what Intelligent UI, Office AI, or the viewer should look like.

Implementation and evaluation will start after the architecture is finalized.

Please read first:

- [`VISION.md`](VISION.md): what we want to build;
- [`COMPETITIVE-NOTES.md`](COMPETITIVE-NOTES.md): who we learn from and what we fix;
- [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md): 8 big open questions we haven't figured out yet;
- [`CONTRIBUTING.md`](CONTRIBUTING.md): how to use Issues, Discussions, and PRs;
- [`COMMUNITY.md`](COMMUNITY.md): discussion channels, group QR code, and contact info;
- [`AGENTS.md`](AGENTS.md): repository notes for AI coding assistants.

---

## Join the group / discuss

![Personal Agent co-creation group](assets/community-qr.png)

Scan with WeChat or WeCom to join. The QR code is valid until **2026-11-30**; if expired, see [`COMMUNITY.md`](COMMUNITY.md) or open an Issue.

Long-term channels:

- **Issues**: concrete problems, counterexamples, use scenarios, architecture gaps;
- **Discussions**: directional, open-ended discussions.

---

## License

Apache-2.0.

The open-source projects we studied are for learning and comparison only; we do not copy their code. AGPL / custom-licensed projects are read only and do not enter this repository.
