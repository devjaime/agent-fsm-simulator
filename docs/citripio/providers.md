# Citripio Lab: providers

Official documentation checked on 2026-12-27. Policies change, so check the links before relying on them.

| Option | Sign-in | Personal plan | Extra cost | From the browser |
|---|---|---|---|---|
| Offline Heuristic Engine | none | not needed | none | yes |
| Manual Harness Mode | in the official client | **yes**, you run the request | uses plan limits | yes |
| Codex App Server | your own Codex sign-in | **yes**, ChatGPT plans | uses plan limits | through the companion |
| OpenAI API | API key | no | per use | yes |
| Anthropic API | API key | no | per use | yes |
| Google Gemini API | API key | no | per use | yes |
| Ollama | none | not needed | none | with `OLLAMA_ORIGINS` |
| LM Studio | none | not needed | none | with CORS enabled |
| OpenAI-compatible, Custom | optional key | no | depends | if the service allows the origin |

A chat subscription does not include API credit.

## Why Claude and Gemini plans are manual only

- **Claude:** Anthropic does not permit third-party developers to offer Claude.ai login in their applications or to route requests through plan credentials ([legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)).
- **Gemini CLI:** its terms forbid using third-party software to reach the service behind its sign-in ([terms and privacy](https://github.com/google-gemini/gemini-cli/blob/main/docs/resources/tos-privacy.md)).
- **Codex:** OpenAI documents the [app server](https://learn.chatgpt.com/docs/app-server) for embedding Codex in other products. It rejects requests that carry a browser origin, hence the companion.

## What was tested

| | Automated tests (fake responses) | Real service |
|---|---|---|
| Offline, Manual | yes | not applicable |
| OpenAI, Anthropic, Gemini | request, response, errors | **not tested** |
| Ollama, LM Studio, OpenAI-compatible | request, response, errors | **not tested** |
| Custom | request, response, errors | browser call to a local mock server |
| Codex companion | security rules, protocol, abort on tool use | codex-cli 0.166.0: "not signed in", disconnect, and full turns against a fake local model, with attempts to run MCP tools, commands and patches. On 2026-12-27, with a real ChatGPT sign-in on macOS: two analyses and one compilation of one short Spanish request, a cancel and a disconnect mid-analysis |

"Verify" in the app calls an endpoint that lists models. It spends no tokens and sends none of your text.

## Local servers

- **Ollama:** `OLLAMA_ORIGINS=https://agent-fsm-simulator.vercel.app ollama serve` (or your page's address).
- **LM Studio:** enable CORS in the server settings.
- Chrome asks for permission before an HTTPS page can reach your computer. Other browsers may block it. In that case use Manual Harness Mode or run the app locally.

## Companion for Codex

```bash
codex login
npm run companion
```

Paste the temporary token it prints. Options: `--port`, `--minutes` and `--origin` for a site of your own.

- It listens on 127.0.0.1 only, and checks the origin, the host and the token of every request.
- It offers four operations: health, analyze, compile and disconnect. No request can set a command, a path or an option.
- It starts Codex in an empty temporary folder, with tools disabled and a read-only sandbox. If a tool runs anyway, it stops the turn. A read-only sandbox can still read files, which is why tools are disabled.
- For its own turns, it turns off the MCP servers and the `notify` program from your Codex configuration. If an MCP server starts anyway, it stops the turn.
- Codex still adds your global `AGENTS.md` (in `CODEX_HOME`) to what it sends to OpenAI, as in any Codex session. The preview in the lab cannot show it. It uses up part of your plan's limits, and may affect the wording of the answers. Codex has no option to turn it off, but a [separate profile](#leave-your-global-agentsmd-out) does not have it. The list of your skills and the details of your environment are not sent.
- It never opens or returns your Codex credentials. Error messages have keys in common formats removed, and are cut off where a local path starts.
- It ignores `AGENTS.md` files and `.codex` folders in the parents of that temporary folder, which other users may be able to write.
- It stops after 30 minutes, on Ctrl+C, when you close the terminal, from the page, or after 20 wrong tokens. Any Codex process still running is ended with it. The exception is a forced kill (`kill -9`), which no program can handle: a turn in progress may go on until it finishes.

### Leave your global `AGENTS.md` out

Codex reads that file from its home folder, and [its documentation](https://developers.openai.com/codex/guides/agents-md) suggests another `CODEX_HOME` when you want a different profile. Create one and sign in to it once:

```bash
mkdir -p ~/.codex-citripio
CODEX_HOME=~/.codex-citripio codex login
```

Then start the companion with it:

```bash
CODEX_HOME=~/.codex-citripio npm run companion
```

Codex keeps this sign-in in that folder, apart from your usual one. To remove it, run `CODEX_HOME=~/.codex-citripio codex logout` and delete the folder.

## Custom provider

Citripio sends a `POST` to your address, with `Authorization: Bearer <key>` if you set one:

```json
{ "system": "…", "input": "…", "schema": { "type": "object" }, "model": "optional" }
```

Return JSON that matches `schema`, with no wrapper, and allow the page's origin (CORS, headers `content-type, authorization`). Analysis and compilation send different schemas. Both are in [`contract.json`](../../src/domain/citripio/providers/contract.json).
