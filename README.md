<div align="center">

**English** · [Español](README.es.md)

# Agent FSM Simulator

**Watch AI coding agents, subagents, 1000-agent fleets, agent swarms and git-worktree fleets run as finite state machines.**

See context fill up, delegation waves, compactions, loops, rate limits and cost, in real time and in your browser.

[![Live demo](https://img.shields.io/badge/demo-agent--fsm--simulator.vercel.app-000?logo=vercel)](https://agent-fsm-simulator.vercel.app)
[![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)](https://vite.dev)
[![Tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6e9f18?logo=vitest&logoColor=white)](https://vitest.dev)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

[**Try it live →**](https://agent-fsm-simulator.vercel.app) · [**▶ Watch the 2½-minute tour**](docs/demo.mp4) (Spanish UI) · [**▶ See Citripio Lab in action**](docs/citripio-demo.en.mp4)

<img src="docs/screenshot-solo.png" alt="An Opus orchestrator delegating a research task to four Sonnet subagents, with each agent's context ring, the state-machine diagram and the context timeline" width="100%" />

</div>

## Why

Agent harnesses (Claude Code, OpenCode, Codex CLI and others) hide most of what decides cost and success: how much context every turn re-reads, what a subagent brief costs, when compaction kicks in, why a model loops, and what breaks when you run hundreds of agents at once.

This simulator makes that visible. Every agent is a finite state machine that can only move along declared transitions, and every number on screen comes from a deterministic, seeded engine you can replay.

## Features

- **15 missions** built on real situations, each starting from a *naive harness*: the classic mistake for that case.
- **Live state machines.** An agent tree with context rings, a transition diagram, a context timeline and an event log.
- **Fleet mode** with up to 1000 delegated agents working off a database task table, with leases, retries, rate limits and checks.
- **Swarm mode:** identical pentest agents with no orchestrator, coordinating through a substrate, a shared graph DB and a chat, animated over the attack surface.
- **Orca mode:** parallel coding agents in git worktrees, drawn as a live git graph with setup, review, CI, merges, conflicts and the one human who reviews every diff.
- **17 model profiles** from Anthropic, OpenAI, Google and Chinese labs, each tagged official, reported or hypothetical. You can edit them in the *Model lab*.
- **Citripio Lab (experimental):** describe a task in your own words, find out what is missing, and export the result to your AI harness.
- **Import your own harness.** A local scanner reads your Claude Code, OpenCode or Codex setup. Nothing leaves your machine.
- **Benchmark** runs the same mission over many seeds for every model.
- **English and Spanish**, switchable at any time.
- **Runs fully in the browser**, as a static site: no backend, and no API keys needed.

## Quick start

Requires Node.js 22 or newer.

```bash
git clone https://github.com/devjaime/agent-fsm-simulator.git
cd agent-fsm-simulator
npm install
npm run dev
```

Then open http://localhost:5173.

| Script | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm test` | Run the engine, import and scanner tests |
| `npm run build` | Type-check and build the static site into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run scan` | Snapshot your local agent harness into `harness-profile.json` |
| `npm run companion` | Optional: let Citripio Lab use your own Codex sign-in, on this computer only |
| `npm run record` | Re-record the tour video and fleet screenshot in `docs/` |
| `npm run record:lab` | Re-record the Citripio Lab video in `docs/` |

## How to play

1. **Pick a mission** and the models for the orchestrator and its subagents.
2. **Tune the loadout and the harness.** The loadout covers skills, MCP servers, plugins, subagent definitions, commands and hooks. The harness covers delegation policy, auto-compaction, prompt caching, tool search, the turn limit and the budget.
3. **Press Play.** Click any agent to inspect it.
4. **Earn up to three stars:** one for finishing, one for staying under the cost goal, one for staying under the time goal.
5. **Run Benchmark** to compare every model on the same mission.

Keyboard: `Space` play/pause · `S` step · `R` reset · `Esc` close dialogs.

### Single-agent missions

| # | Mission | What it teaches |
|---|---|---|
| 1 | Quick fix | Small, understood tasks don't need subagents: a brief plus a cold start costs more. |
| 2 | Multi-module feature | Independent units with disjoint files parallelize well; only summaries return. |
| 3 | Research fan-out | Reading-heavy work belongs in subagents: pages land in *their* context. |
| 4 | Log bomb | One huge tool result can end a run, or tax every later turn. |
| 5 | Flaky loop trap | Without a loop guard, models retry the same failing fix. |
| 6 | MCP overload | 30 MCP servers ≈ 130k tokens of tool schemas re-sent every turn. |
| 7 | Migration marathon | Long-horizon work needs delegation, compaction and a sane turn limit together. |

## Fleet mode

<img src="docs/screenshot-fleet.png" alt="Fleet mode: a grid of 1000 database rows colored by status, the row's state machine, its history and the task table chart" width="100%" />

Fleet missions model hundreds of delegated agents working off a task table in a database. They are inspired by the release-triggered fuzzing agents in Lauren Tan's talk *[All Code Is Slop (Except Mine)](https://www.youtube.com/watch?v=O_zcc6Xl12g)* (AI Engineer). The talk's ideas behind them: "one correction, one check", and a ~0.5% revert rate at scale.

| Concept | In the simulator |
|---|---|
| Task table | Each row has its own FSM: `pending → claimed → checking → merged / reverted / dead`. |
| Dispatcher | A code queue (`SKIP LOCKED`), or an LLM that reads every report into its context and can overflow. |
| Claims | Atomic `UPDATE … RETURNING`, or a racy read-then-update that duplicates work. |
| Leases | Crashed agents strand rows unless a lease and heartbeat return them to the queue. |
| Retries | Max attempts, then dead letter. Unlimited retries let poison rows burn budget. |
| Rate limits | Provider tokens per minute; cache reads don't count. Naive 429 retries get the fleet blocked, backoff doesn't. |
| Checks | A recurring mistake handled by nothing, a prose rule in every prompt, or a deterministic lint rule. CI catches most bugs. |
| Reverts | Escaped bugs and mistakes are reverted after merge; each mission caps the revert rate. |

| # | Mission | Rows | Goals | Naive setup |
|---|---|---|---|---|
| 8 | Release fuzz swarm | 300 | ≥85% delivered, ≤$60, ≤5% reverts | No backoff, no checks |
| 9 | One correction, one check | 200 | ≥90% delivered, ≤$30, ≤2% reverts | Prose rule instead of a lint rule |
| 10 | 1000 tasks in the database | 1000 | ≥95% delivered, ≤$150, ≤3% reverts | LLM dispatcher, racy claims, no lease, unlimited retries, no backoff |

## Swarm mode

<img src="docs/screenshot-swarm.png" alt="Swarm mode: eight identical agents moving over the attack-surface graph, with claim rings, chat messages, found vulnerabilities and leader crowns" width="100%" />

Swarm missions run a pentest of a staging app, after José Ramón Palanco's talk *[Cómo funciona un enjambre de agentes de IA para hacer pentest](https://www.youtube.com/watch?v=EgFQXsGoC5Q)*. The attack surface is a graph (hosts, ports, endpoints, forms, parameters, files) with hidden vulnerabilities, some of which need an artifact (a valid user ID, a session, an API key) that another node leaks.

| Concept | In the simulator |
|---|---|
| Specialists | An orchestrator routes each node to a recon, injection, client-side or access-control agent, which only tests what its skill expects there. |
| Identical agents | Every agent maps and tests everything it touches, with less context. |
| Substrate | Before acting, an agent checks whether someone already claimed the node. Off = duplicated work. |
| Shared graph DB | One map of findings for everyone. Off = each agent retests what others did. |
| Chat | An agent asks for a missing artifact and whoever saw one answers; stuck agents get ideas. Every message costs context. |
| Leaders (v2) | An agent that finds something pulls the swarm toward that area; the swarm deposes leaders that stop paying off. |

| # | Mission | Goals | Naive setup |
|---|---|---|---|
| 11 | Specialists vs identical agents | ≥70% found, ≤$12, ≥60% chained in ≤600 s | Orchestrator with specialists |
| 12 | Swarm without a substrate | ≥75% found, ≤$12, ≥60% chained in ≤600 s | No substrate, no shared DB, no chat |

## Orca mode

<img src="docs/screenshot-orca.png" alt="Orca mode: a live git graph with main and one lane per worktree moving through setup, review, CI and merge, the human reviewer and the disk meter" width="100%" />

Orca missions follow the use cases of [Orca: una flota de agentes con git worktrees](https://jaimehernandez.dev/blog/2026-12-13-orca-flota-agentes-worktrees). Each task gets its own git worktree and moves through `queued → creating → setup → working → review → CI → merging → merged → archived`, with `conflict`, `reported` and `failed` on the side.

| Concept | In the simulator |
|---|---|
| Isolation | One worktree per task, or every agent in one folder: half-finished edits get clobbered and dev servers fight over the port. |
| `setupAgentStartupPolicy` | `start-immediately` runs commands before dependencies are installed; `wait-for-setup` does not. |
| `worktree.sharedDirectories` | Linked `node_modules`: seconds of setup and no 450 MB copy per worktree. |
| Code boundaries | Worktrees isolate the work, not the integration: overlapping files conflict at merge. |
| Review | One human reads every diff. Careful review sends notes back (annotate); a rubber stamp merges bugs. |
| Permissions | Yolo runs risky commands unasked; Manual asks you first. |
| Coordinator | Ends its turn and is woken by `worker_done`, or polls the workers' terminals and pays for it. |

| # | Mission | Goals | Naive setup |
|---|---|---|---|
| 13 | Feature split three ways | all 3 merged, ≤$2, ≤600 s with no bug on main and no incident | Shared folder, start-immediately, overlapping split, Yolo |
| 14 | Best of N | one real fix merged, ≤$2, ≤330 s, clean | N = 1, rubber stamp |
| 15 | Checkout QA with a coordinator | 4 good reports, ≤$1.40, ≤400 s | Polling coordinator, shared folder |

## Citripio Lab

> Think in human language. Compile for AI agents.

<img src="docs/screenshot-citripio.jpg" alt="Citripio Lab with a request on the left, follow-up questions in the middle and the compiled prompt on the right" width="100%" />

Open **Citripio Lab** in the top bar (or add `#citripio` to the address).

1. **Describe what you want**, however incomplete. Six examples are included.
2. **Answer what matters.** Citripio flags vague words, unclear references, contradictions and missing context, and asks up to five questions per round.
3. **Review the interpretation.** Each item is labeled as yours, from your files, inferred or needing confirmation. Accept, edit or reject each one, then approve the result.
4. **Export** to Markdown, JSON, YAML, an Agent Skill or files for Claude Code, Codex, Gemini CLI, OpenCode, Copilot and Cursor, one by one or as a ZIP.
5. **Compare** the original and the compiled prompt in the simulator. The engine doesn't read the prompts, and every number is labeled as counted, estimated or simulated.

It works offline, using rules. You can also connect an API key, a local model or Codex (through a local companion), or paste the request into your own client. You always see what will be sent before it goes out.

[**▶ Watch the demo**](docs/citripio-demo.en.mp4) ([in Spanish](docs/citripio-demo.es.mp4)): from a one-line request to an exported package and a simulated run, using the offline engine. The recording script checks each step and fails if the page sends anything to another site.

> **Experimental.** The connections to OpenAI, Anthropic, Gemini, Ollama and LM Studio have only been tested with simulated responses. Codex was also tested with a real ChatGPT sign-in, on one short request. See [what was tested](docs/citripio/providers.md#what-was-tested).

### Citripio, the simple app

For people who are not technical: say or type what you want, tap **Create my prompt** and copy it. The prompt keeps your words in order and tells the AI to ask about whatever is missing.

Open [`/prompt/`](https://agent-fsm-simulator.vercel.app/prompt/) and install it if you like:

- **Android and desktop Chrome or Edge:** tap *Install* in the app, or use the browser's own option.
- **iPhone and iPad:** tap *Share*, then *Add to Home Screen*.

Once opened, it works offline, and it neither stores nor sends what you write. Dictation is the exception: the browser turns your voice into text, and may send it to its own service and need a connection.

Read more: [architecture](docs/citripio/architecture.md) · [providers](docs/citripio/providers.md) · [privacy](docs/citripio/privacy.md) · [examples](docs/citripio/examples.md)

## Simulate your own harness

`npm run scan` reads your local agent configuration and writes `harness-profile.json`. In the app, use **My harness → Import my harness** or drop the file on the card. Every mission then runs with your real setup: the loadout sliders lock to the measured counts, and the startup-context breakdown uses the measured sizes.

| Harness | What is read |
|---|---|
| Claude Code | `CLAUDE.md` (user and project), `skills/*/SKILL.md`, `agents/*.md`, `commands/**/*.md`, `settings.json` hooks and enabled plugins, MCP servers from `~/.claude.json` and `.mcp.json` |
| OpenCode | `opencode.json(c)` (mcp, agent, command, plugin), skill, agent and command folders, `AGENTS.md` |
| Codex CLI | `~/.codex/config.toml` (`[mcp_servers.*]`, `notify`), `AGENTS.md`, `prompts/*.md`, skills |

Options: `--project <dir>` (default: current folder), `--home <dir>`, `--out <file>`, `--stdout`.

> **Privacy.** The profile holds names, counts and token estimates only (≈ characters / 4). It never stores file contents, environment values, commands, URLs or absolute paths. The file is git-ignored, and the app reads it locally in the browser: nothing is uploaded.

## What the engine models

| Concept | In the simulator |
|---|---|
| Agent lifecycle | One FSM shared by every agent. The engine can only move along declared transitions. |
| Context re-read per turn | Each model call bills the full context (startup + history) as input. |
| Startup cost | Tool schemas, skill metadata, plugins and `CLAUDE.md` are paid on every turn. |
| Subagents | Fresh context plus a ~1.5k brief; only a ~2k summary returns. They cannot spawn subagents. |
| Compaction | History shrinks to ~10%, the cache resets, and a detail may be lost. |
| Context rot | Tool success drops past each model's *quality horizon*. |
| Tool overload | Tool selection degrades past each model's *tool capacity*. |
| Loops | Three identical failures move an agent to `Looping`. Escaping depends on the model's loop tendency or a loop-guard hook. |

Runs are deterministic: the same seed and configuration always produce the same run. A 1000-agent fleet run takes about 20 ms in TypeScript.

## About the numbers

Each model profile is tagged *official*, *reported* or *hypothetical*.

| Family | Models | Source |
|---|---|---|
| Anthropic | Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5 | [Claude models overview](https://platform.claude.com/docs/en/about-claude/models) (official) |
| OpenAI | GPT-6.2 Astra, GPT-6.2 Sol | [OpenAI models](https://developers.openai.com/api/docs/models) (reported) |
| Google | Gemini 4 Carbon, Gemini 4 Neon, Gemini 4 Hydrogen | [Gemini API pricing](https://aistudio.google.com/docs/pricing) and [models](https://aistudio.google.com/docs/models) (official) |
| Google | Gemini 3.1 Pro, Gemini 3.8 Flash | [Gemini API pricing](https://www.morphllm.com/gemini-api-pricing), an aggregator (reported; 1M vs 2M context is disputed) |
| Z.ai | GLM-5.4 | [GLM-5.4 docs](https://docs.z.ai/guides/llm/glm-5.4), [pricing](https://docs.z.ai/guides/overview/pricing) and [config.json](https://huggingface.co/zai-org/GLM-5.4) (official) |
| Chinese labs | Kimi K3.1 Pro, Qwen 3.8 Max, DeepSeek V4.1 Flash, MiniMax M3 | [devtk.ai](https://devtk.ai/en/blog/chinese-ai-models-api-pricing-2026/), [convika.com](https://convika.com/guides/chinese-ai-models/) (reported) |
| Teaching | Small 128K | Hypothetical, to show overflow |

- OpenAI and Gemini 3.1 Pro profiles include their long-context price tier; Gemini 4 has none.
- Reliability, loop tendency, brief quality, speed, quality horizon and tool capacity are **game assumptions** chosen to show the dynamics. They are not benchmark results.
- Every non-official number can be edited in the *Model lab*. Check vendor documentation before drawing conclusions.

### GLM-5.4: a Loop Transformer

GLM-5.4 runs its 28 middle layers twice with shared weights, so each token goes through 106 layer passes with the parameters of a 78-layer model. The simulator models what that changes for an agent:

| Behavior | In the simulator | Basis |
|---|---|---|
| Reasoning moves into the loop | 12% fewer thinking tokens per turn | Z.ai reports 10–14% shorter output, measured on a 30B model |
| Deeper reasoning helps long chains | Hard steps lose less success probability | Direction documented by Z.ai; the size (20%) is a game assumption |
| "Marathon thinking" | 5% of thinking turns write 6–14× more tokens, then the next step gets better odds | Documented limitation; the numbers are game assumptions |
| Speed | 75 tok/s | Documented peak-load rate (70–80; up to 200 off-peak) |
| Cache reads | 18.6% of the input price ($0.26 vs $1.40 per 1M) | Official pricing; other models use 10% |

The *Model lab* and the agent inspector draw the path of a token, and it lights up while the agent thinks.

## Architecture

The engine is pure TypeScript with no DOM or framework dependency. React only renders it, and canvases redraw on every animation frame.

```
src/
  domain/              simulation engine (pure, tested)
    fsm.ts             agent states and transitions
    engine.ts          tick-based single-agent simulation
    loop.ts            Loop Transformer behavior (GLM-5.4)
    fleet.ts           fleet mode: task table, dispatcher, leases, rate limits
    agentcore.ts       shared agent bookkeeping for the swarm and Orca modes
    swarm.ts           swarm mode: attack-surface graph, substrate, chat, leaders
    orca.ts            Orca mode: worktree lifecycle, review, CI, merges, coordinator
    models.ts          model profiles
    catalog.ts         loadout components, harness settings, token costs
    scenarios.ts       missions, naive setups, challenges
    benchmark.ts       multi-seed runs
    harness.ts         harness-profile schema, validation, loadout mapping
    citripio/          Citripio Lab: intent schema, state machine, compiler, exporters, providers
  app/                 React UI
    useSimulation.ts   drives a run on its clock; panels re-render ~8×/s
    lab/               Citripio Lab panels, loaded on demand
    components/        top bar, cards, stage, charts, log, inspectors, modals
  simple/              the simple installable app, served at /prompt/
  ui/                  canvas renderers (agent tree, fleet grid, swarm graph, git graph, FSM diagram, charts) and i18n
scripts/
  scan-harness.mjs     local harness scanner (Node, no dependencies)
  citripio-companion/  optional loopback bridge to Codex for Citripio Lab
  record-demo.mjs      records docs/demo.mp4 and docs/screenshot-fleet.png (Playwright)
  record-citripio.mjs  records and checks the Citripio Lab demo (docs/citripio-demo.<lang>.mp4)
```

## Recording the demo

`npm run record` replays a scripted tour of every feature with Playwright and writes `docs/demo.mp4` and `docs/screenshot-fleet.png`. It uses your installed Google Chrome, so no browser download is needed, and `ffmpeg` to encode the MP4.

```bash
npm run record                                  # Spanish tour against the live site
npm run record -- --lang en                     # English UI and captions
npm run record -- --url http://localhost:5173   # against your dev server
npm run record:lab -- --lang en                 # Citripio Lab demo, same options
```

Without Chrome, run `npx playwright install chromium` and add `--channel chromium`.

## Deployment

The app builds to a static site, so any static host works. The live demo runs on Vercel, which auto-detects Vite. To deploy your own copy:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/devjaime/agent-fsm-simulator)

## Contributing

Issues and pull requests are welcome. Before opening a PR:

```bash
npm test
npm run build
```

New engine behavior should come with a test in `src/domain/`. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org).

## Acknowledgements

- Component categories follow [claude-code-templates](https://github.com/davila7/claude-code-templates) / [aitmpl.com](https://www.aitmpl.com/).
- The fleet scenarios are inspired by Lauren Tan's *All Code Is Slop (Except Mine)* talk at AI Engineer.
- The swarm scenarios are inspired by José Ramón Palanco's talk on agent swarms for pentesting.
- The Orca scenarios follow the Orca post on [jaimehernandez.dev](https://jaimehernandez.dev).

## License

[MIT](LICENSE) © 2026 Jaime Hernandez
