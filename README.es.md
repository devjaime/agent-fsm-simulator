<div align="center">

[English](README.md) · **Español**

# Agent FSM Simulator

**Observa agentes de código con IA, subagentes, flotas de 1000 agentes, enjambres y flotas de git worktrees funcionando como máquinas de estados finitos.**

Mira cómo se llena el contexto, las oleadas de delegación, las compactaciones, los bucles, los límites de uso y el costo, en tiempo real y en tu navegador.

[![Demo en vivo](https://img.shields.io/badge/demo-agent--fsm--simulator.vercel.app-000?logo=vercel)](https://agent-fsm-simulator.vercel.app)
[![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)](https://vite.dev)
[![Probado con Vitest](https://img.shields.io/badge/tested%20with-Vitest-6e9f18?logo=vitest&logoColor=white)](https://vitest.dev)
[![Licencia: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

[**Pruébalo en vivo →**](https://agent-fsm-simulator.vercel.app) · [**▶ Recorrido de 2½ minutos**](docs/demo.mp4) · [**▶ Citripio Lab en acción**](docs/citripio-demo.es.mp4)

<img src="docs/screenshot-solo.png" alt="Un orquestador Opus delega una investigación en cuatro subagentes Sonnet, con el anillo de contexto de cada agente, el diagrama de estados y la línea de tiempo del contexto" width="100%" />

</div>

## Por qué

Los harness de agentes (Claude Code, OpenCode, Codex CLI y otros) ocultan casi todo lo que decide el costo y el éxito: cuánto contexto se vuelve a leer en cada turno, cuánto cuesta el encargo a un subagente, cuándo se compacta, por qué un modelo entra en bucle y qué se rompe al ejecutar cientos de agentes a la vez.

Este simulador lo hace visible. Cada agente es una máquina de estados finitos que solo avanza por transiciones declaradas, y cada número en pantalla sale de un motor determinista con semilla que puedes repetir.

## Funciones

- **15 misiones** basadas en situaciones reales. Cada una empieza con un *harness ingenuo*: el error clásico de ese caso.
- **Máquinas de estados en vivo.** Árbol de agentes con anillos de contexto, diagrama de transiciones, línea de tiempo y registro de eventos.
- **Modo flota**, con hasta 1000 agentes delegados que trabajan sobre una tabla de tareas en una base de datos, con leases, reintentos, límites de uso y verificaciones.
- **Modo enjambre:** agentes de pentest idénticos y sin orquestador, coordinados por un sustrato, una base de grafos compartida y un chat.
- **Modo Orca:** agentes de código en paralelo sobre git worktrees, dibujados como un grafo de git en vivo, con preparación, revisión, CI, merges, conflictos y la persona que revisa cada diff.
- **17 perfiles de modelos** de Anthropic, OpenAI, Google y laboratorios chinos, marcados como oficiales, reportados o hipotéticos. Se editan en el *Laboratorio de modelos*.
- **Citripio Lab (experimental):** describe una tarea con tus palabras, descubre qué falta y exporta el resultado a tu harness de IA.
- **Importa tu propio harness.** Un escáner local lee tu configuración de Claude Code, OpenCode o Codex. Nada sale de tu equipo.
- **Comparación de modelos:** la misma misión con muchas semillas y todos los modelos.
- **Español e inglés**, con cambio en cualquier momento.
- **Funciona por completo en el navegador**, como sitio estático: sin backend y sin necesidad de claves de API.

## Inicio rápido

Requiere Node.js 22 o posterior.

```bash
git clone https://github.com/devjaime/agent-fsm-simulator.git
cd agent-fsm-simulator
npm install
npm run dev
```

Luego abre http://localhost:5173.

| Comando | Qué hace |
|---|---|
| `npm run dev` | Inicia el servidor de desarrollo |
| `npm test` | Ejecuta las pruebas |
| `npm run build` | Revisa los tipos y genera el sitio estático en `dist/` |
| `npm run preview` | Sirve localmente la versión de producción |
| `npm run scan` | Guarda un resumen de tu harness local en `harness-profile.json` |
| `npm run companion` | Opcional: permite que Citripio Lab use tu propia sesión de Codex, solo en este equipo |
| `npm run record` | Vuelve a grabar el recorrido y la captura de la flota en `docs/` |
| `npm run record:lab` | Vuelve a grabar el video de Citripio Lab en `docs/` |

## Cómo se juega

1. **Elige una misión** y los modelos del orquestador y de sus subagentes.
2. **Ajusta los componentes y el harness.** Los componentes son skills, servidores MCP, plugins, subagentes, comandos y hooks. El harness define la delegación, la compactación automática, la caché de prompts, la búsqueda de herramientas, el límite de turnos y el presupuesto.
3. **Inicia la simulación.** Haz clic en un agente para inspeccionarlo.
4. **Gana hasta tres estrellas:** por terminar, por no superar el costo y por no superar el tiempo.
5. **Compara** todos los modelos en la misma misión.

Teclado: `Espacio` iniciar o pausar · `S` un paso · `R` reiniciar · `Esc` cerrar diálogos.

### Misiones de un solo agente

| # | Misión | Qué enseña |
|---|---|---|
| 1 | Arreglo rápido | Una tarea pequeña y clara no necesita subagentes: el encargo y el arranque en frío cuestan más. |
| 2 | Feature multi-módulo | Las unidades independientes con archivos separados se paralelizan bien; solo vuelven resúmenes. |
| 3 | Investigación en abanico | El trabajo de mucha lectura va en subagentes: las páginas quedan en *su* contexto. |
| 4 | Bomba de logs | Un resultado enorme puede terminar la ejecución o encarecer cada turno posterior. |
| 5 | Trampa del test inestable | Sin protección contra bucles, los modelos repiten el mismo arreglo fallido. |
| 6 | Sobrecarga de MCP | 30 servidores MCP ≈ 130k tokens de esquemas reenviados en cada turno. |
| 7 | Maratón de migración | El trabajo largo necesita delegación, compactación y un límite de turnos razonable a la vez. |

## Modo flota

<img src="docs/screenshot-fleet.png" alt="Modo flota: una cuadrícula de 1000 filas de la base de datos coloreadas por estado, la máquina de estados de una fila, su historial y el gráfico de la tabla" width="100%" />

Simula cientos de agentes que trabajan sobre una tabla de tareas. Se inspira en los agentes de fuzzing de la charla de Lauren Tan *[All Code Is Slop (Except Mine)](https://www.youtube.com/watch?v=O_zcc6Xl12g)* (AI Engineer).

| Concepto | En el simulador |
|---|---|
| Tabla de tareas | Cada fila tiene su máquina de estados: `pending → claimed → checking → merged / reverted / dead`. |
| Despachador | Una cola en código (`SKIP LOCKED`) o un LLM que lee cada informe y puede desbordar su contexto. |
| Reclamos | `UPDATE … RETURNING` atómico, o leer y luego actualizar, con carreras que duplican trabajo. |
| Leases | Si un agente se cae, su fila queda bloqueada salvo que un lease con latido la devuelva a la cola. |
| Reintentos | Máximo de intentos y luego descarte. Sin tope, las filas imposibles consumen el presupuesto. |
| Límites de uso | Tokens por minuto del proveedor; las lecturas de caché no cuentan. Reintentar sin espera bloquea la flota. |
| Verificaciones | Un error repetido se trata con nada, con una regla en cada prompt o con una regla de lint determinista. |
| Reverts | Los errores que escapan se revierten después del merge; cada misión limita esa tasa. |

| # | Misión | Filas | Metas | Configuración ingenua |
|---|---|---|---|---|
| 8 | Enjambre de fuzzing por release | 300 | ≥85% entregado, ≤$60, ≤5% reverts | Sin backoff ni verificaciones |
| 9 | Una corrección, un chequeo | 200 | ≥90% entregado, ≤$30, ≤2% reverts | Regla en prosa en vez de lint |
| 10 | 1000 tareas en la base de datos | 1000 | ≥95% entregado, ≤$150, ≤3% reverts | Despachador LLM, reclamos con carrera, sin lease, reintentos sin tope, sin backoff |

## Modo enjambre

<img src="docs/screenshot-swarm.png" alt="Modo enjambre: ocho agentes idénticos sobre el grafo de la superficie de ataque, con anillos de reclamo, mensajes, vulnerabilidades encontradas y coronas de líder" width="100%" />

Simula el pentest de una aplicación de staging, a partir de la charla de José Ramón Palanco *[Cómo funciona un enjambre de agentes de IA para hacer pentest](https://www.youtube.com/watch?v=EgFQXsGoC5Q)*. La superficie de ataque es un grafo con vulnerabilidades ocultas; algunas necesitan un artefacto (un ID de usuario, una sesión, una clave) que se filtra en otro nodo.

| Concepto | En el simulador |
|---|---|
| Especialistas | Un orquestador envía cada nodo a un especialista, que solo prueba lo que su skill espera. |
| Agentes idénticos | Cada agente explora y prueba todo lo que toca, con menos contexto. |
| Sustrato | Antes de actuar, el agente comprueba si otro ya reclamó el nodo. Sin él se duplica trabajo. |
| Base de grafos compartida | Un mapa de hallazgos para todos. Sin ella, cada agente repite las pruebas de otros. |
| Chat | Un agente pide un artefacto y responde quien lo vio. Cada mensaje cuesta contexto. |
| Líderes (v2) | Quien encuentra algo atrae al enjambre a esa zona; si deja de rendir, el enjambre lo depone. |

| # | Misión | Metas | Configuración ingenua |
|---|---|---|---|
| 11 | Especialistas vs agentes idénticos | ≥70% encontrado, ≤$12, ≥60% encadenado en ≤600 s | Orquestador con especialistas |
| 12 | Enjambre sin sustrato | ≥75% encontrado, ≤$12, ≥60% encadenado en ≤600 s | Sin sustrato, sin base compartida, sin chat |

## Modo Orca

<img src="docs/screenshot-orca.png" alt="Modo Orca: un grafo de git en vivo con main y un carril por worktree que pasa por preparación, revisión, CI y merge" width="100%" />

Sigue los casos de uso de [Orca: una flota de agentes con git worktrees](https://jaimehernandez.dev/blog/2026-12-13-orca-flota-agentes-worktrees). Cada tarea tiene su worktree y avanza por `queued → creating → setup → working → review → CI → merging → merged → archived`, con `conflict`, `reported` y `failed` como desvíos.

| Concepto | En el simulador |
|---|---|
| Aislamiento | Un worktree por tarea, o todos en una carpeta: se pisan las ediciones y compiten por el puerto. |
| `setupAgentStartupPolicy` | `start-immediately` ejecuta comandos antes de instalar las dependencias; `wait-for-setup` no. |
| `worktree.sharedDirectories` | `node_modules` enlazado: segundos de preparación y sin copiar 450 MB por worktree. |
| Límites del código | Los worktrees aíslan el trabajo, no la integración: los archivos compartidos generan conflictos. |
| Revisión | Una persona lee cada diff. Una revisión cuidadosa devuelve notas; aprobar sin mirar deja pasar errores. |
| Permisos | Yolo ejecuta comandos riesgosos sin preguntar; Manual pregunta antes. |
| Coordinador | Termina su turno y lo despierta `worker_done`, o consulta las terminales y paga por ello. |

| # | Misión | Metas | Configuración ingenua |
|---|---|---|---|
| 13 | Feature dividida en tres | las 3 integradas, ≤$2, ≤600 s, sin errores en main ni incidentes | Carpeta compartida, start-immediately, división solapada, Yolo |
| 14 | Mejor de N | un arreglo real integrado, ≤$2, ≤330 s, limpio | N = 1, aprobación sin mirar |
| 15 | QA del checkout con coordinador | 4 informes buenos, ≤$1.40, ≤400 s | Coordinador que consulta, carpeta compartida |

## Citripio Lab

> Piensa en lenguaje humano. Compila para agentes de IA.

<img src="docs/screenshot-citripio.jpg" alt="Citripio Lab con un pedido a la izquierda, las preguntas que genera en el centro y el prompt compilado a la derecha" width="100%" />

Abre **Citripio Lab** en la barra superior (o agrega `#citripio` a la dirección).

1. **Describe lo que quieres**, aunque esté incompleto. Hay seis ejemplos incluidos.
2. **Responde lo que importa.** Citripio señala palabras vagas, referencias abiertas, contradicciones y contexto faltante, en rondas de cinco preguntas como máximo.
3. **Revisa la interpretación.** Cada punto indica si es tuyo, de tus archivos, inferido o por confirmar. Acéptalo, edítalo o recházalo, y luego aprueba.
4. **Exporta** a Markdown, JSON, YAML, una Agent Skill o archivos para Claude Code, Codex, Gemini CLI, OpenCode, Copilot y Cursor, uno por uno o en un ZIP.
5. **Compara** el prompt original y el compilado en el simulador. El motor no lee el prompt, y cada número indica si fue contado, estimado o simulado.

Funciona sin conexión, con reglas. También puedes conectar una clave de API, un modelo local, Codex mediante un companion local, o llevar el pedido a mano a tu propio cliente. Nada se envía antes de que lo veas.

[**▶ Ver la demo**](docs/citripio-demo.es.mp4) ([en inglés](docs/citripio-demo.en.mp4)): de un pedido de una línea a un paquete y una ejecución simulada, con el motor offline. El grabador comprueba cada paso y falla si la página envía algo fuera de su propio sitio.

> **Experimental.** Las conexiones con OpenAI, Anthropic, Gemini, Ollama y LM Studio solo se probaron con respuestas simuladas. Codex también se probó con una sesión real de ChatGPT, con un único pedido corto. Consulta [qué se probó](docs/citripio/providers.md#what-was-tested) (en inglés).

### Citripio, la app simple

Para personas que no son técnicas: di o escribe lo que quieres, toca **Crear mi prompt** y cópialo. El prompt ordena tus palabras y le pide a la IA que pregunte lo que falte.

Abre [`/prompt/`](https://agent-fsm-simulator.vercel.app/prompt/) e instálala si quieres:

- **Android y Chrome o Edge de escritorio:** toca *Instalar* en la app, o usa la opción del navegador.
- **iPhone y iPad:** toca *Compartir* y luego *Agregar a inicio*.

Una vez abierta funciona sin conexión, y no guarda ni envía lo que escribes. El dictado es la excepción: el navegador convierte la voz en texto, y puede enviarla a su propio servicio y necesitar conexión.

Más información, en inglés: [arquitectura](docs/citripio/architecture.md) · [proveedores](docs/citripio/providers.md) · [privacidad](docs/citripio/privacy.md) · [ejemplos](docs/citripio/examples.md)

## Simula tu propio harness

`npm run scan` lee tu configuración local y escribe `harness-profile.json`. En la aplicación, importa ese archivo en la tarjeta **Mi harness** o arrástralo sobre ella. Todas las misiones usarán entonces tu configuración real: las cantidades y los tamaños medidos.

| Harness | Qué se lee |
|---|---|
| Claude Code | `CLAUDE.md` (de usuario y de proyecto), `skills/*/SKILL.md`, `agents/*.md`, `commands/**/*.md`, hooks y plugins activos de `settings.json`, servidores MCP de `~/.claude.json` y `.mcp.json` |
| OpenCode | `opencode.json(c)` (mcp, agent, command, plugin), carpetas de skills, agentes y comandos, `AGENTS.md` |
| Codex CLI | `~/.codex/config.toml` (`[mcp_servers.*]`, `notify`), `AGENTS.md`, `prompts/*.md`, skills |

Opciones: `--project <dir>` (por defecto, la carpeta actual), `--home <dir>`, `--out <file>`, `--stdout`.

> **Privacidad.** El perfil solo contiene nombres, cantidades y tokens estimados (≈ caracteres / 4). Nunca guarda contenido de archivos, valores de entorno, comandos, URL ni rutas absolutas. Git lo ignora y la aplicación lo lee en tu navegador: no se sube nada.

## Qué modela el motor

| Concepto | En el simulador |
|---|---|
| Ciclo de vida | Una máquina de estados común a todos los agentes, que solo avanza por transiciones declaradas. |
| Contexto por turno | Cada llamada cobra el contexto completo (inicio + historial) como entrada. |
| Costo de inicio | Esquemas de herramientas, metadatos de skills, plugins y `CLAUDE.md` se pagan en cada turno. |
| Subagentes | Contexto nuevo más un encargo de ~1.5k; solo vuelve un resumen de ~2k. No pueden crear subagentes. |
| Compactación | El historial baja a ~10%, la caché se reinicia y se puede perder un detalle. |
| Degradación del contexto | El éxito de las herramientas baja al pasar el *horizonte de calidad* del modelo. |
| Exceso de herramientas | La selección empeora al pasar la *capacidad de herramientas* del modelo. |
| Bucles | Tres fallos idénticos llevan al agente a `Looping`. Salir depende del modelo o de un hook de protección. |

Las ejecuciones son deterministas: la misma semilla y configuración dan siempre el mismo resultado. Una flota de 1000 agentes tarda unos 20 ms en TypeScript.

## Sobre los números

Cada perfil de modelo está marcado como *oficial*, *reportado* o *hipotético*.

| Familia | Modelos | Fuente |
|---|---|---|
| Anthropic | Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5 | [Modelos de Claude](https://platform.claude.com/docs/en/about-claude/models) (oficial) |
| OpenAI | GPT-6.2 Astra, GPT-6.2 Sol | [Modelos de OpenAI](https://developers.openai.com/api/docs/models) (reportado) |
| Google | Gemini 4 Carbon, Gemini 4 Neon, Gemini 4 Hydrogen | [Precios](https://aistudio.google.com/docs/pricing) y [modelos](https://aistudio.google.com/docs/models) de la API de Gemini (oficial) |
| Google | Gemini 3.1 Pro, Gemini 3.8 Flash | [Precios de Gemini](https://www.morphllm.com/gemini-api-pricing), un agregador (reportado; se discute si el contexto es de 1M o 2M) |
| Z.ai | GLM-5.4 | [Documentación](https://docs.z.ai/guides/llm/glm-5.4), [precios](https://docs.z.ai/guides/overview/pricing) y [config.json](https://huggingface.co/zai-org/GLM-5.4) (oficial) |
| Laboratorios chinos | Kimi K3.1 Pro, Qwen 3.8 Max, DeepSeek V4.1 Flash, MiniMax M3 | [devtk.ai](https://devtk.ai/en/blog/chinese-ai-models-api-pricing-2026/), [convika.com](https://convika.com/guides/chinese-ai-models/) (reportado) |
| Didáctico | Small 128K | Hipotético, para mostrar el desborde |

- Los perfiles de OpenAI y Gemini 3.1 Pro incluyen su precio de contexto largo; Gemini 4 no tiene.
- La confiabilidad, la tendencia a los bucles, la calidad de los encargos, la velocidad, el horizonte de calidad y la capacidad de herramientas son **supuestos del juego** para mostrar la dinámica. No son resultados de benchmarks.
- Todo número no oficial se puede editar en el *Laboratorio de modelos*. Consulta la documentación del proveedor antes de sacar conclusiones.

### GLM-5.4: un Loop Transformer

GLM-5.4 pasa dos veces por sus 28 capas centrales con pesos compartidos: cada token recorre 106 pasos de capa con los parámetros de un modelo de 78 capas. El simulador modela qué cambia para un agente:

| Comportamiento | En el simulador | Base |
|---|---|---|
| El razonamiento pasa al bucle | 12% menos de tokens de razonamiento por turno | Z.ai reporta salidas 10–14% más cortas, medidas en un modelo de 30B |
| Más profundidad ayuda en cadenas largas | Los pasos difíciles pierden menos probabilidad de éxito | Dirección documentada por Z.ai; la magnitud (20%) es un supuesto |
| "Razonamiento maratón" | 5% de los turnos escribe 6–14× más tokens y el paso siguiente tiene más probabilidad de éxito | Limitación documentada; los números son supuestos |
| Velocidad | 75 tok/s | Dato documentado con carga máxima (70–80; hasta 200 fuera de horas pico) |
| Lecturas de caché | 18.6% del precio de entrada ($0.26 contra $1.40 por 1M) | Precio oficial; los demás modelos usan 10% |

El *Laboratorio de modelos* y el inspector dibujan el recorrido de un token, que se ilumina mientras el agente razona.

## Arquitectura

El motor es TypeScript puro, sin dependencias del DOM ni de frameworks. React solo lo muestra, y los canvas se redibujan en cada cuadro.

```
src/
  domain/              motor de simulación (puro, con pruebas)
    fsm.ts             estados y transiciones de un agente
    engine.ts          simulación de un solo agente
    loop.ts            comportamiento de Loop Transformer (GLM-5.4)
    fleet.ts           modo flota: tabla, despachador, leases, límites de uso
    agentcore.ts       contabilidad común de los modos enjambre y Orca
    swarm.ts           modo enjambre: grafo de ataque, sustrato, chat, líderes
    orca.ts            modo Orca: worktrees, revisión, CI, merges, coordinador
    models.ts          perfiles de modelos
    catalog.ts         componentes, opciones del harness, costos en tokens
    scenarios.ts       misiones, configuraciones ingenuas, metas
    benchmark.ts       ejecuciones con muchas semillas
    harness.ts         esquema, validación y uso de harness-profile
    citripio/          Citripio Lab: esquema, máquina de estados, compilador, exportadores, proveedores
  app/                 interfaz en React
    lab/               paneles de Citripio Lab, cargados bajo demanda
    components/        barra superior, tarjetas, escenario, gráficos, registro, inspectores, diálogos
  simple/              la app simple e instalable, en /prompt/
  ui/                  dibujo en canvas y traducciones
scripts/
  scan-harness.mjs     escáner local del harness (Node, sin dependencias)
  citripio-companion/  puente local opcional con Codex para Citripio Lab
  record-demo.mjs      graba docs/demo.mp4 y docs/screenshot-fleet.png (Playwright)
  record-citripio.mjs  graba y comprueba la demo de Citripio Lab (docs/citripio-demo.<lang>.mp4)
```

## Grabar las demos

`npm run record` repite un recorrido por las funciones con Playwright. Usa el Google Chrome instalado, sin descargar otro navegador, y `ffmpeg` para generar el MP4.

```bash
npm run record                                  # recorrido en español con el sitio publicado
npm run record -- --lang en                     # interfaz y textos en inglés
npm run record -- --url http://localhost:5173   # con tu servidor de desarrollo
npm run record:lab -- --lang es                 # demo de Citripio Lab, con las mismas opciones
```

Sin Chrome, ejecuta `npx playwright install chromium` y agrega `--channel chromium`.

## Despliegue

La aplicación genera un sitio estático, así que sirve cualquier hosting estático. La demo funciona en Vercel, que detecta Vite automáticamente. Para desplegar tu copia:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/devjaime/agent-fsm-simulator)

## Contribuir

Los issues y pull requests son bienvenidos. Antes de abrir un PR:

```bash
npm test
npm run build
```

Todo comportamiento nuevo del motor debe incluir una prueba en `src/domain/`. Los commits siguen [Conventional Commits](https://www.conventionalcommits.org).

## Agradecimientos

- Las categorías de componentes siguen [claude-code-templates](https://github.com/davila7/claude-code-templates) / [aitmpl.com](https://www.aitmpl.com/).
- Los escenarios de flota se inspiran en la charla *All Code Is Slop (Except Mine)* de Lauren Tan en AI Engineer.
- Los escenarios de enjambre se inspiran en la charla de José Ramón Palanco sobre enjambres de agentes para pentesting.
- Los escenarios de Orca siguen el artículo sobre Orca en [jaimehernandez.dev](https://jaimehernandez.dev).

## Licencia

[MIT](LICENSE) © 2026 Jaime Hernandez
