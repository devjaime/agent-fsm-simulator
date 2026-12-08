/** Minimal EN/ES localization. Keys map to [english, spanish]. */
export type Lang = "en" | "es";

const D: Record<string, [string, string]> = {
  // header & layout
  "app.subtitle": ["Orchestrators, subagents, context & loops — as a state machine", "Orquestadores, subagentes, contexto y loops — como máquina de estados"],
  "ctl.scenario": ["Scenario", "Escenario"],
  "ctl.orch": ["Orchestrator", "Orquestador"],
  "ctl.sub": ["Subagents", "Subagentes"],
  "ctl.play": ["▶ Play", "▶ Iniciar"],
  "ctl.pause": ["❚❚ Pause", "❚❚ Pausa"],
  "ctl.step": ["Step", "Paso"],
  "ctl.reset": ["Reset", "Reiniciar"],
  "ctl.reseed": ["New random seed", "Nueva semilla aleatoria"],
  "ctl.speed": ["Speed", "Velocidad"],
  "ctl.speedUnit": ["{n} sim-s / s", "{n} s-sim / s"],
  "ctl.bench": ["📊 Benchmark", "📊 Comparar modelos"],
  "ctl.same": ["Same as orchestrator", "Igual que el orquestador"],
  "stage.hint": ["Click an agent to inspect it · ring = context fill", "Haz clic en un agente para inspeccionarlo · anillo = llenado de contexto"],
  "chart.title": ["Context fill over time", "Llenado de contexto en el tiempo"],
  "chart.sub": ["(% of each agent's own window)", "(% de la ventana propia de cada agente)"],
  "chart.autocompact": ["auto-compact", "auto-compactación"],
  "log.title": ["Event log", "Registro de eventos"],
  "log.filter": ["selected agent only", "solo el agente seleccionado"],
  "fsm.title": ["State machine", "Máquina de estados"],
  "fsm.last": ["last", "última"],
  "tree.noDelegation": ["Delegation is off: the orchestrator does everything in its own context.", "La delegación está apagada: el orquestador hace todo en su propio contexto."],
  "tree.noSubs": ["No subagents yet — the orchestrator delegates when the policy says so.", "Aún no hay subagentes — el orquestador delega cuando la política lo indica."],
  "group.claude": ["Anthropic · official specs", "Anthropic · specs oficiales"],
  "group.openai": ["OpenAI · reported specs", "OpenAI · specs reportadas"],
  "group.google": ["Google · reported specs", "Google · specs reportadas"],
  "group.chinese": ["Chinese labs · reported specs", "Laboratorios chinos · specs reportadas"],
  "group.hypothetical": ["Teaching profile", "Perfil didáctico"],

  // mission
  "mission.title": ["Mission", "Misión"],
  "mission.finish": ["★ finish", "★ terminar"],
  "mission.cost": ["★ cost ≤ {v}", "★ costo ≤ {v}"],
  "mission.time": ["★ time ≤ {v}s", "★ tiempo ≤ {v}s"],
  "mission.naive": ["Starts with a <b>naive harness</b>: {bits}. Tune it to earn 3 stars.", "Empieza con un <b>harness ingenuo</b>: {bits}. Ajústalo para ganar 3 estrellas."],
  "mission.defaults": ["defaults", "valores por defecto"],
  "mission.reapply": ["↺ Reapply naive setup", "↺ Volver al setup ingenuo"],

  // startup
  "startup.title": ["Startup context", "Contexto de arranque"],
  "startup.paid": ["(paid every turn)", "(se paga en cada turno)"],
  "startup.total": ["<b>{tokens}</b> tokens · {pct} of {model}'s {window}", "<b>{tokens}</b> tokens · {pct} de la ventana de {window} de {model}"],
  "startup.sub": ["Subagent startup: {tokens} ({pct} of {model}) · Visible tools:", "Arranque de subagente: {tokens} ({pct} de {model}) · Herramientas visibles:"],
  "startup.capacity": ["capacity {n}", "capacidad {n}"],
  "st.orchestratorBase": ["System prompt + built-in tools", "System prompt + herramientas nativas"],
  "st.memory": ["CLAUDE.md / AGENTS.md / memory", "CLAUDE.md / AGENTS.md / memoria"],
  "st.subagentBase": ["Subagent system prompt + tools", "System prompt del subagente + herramientas"],
  "st.skills": ["Skills metadata ×{n}", "Metadatos de skills ×{n}"],
  "st.mcp": ["MCP tool schemas ×{n}", "Esquemas de herramientas MCP ×{n}"],
  "st.mcpDeferred": ["MCP (deferred) ×{n}", "MCP (diferido) ×{n}"],
  "st.plugins": ["Plugins ×{n}", "Plugins ×{n}"],
  "st.agents": ["Subagent defs ×{n}", "Definiciones de subagentes ×{n}"],
  "st.commands": ["Commands ×{n}", "Comandos ×{n}"],
  "st.hooks": ["Hook injections ×{n}", "Inyecciones de hooks ×{n}"],
  "st.mods": ["Mods ×{n} (UI only)", "Mods ×{n} (solo UI)"],

  // loadout
  "loadout.title": ["Loadout", "Equipamiento"],
  "loadout.sub": ["(aitmpl.com components)", "(componentes de aitmpl.com)"],
  "loadout.fixed": ["Fixed by this mission.", "Fijado por esta misión."],
  "comp.skills.label": ["Skills", "Skills"],
  "comp.skills.note": ["Only metadata (~120 tok) loads up front; the body (~2.5k) loads when used — progressive disclosure.", "Solo los metadatos (~120 tok) se cargan al inicio; el cuerpo (~2.5k) se carga al usarse — divulgación progresiva."],
  "comp.mcpServers.label": ["MCP servers", "Servidores MCP"],
  "comp.mcpServers.note": ["Each server ships ~8 tool schemas (~4.4k tok) into EVERY turn unless tool search defers them.", "Cada servidor mete ~8 esquemas de herramientas (~4.4k tok) en CADA turno, salvo que la búsqueda de herramientas los difiera."],
  "comp.plugins.label": ["Plugins", "Plugins"],
  "comp.plugins.note": ["Bundles of agents + commands + skills metadata (~1.8k tok each).", "Paquetes de agentes + comandos + metadatos de skills (~1.8k tok cada uno)."],
  "comp.agents.label": ["Subagent defs", "Definiciones de subagentes"],
  "comp.agents.note": ["Descriptions in the orchestrator (~180 tok each). A matching specialist improves subagent reliability.", "Descripciones en el orquestador (~180 tok c/u). Un especialista adecuado mejora la confiabilidad del subagente."],
  "comp.commands.label": ["Slash commands", "Comandos slash"],
  "comp.commands.note": ["Short descriptions (~60 tok each) in the main thread.", "Descripciones cortas (~60 tok c/u) en el hilo principal."],
  "comp.mods.label": ["Mods (UI)", "Mods (UI)"],
  "comp.mods.note": ["UI-side mods (status lines, panels) cost 0 model tokens.", "Los mods de interfaz (status lines, paneles) cuestan 0 tokens del modelo."],
  "hook.loopGuard.label": ["Loop-guard hook", "Hook anti-loop"],
  "hook.loopGuard.hint": ["Stop/PostToolUse hook: detects the same failure repeating and forces a new strategy.", "Hook Stop/PostToolUse: detecta la misma falla repetida y fuerza una estrategia nueva."],
  "hook.contextMonitor.label": ["Context-monitor hook", "Hook monitor de contexto"],
  "hook.contextMonitor.hint": ["Warns at 60% context and triggers a proactive compaction (+120 tok per turn when active).", "Avisa al 60% de contexto y dispara una compactación proactiva (+120 tok por turno cuando actúa)."],
  "hook.safetyGuard.label": ["Safety PreToolUse hook", "Hook de seguridad PreToolUse"],
  "hook.safetyGuard.hint": ["Blocks destructive commands. +1s per tool call. Without it, ~0.4% of calls can end the run.", "Bloquea comandos destructivos. +1s por llamada. Sin él, ~0.4% de las llamadas pueden terminar la corrida."],

  // harness
  "harness.title": ["Harness", "Harness"],
  "del.label": ["Delegation policy", "Política de delegación"],
  "del.never": ["never — do everything in one context", "nunca — todo en un solo contexto"],
  "del.auto": ["auto — delegate parallel / heavy work", "auto — delegar trabajo paralelo / pesado"],
  "del.always": ["always — delegate whenever ≥ 2 units remain", "siempre — delegar cuando queden ≥ 2 unidades"],
  "del.hint": ["Subagents start with a fresh context and return only a summary. They cannot spawn subagents.", "Los subagentes arrancan con contexto limpio y devuelven solo un resumen. No pueden crear subagentes."],
  "set.maxParallel": ["Max parallel subagents", "Máx. subagentes en paralelo"],
  "set.maxParallel.hint": ["How many subagents one delegation wave may spawn.", "Cuántos subagentes puede lanzar una ola de delegación."],
  "set.autoCompact": ["Auto-compaction", "Auto-compactación"],
  "set.autoCompact.hint": ["Summarize history when the context passes the threshold (or would overflow).", "Resume el historial cuando el contexto pasa el umbral (o se desbordaría)."],
  "set.compactThreshold": ["Compaction threshold", "Umbral de compactación"],
  "set.compactThreshold.hint": ["Each compaction may lose a detail (15%) that must be redone.", "Cada compactación puede perder un detalle (15%) que hay que rehacer."],
  "set.promptCaching": ["Prompt caching", "Caché de prompts"],
  "set.promptCaching.hint": ["Unchanged prefix is billed at 10% on the next turn. Compaction resets the cache.", "El prefijo sin cambios se cobra al 10% en el siguiente turno. Compactar reinicia la caché."],
  "set.toolSearch": ["Tool search (deferred MCP)", "Búsqueda de herramientas (MCP diferido)"],
  "set.toolSearch.hint": ["MCP tool schemas load on demand instead of every turn.", "Los esquemas MCP se cargan bajo demanda en vez de en cada turno."],
  "set.autoRetryLoop": ["Auto-retry loop template", "Plantilla de loop de reintento"],
  "set.autoRetryLoop.hint": ["“Keep trying until green”: 1.5× max turns, but loops are escaped half as often.", "“Reintentar hasta que pase”: 1.5× turnos máx., pero se escapa de los loops la mitad de veces."],
  "set.maxTurns": ["Max turns per agent", "Turnos máx. por agente"],
  "set.maxTurns.hint": ["Model calls before an agent is stopped.", "Llamadas al modelo antes de detener al agente."],
  "set.budgetUsd": ["Budget cap", "Tope de presupuesto"],
  "set.budgetUsd.hint": ["The whole run fails when total spend passes this.", "Toda la corrida falla si el gasto total lo supera."],

  // model lab
  "lab.title": ["Model lab", "Laboratorio de modelos"],
  "lab.hint": ["Behavior numbers are game assumptions, not benchmarks — edit them to test “what if”.", "Los números de comportamiento son supuestos del juego, no benchmarks — edítalos para probar “¿y si…?”."],
  "lab.longctx": ["Long-context pricing above {n} tokens: ${in} / ${out} per 1M", "Precio de contexto largo sobre {n} tokens: ${in} / ${out} por 1M"],
  "specs.official": ["official specs", "specs oficiales"],
  "specs.reported": ["reported specs", "specs reportadas"],
  "specs.hypothetical": ["hypothetical", "hipotético"],
  "f.contextWindow": ["Context window (tokens)", "Ventana de contexto (tokens)"],
  "f.maxOutput": ["Max output (tokens)", "Salida máx. (tokens)"],
  "f.priceIn": ["Input $/1M", "Entrada $/1M"],
  "f.priceOut": ["Output $/1M", "Salida $/1M"],
  "f.speed": ["Speed (tok/s)", "Velocidad (tok/s)"],
  "f.reliability": ["Reliability 0–1", "Confiabilidad 0–1"],
  "f.loopTendency": ["Loop tendency 0–1", "Tendencia a loops 0–1"],
  "f.delegationSkill": ["Brief quality 0–1", "Calidad del brief 0–1"],
  "f.qualityHorizon": ["Quality horizon (tokens)", "Horizonte de calidad (tokens)"],
  "f.toolCapacity": ["Tool capacity", "Capacidad de herramientas"],

  // stats
  "status.ready": ["Ready", "Listo"],
  "status.running": ["Running", "Corriendo"],
  "status.success": ["Success", "Éxito"],
  "status.failed": ["Failed", "Falló"],
  "stat.time": ["Time", "Tiempo"],
  "stat.cost": ["Cost", "Costo"],
  "stat.input": ["Input", "Entrada"],
  "stat.cached": ["{pct} cached", "{pct} en caché"],
  "stat.output": ["Output", "Salida"],
  "stat.turns": ["Turns", "Turnos"],
  "stat.agents": ["Agents", "Agentes"],
  "stat.compactions": ["Compactions", "Compactaciones"],
  "stat.loops": ["Loops", "Loops"],
  "stat.progress": ["Progress", "Progreso"],

  // inspector
  "insp.orchestrator": ["Orchestrator", "Orquestador"],
  "insp.specialist": ["specialist", "especialista"],
  "insp.peak": ["peak {tokens} ({pct})", "pico {tokens} ({pct})"],
  "insp.startup": ["startup", "arranque"],
  "insp.history": ["history", "historial"],
  "insp.work": ["Work", "Trabajo"],
  "insp.delegated": ["{n} delegated", "{n} delegadas"],
  "insp.turns": ["Turns", "Turnos"],
  "insp.toolSuccess": ["Tool success now", "Éxito de herramienta ahora"],
  "insp.ctxQuality": ["Context quality", "Calidad del contexto"],
  "insp.horizon": ["horizon {n}", "horizonte {n}"],
  "insp.toolSel": ["Tool selection", "Selección de herramientas"],
  "insp.cost": ["Cost", "Costo"],
  "insp.inputTokens": ["Input tokens", "Tokens de entrada"],
  "insp.compLoops": ["Compactions · loops", "Compactaciones · loops"],
  "insp.breakdown": ["Startup breakdown ({n})", "Desglose de arranque ({n})"],
  "insp.longctx": ["long-context rate active", "tarifa de contexto largo activa"],

  // FSM states
  "state.idle": ["Idle", "Inactivo"],
  "state.idle.desc": ["Waiting for a prompt.", "Esperando un prompt."],
  "state.planning": ["Planning", "Planificando"],
  "state.planning.desc": ["Model call: reads the whole context, thinks, decides the next move.", "Llamada al modelo: lee todo el contexto, piensa y decide el siguiente paso."],
  "state.tool_call": ["Tool call", "Herramienta"],
  "state.tool_call.desc": ["Executing a tool (Read, Edit, Bash, MCP...).", "Ejecutando una herramienta (Read, Edit, Bash, MCP...)."],
  "state.observing": ["Observing", "Observando"],
  "state.observing.desc": ["Tool result is appended to the context.", "El resultado de la herramienta se agrega al contexto."],
  "state.delegating": ["Delegating", "Delegando"],
  "state.delegating.desc": ["Writing briefs and spawning subagents with fresh contexts.", "Escribiendo briefs y lanzando subagentes con contexto limpio."],
  "state.waiting": ["Waiting", "Esperando"],
  "state.waiting.desc": ["Blocked until subagents return their summaries.", "Bloqueado hasta que los subagentes devuelvan sus resúmenes."],
  "state.compacting": ["Compacting", "Compactando"],
  "state.compacting.desc": ["Summarizing history to free context (some detail is lost).", "Resumiendo el historial para liberar contexto (se pierde algo de detalle)."],
  "state.verifying": ["Verifying", "Verificando"],
  "state.verifying.desc": ["Running tests / checks on the result.", "Ejecutando tests / chequeos sobre el resultado."],
  "state.looping": ["Looping", "En loop"],
  "state.looping.desc": ["Repeating the same failing action without progress.", "Repitiendo la misma acción fallida sin avanzar."],
  "state.done": ["Done", "Hecho"],
  "state.done.desc": ["Task finished and verified.", "Tarea terminada y verificada."],
  "state.failed": ["Failed", "Falló"],
  "state.failed.desc": ["Overflow, turn limit, budget, unsafe action or abort.", "Desborde, límite de turnos, presupuesto, acción insegura o cancelación."],

  // events
  "ev.prompt": ["Prompt: “{prompt}”", "Prompt: “{prompt}”"],
  "ev.skill_loaded": ["Loaded a skill body (+{tokens})", "Cargó el cuerpo de una skill (+{tokens})"],
  "ev.huge_result": ["Huge tool result: +{tokens} tokens", "Resultado enorme: +{tokens} tokens"],
  "ev.tool_ok": ["Tool ok (+{tokens}) · work {done}/{total}", "Herramienta ok (+{tokens}) · trabajo {done}/{total}"],
  "ev.tool_fail": ["Tool failed ({n} in a row)", "Herramienta falló ({n} seguidas)"],
  "ev.loop_repeat": ["Repeating the same failing action → loop", "Repite la misma acción fallida → loop"],
  "ev.vague_brief": ["Vague brief: subagent starts cold and guesses", "Brief vago: el subagente arranca en frío y adivina"],
  "ev.spawned": ["Spawned {name}{spec} · {chunk} units · {model}", "Lanzó {name}{spec} · {chunk} unidades · {model}"],
  "ev.spec": [" (specialist)", " (especialista)"],
  "ev.compacted": ["Compacted {from} → {to}", "Compactó {from} → {to}"],
  "ev.lost_detail": ["Lost a detail in the summary: 1 unit must be redone", "Se perdió un detalle en el resumen: hay que rehacer 1 unidad"],
  "ev.checks_green": ["Checks green ✔", "Chequeos en verde ✔"],
  "ev.test_flaky": ["Test failed (flaky) ×{n}", "Test falló (inestable) ×{n}"],
  "ev.bug_found": ["Checks found a bug ×{n}", "Los chequeos encontraron un bug ×{n}"],
  "ev.loop_verify": ["Same red check 3× → stuck in a fix/test loop", "El mismo chequeo en rojo 3× → atrapado en loop de fix/test"],
  "ev.guard_break": ["loop-guard hook: repetition blocked → new strategy (quarantine flaky test)", "hook anti-loop: repetición bloqueada → nueva estrategia (aislar test inestable)"],
  "ev.self_escape": ["Model noticed the loop after {loops} loop(s) and changes approach", "El modelo notó el loop tras {loops} loop(s) y cambia de enfoque"],
  "ev.emergency_compact": ["Emergency compaction: {tokens} > {window} window", "Compactación de emergencia: {tokens} > ventana de {window}"],
  "ev.auto_compact": ["Auto-compact at {pct}", "Auto-compactación al {pct}"],
  "ev.monitor_compact": ["context-monitor hook at {pct} → proactive compaction", "hook monitor de contexto al {pct} → compactación proactiva"],
  "ev.summary_returned": ["{name} returned a summary (+{tokens}) · used {peak} peak in its own context", "{name} devolvió un resumen (+{tokens}) · usó {peak} de pico en su propio contexto"],
  "ev.child_failed": ["{name} failed ({reason}); {units} units return to the pool", "{name} falló ({reason}); {units} unidades vuelven al pozo"],
  "ev.task_complete": ["Task complete", "Tarea completa"],
  "ev.run_failed": ["Run failed: {reason}", "La corrida falló: {reason}"],
  "fail.turn_limit": ["Hit max turns ({n})", "Alcanzó el máximo de turnos ({n})"],
  "fail.overflow": ["Context overflow: {tokens} > {window} window", "Desborde de contexto: {tokens} > ventana de {window}"],
  "fail.budget": ["Budget of ${usd} exhausted", "Presupuesto de ${usd} agotado"],
  "fail.unsafe": ["Ran a destructive command with no PreToolUse guard", "Ejecutó un comando destructivo sin guardia PreToolUse"],
  "fail.parent_stopped": ["Parent stopped", "El padre se detuvo"],
  "fail.time_limit": ["Simulation time limit", "Límite de tiempo de simulación"],
  "short.turn_limit": ["turn limit", "límite de turnos"],
  "short.overflow": ["overflow", "desborde"],
  "short.budget": ["budget", "presupuesto"],
  "short.unsafe": ["unsafe", "insegura"],
  "short.parent_stopped": ["parent stopped", "padre detenido"],
  "short.time_limit": ["time limit", "límite de tiempo"],
  "short.unknown": ["unknown", "desconocido"],

  // outcome
  "out.complete": ["Mission complete", "Misión cumplida"],
  "out.failed": ["Mission failed", "Misión fallida"],
  "out.cost": ["Cost", "Costo"],
  "out.goal": ["goal ≤ {v}", "meta ≤ {v}"],
  "out.time": ["Time", "Tiempo"],
  "out.mainPeak": ["Main peak context", "Pico de contexto principal"],
  "out.ofWindow": ["{pct} of window", "{pct} de la ventana"],
  "out.inputBilled": ["Input tokens billed", "Tokens de entrada cobrados"],
  "out.subagents": ["Subagents", "Subagentes"],
  "out.loopsComp": ["Loops · compactions", "Loops · compactaciones"],
  "out.lesson": ["Lesson", "Lección"],
  "out.retry": ["Retry same seed", "Repetir misma semilla"],
  "out.newSeed": ["New seed", "Nueva semilla"],
  "out.benchAll": ["📊 Benchmark all models", "📊 Comparar todos los modelos"],
  "out.close": ["Close", "Cerrar"],

  // benchmark
  "bench.title": ["Benchmark — {s}", "Comparativa — {s}"],
  "bench.desc": ["Same mission, loadout and harness for every model, {n} seeds each.", "Misma misión, equipamiento y harness para cada modelo, {n} semillas cada uno."],
  "bench.running": ["Running {i}/{n}…", "Ejecutando {i}/{n}…"],
  "bench.done": ["Done.", "Listo."],
  "bench.subFixed": ["Subagents fixed to {m}.", "Subagentes fijos en {m}."],
  "bench.subSame": ["Subagents use the same model.", "Los subagentes usan el mismo modelo."],
  "bench.note": ["Behavior parameters are game assumptions; non-Claude specs are reported by third parties.", "Los parámetros de comportamiento son supuestos del juego; las specs no-Claude son reportadas por terceros."],
  "bench.model": ["Model", "Modelo"],
  "bench.success": ["Success", "Éxito"],
  "bench.cost": ["Avg cost", "Costo prom."],
  "bench.time": ["Avg time", "Tiempo prom."],
  "bench.peak": ["Main peak ctx", "Pico ctx principal"],
  "bench.loops": ["Loops", "Loops"],
  "bench.comp": ["Compactions", "Compactaciones"],
  "bench.fail": ["Failures", "Fallas"],

  // help
  "help.title": ["How the simulator works", "Cómo funciona el simulador"],
  "help.p1": ["<b>Every agent is a finite state machine.</b> The right panel draws it live: the glowing node is the current state, edges thicken every time a transition fires. The engine can only move along declared transitions — nothing else.", "<b>Cada agente es una máquina de estados finita.</b> El panel derecho la dibuja en vivo: el nodo que brilla es el estado actual y las aristas se engrosan cada vez que se dispara una transición. El motor solo puede moverse por transiciones declaradas."],
  "help.p2": ["<b>Context is re-sent every turn.</b> Each model call reads the whole context: startup (system prompt, tool schemas, skill metadata, CLAUDE.md) + history (outputs, tool results, briefs, summaries). That is why cost grows faster than the work, and why caching matters.", "<b>El contexto se reenvía en cada turno.</b> Cada llamada al modelo lee todo el contexto: arranque (system prompt, esquemas de herramientas, metadatos de skills, CLAUDE.md) + historial (salidas, resultados, briefs, resúmenes). Por eso el costo crece más rápido que el trabajo y por eso importa la caché."],
  "help.p3": ["<b>Subagents</b> start cold with a fresh context and a ~1.5k brief. Their tool results stay in <i>their</i> context; only a ~2k summary goes back to the orchestrator. A vague brief makes them guess. Subagents cannot spawn subagents.", "<b>Los subagentes</b> arrancan en frío con contexto limpio y un brief de ~1.5k. Sus resultados quedan en <i>su</i> contexto; solo vuelve un resumen de ~2k al orquestador. Un brief vago los hace adivinar. Los subagentes no pueden crear subagentes."],
  "help.p4": ["<b>Compaction</b> summarizes history to ~10% when the context passes the threshold (or would overflow). It resets the prompt cache and may drop a detail you must redo.", "<b>La compactación</b> resume el historial a ~10% cuando el contexto pasa el umbral (o se desbordaría). Reinicia la caché y puede perder un detalle que hay que rehacer."],
  "help.p5": ["<b>Context quality</b> degrades after a model's quality horizon (“context rot”), and tool selection degrades when more tool schemas are visible than the model's capacity. OpenAI and Gemini also bill long prompts at a higher rate.", "<b>La calidad del contexto</b> se degrada pasado el horizonte de calidad del modelo (“context rot”), y la selección de herramientas empeora cuando hay más esquemas visibles que su capacidad. OpenAI y Gemini además cobran más caros los prompts largos."],
  "help.p6": ["<b>Loops</b>: the same failure 3× sends an agent to <i>Looping</i>, where it burns turns without progress until it notices (depends on loop tendency) or a loop-guard hook breaks it.", "<b>Loops</b>: la misma falla 3× manda al agente a <i>En loop</i>, donde quema turnos sin avanzar hasta que lo nota (según su tendencia a loops) o un hook anti-loop lo corta."],
  "help.p7": ["<b>Your own harness</b>: run <code>npm run scan</code> in the project to measure your local Claude Code / OpenCode / Codex setup, then use “Import my harness” to simulate it.", "<b>Tu propio harness</b>: ejecuta <code>npm run scan</code> en el proyecto para medir tu configuración local de Claude Code / OpenCode / Codex y luego usa “Importar mi harness” para simularla."],
  "help.p8": ["<b>Honesty note</b>: Claude specs come from Anthropic's model table. Other vendors' specs are reported by vendor pages and aggregators (Dec 2026) and may differ. Reliability, loop tendency, speed and quality horizon are game assumptions — not benchmark results. Edit them in the Model lab.", "<b>Nota de honestidad</b>: las specs de Claude vienen de la tabla oficial de Anthropic. Las de otros proveedores son reportadas por sus páginas y agregadores (dic 2026) y pueden variar. Confiabilidad, tendencia a loops, velocidad y horizonte de calidad son supuestos del juego, no benchmarks. Edítalos en el Laboratorio de modelos."],
  "help.keys": ["Component categories follow claude-code-templates / aitmpl.com. Keys: <kbd>Space</kbd> play/pause · <kbd>S</kbd> step · <kbd>R</kbd> reset.", "Las categorías de componentes siguen claude-code-templates / aitmpl.com. Teclas: <kbd>Espacio</kbd> iniciar/pausar · <kbd>S</kbd> paso · <kbd>R</kbd> reiniciar."],
  "help.ok": ["Got it", "Entendido"],

  // harness import
  "imp.title": ["My harness", "Mi harness"],
  "imp.hint": ["Run <code>npm run scan</code> locally, then load <code>harness-profile.json</code> here. Nothing leaves your browser.", "Ejecuta <code>npm run scan</code> localmente y carga aquí <code>harness-profile.json</code>. Nada sale de tu navegador."],
  "imp.load": ["📂 Import my harness", "📂 Importar mi harness"],
  "imp.drop": ["or drop the JSON file here", "o suelta el archivo JSON aquí"],
  "imp.loaded": ["Simulating <b>{harness}</b> from {host}", "Simulando <b>{harness}</b> de {host}"],
  "imp.pick": ["Harness to simulate", "Harness a simular"],
  "imp.clear": ["✕ Back to sliders", "✕ Volver a los controles"],
  "imp.error": ["Could not read that file: {msg}", "No se pudo leer el archivo: {msg}"],
  "imp.detected": ["Detected", "Detectado"],
  "imp.memory": ["memory files", "archivos de memoria"],
  "imp.hooks": ["hooks", "hooks"],
  "imp.measured": ["measured", "medido"],

  "lang.switch": ["ES", "EN"],
  "lang.title": ["Cambiar a español", "Switch to English"],
};

const SC: Record<string, { title: [string, string]; prompt: [string, string]; lesson: [string, string] }> = {
  "quick-fix": {
    title: ["Quick fix", "Arreglo rápido"],
    prompt: ["Fix the off-by-one bug in pagination.ts", "Corrige el bug off-by-one en pagination.ts"],
    lesson: ["Small, understood tasks do not need subagents: a delegation brief + a cold start cost more than just doing it. Try delegation = always and compare the cost.", "Las tareas chicas y entendidas no necesitan subagentes: un brief de delegación + un arranque en frío cuestan más que hacerlo directo. Prueba delegación = siempre y compara el costo."],
  },
  "feature-multi": {
    title: ["Multi-module feature", "Feature multi-módulo"],
    prompt: ["Add CSV export to reports, API, CLI and docs", "Agrega exportación CSV a reportes, API, CLI y docs"],
    lesson: ["Independent units with disjoint files parallelize well: the orchestrator only receives summaries, so its context stays thin while subagents burn theirs.", "Las unidades independientes con archivos disjuntos se paralelizan bien: el orquestador solo recibe resúmenes, así que su contexto queda liviano mientras los subagentes gastan el suyo."],
  },
  "research-fanout": {
    title: ["Research fan-out", "Investigación en abanico"],
    prompt: ["Compare 8 state-management libraries and recommend one", "Compara 8 librerías de manejo de estado y recomienda una"],
    lesson: ["Reading-heavy work is the classic case for subagents: web pages land in THEIR context, and only a ~2k summary travels up. Set delegation = never and watch the orchestrator's fill line climb.", "El trabajo de mucha lectura es el caso clásico para subagentes: las páginas caen en SU contexto y solo sube un resumen de ~2k. Pon delegación = nunca y mira cómo sube la línea del orquestador."],
  },
  "log-bomb": {
    title: ["Log bomb", "Bomba de logs"],
    prompt: ["Find why prod crashed — here is the 400k-token log", "Encuentra por qué se cayó producción — aquí está el log de 400k tokens"],
    lesson: ["One huge tool result can end a run. Small windows overflow; big windows survive but every later turn re-reads (and pays for) that log. Compaction, delegation and grepping instead of reading whole files are the fixes.", "Un solo resultado enorme puede terminar la corrida. Las ventanas chicas se desbordan; las grandes sobreviven pero cada turno siguiente relee (y paga) ese log. Compactar, delegar y hacer grep en vez de leer archivos enteros son la solución."],
  },
  "flaky-loop": {
    title: ["Flaky loop trap", "Trampa del test inestable"],
    prompt: ["Make the CI green (one test is flaky)", "Deja el CI en verde (un test es inestable)"],
    lesson: ["Without a loop guard, models retry the same failing fix and burn context + money. A Stop/PostToolUse hook that detects repetition forces a strategy change (quarantine the flaky test).", "Sin un guardia anti-loop, los modelos reintentan el mismo arreglo fallido y queman contexto y dinero. Un hook Stop/PostToolUse que detecta la repetición fuerza un cambio de estrategia (aislar el test inestable)."],
  },
  "mcp-overload": {
    title: ["MCP overload", "Sobrecarga de MCP"],
    prompt: ["Rename a config key (with 30 MCP servers installed)", "Renombra una clave de config (con 30 servidores MCP instalados)"],
    lesson: ["30 MCP servers ≈ 240 tool schemas ≈ 130k tokens re-sent EVERY turn, and too many tools confuse tool selection. Turn on tool search (deferred loading) and compare.", "30 servidores MCP ≈ 240 esquemas ≈ 130k tokens reenviados en CADA turno, y tantas herramientas confunden la selección. Activa la búsqueda de herramientas (carga diferida) y compara."],
  },
  marathon: {
    title: ["Migration marathon", "Maratón de migración"],
    prompt: ["Migrate 120 files from callbacks to async/await", "Migra 120 archivos de callbacks a async/await"],
    lesson: ["Long-horizon work needs all the tools together: delegation to keep the main thread thin, compaction for the long tail, and a turn limit that is not hit by a single agent doing everything.", "El trabajo de largo aliento necesita todo junto: delegar para mantener liviano el hilo principal, compactar para la cola larga y un límite de turnos que no alcance un solo agente haciendo todo."],
  },
};

const KEY = "agent-fsm-lang";
let lang: Lang = detect();

function detect(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "en" || saved === "es") return saved;
  } catch {
    /* storage unavailable */
  }
  return navigator.language?.toLowerCase().startsWith("es") ? "es" : "en";
}

export function getLang(): Lang {
  return lang;
}

export function setLang(l: Lang): void {
  lang = l;
  document.documentElement.lang = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* storage unavailable */
  }
}

export function t(key: string, params: Record<string, string | number> = {}): string {
  const entry = D[key];
  const raw = entry ? entry[lang === "en" ? 0 : 1] : key;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
}

export function scText(id: string, field: "title" | "prompt" | "lesson", fallback: string): string {
  const e = SC[id];
  return e ? e[field][lang === "en" ? 0 : 1] : fallback;
}

/** Fill every [data-i18n] / [data-i18n-title] element in the static HTML. */
export function applyStatic(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => (el.innerHTML = t(el.dataset.i18n!)));
  root.querySelectorAll<HTMLElement>("[data-i18n-title]").forEach((el) => (el.title = t(el.dataset.i18nTitle!)));
}
