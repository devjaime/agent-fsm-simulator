import type { AmbiguityKind, AnswerTarget, Impact, ListField, TaskTypeId } from "./types";

/**
 * Rules of the offline engine, as data. Every wording is [Spanish, English]. Patterns run on
 * folded text (lower case, no accents), so they only need plain letters.
 */
export type Bi = readonly [es: string, en: string];

export interface Slot {
  id: string;
  topic: Bi;
  description: Bi;
  question: Bi;
  target: AnswerTarget;
  blocking: boolean;
  /** The input already covers this slot when the pattern matches. */
  covered: RegExp;
}

export interface Topic {
  id: string;
  /** Task types the topic always applies to. */
  types?: readonly TaskTypeId[];
  /** Or words in the input that turn it on. */
  when?: RegExp;
  slots: readonly Slot[];
  assumptions?: readonly { id: string; text: Bi; impact: Impact }[];
  suggestions?: readonly { id: string; field: ListField; text: Bi }[];
}

export const TASK_PATTERNS: readonly { type: TaskTypeId; pattern: RegExp }[] = [
  { type: "bugfix", pattern: /\b(arregla\w*|corrig\w*|corregir|falla\w*|error\w*|bug|roto|rota|se cae|no funciona|no anda|fix|broken|crash\w*|fails?|failing|doesn'?t work)\b/g },
  { type: "architecture", pattern: /\b(arquitectura|microservicios?|disena\w* (?:el|un) sistema|en paralelo|agentes trabajen|architecture|microservices?|system design|in parallel|orquesta\w*|orchestrat\w*)\b/g },
  { type: "research", pattern: /\b(investig\w*|compar\w+|averigua\w*|estado del arte|research|compare|find out|survey)\b/g },
  { type: "business", pattern: /\b(vender|ventas?|clientes?|negocio|mercado|precios?|monetiz\w*|sell\w*|sales|customers?|business|market|pricing)\b/g },
  { type: "content", pattern: /\b(articulo|post|blog|guion|redact\w*|escrib\w*|video|newsletter|article|write|copy|script|tweet)\b/g },
  { type: "data", pattern: /\b(datos|dataset|csv|excel|analiza\w*|metricas?|dashboard|grafico\w*|data|analy[sz]e\w*|metrics?|chart\w*)\b/g },
  { type: "software", pattern: /\b(aplicacion|app|api|web|sistema|software|codigo|proyecto|agrega\w*|implementa\w*|funcionalidad|rendimiento|application|code|project|feature|implement\w*|build|performance)\b/g },
];

/** Verbs that open a request, in the forms people actually type. */
export const ACTION = /^(?:por favor |please |hola,? |hi,? |hey,? |oye,? |che,? )*(?:arregla\w*|corrig\w*|agrega\w*|anad\w*|haz\w*|hace\w*|mejora\w*|crea\w*|construi\w*|constru[iy]\w*|implementa\w*|disena\w*|escrib\w*|analiza\w*|investig\w*|compara\w*|genera\w*|optimiza\w*|migra\w*|refactoriza\w*|elimina\w*|borra\w*|quita\w*|cambia\w*|actualiza\w*|muestra\w*|permit\w*|integra\w*|conecta\w*|prepara\w*|resum\w*|necesit\w*|quier\w*|quisiera|me gustaria|ayuda\w*|fix|add|make|build|create|implement|improve|write|design|analy[sz]e|research|compare|generate|optimi[sz]e|migrate|refactor|remove|delete|change|update|show|allow|integrate|connect|prepare|summari[sz]e|i need|i want|i'd like|we need|we want|help|let)\b/;

export const CONSTRAINT = /\b(sin (?!embargo|duda)|no (?:debe\w*|puede\w*|quiero|cambies|toques|uses|rompas|modifiques|borres|agregues)\b|solo (?:con|en|usa\w*|para)\b|solamente|unicamente|como maximo|maximo\b|a lo sumo|menos de|obligatori\w*|manten\w*|conserva\w*|without |must not|mustn'?t|do not |don'?t |never |only (?:use|with|in|for)\b|at most|no more than|less than|keep(?:ing)? )/;
/** The clause a constraint keyword opens, up to the next strong break. */
export const CONSTRAINT_CLAUSE = /\b(?:sin (?!embargo|duda)|without )[^.;:\n]+/g;
export const CRITERION = /\b(debe\w*|tiene\w* que|tests? (?:pas\w+|en verde|green)|cuando (?:termine|este listo)|criterio\w*|should|must|has to|have to|needs to|so that|acceptance)\b/;
export const OUTPUT = /\b(entrega\w*|devuelv\w*|en formato|formato (?:json|markdown|csv|pdf)|un informe|un reporte|una tabla|un resumen|deliver\w*|return\w*|output|as (?:json|markdown|csv|a table)|a report|a summary|a table)\b/;

export const TECHNOLOGIES = /\b(react|vue|angular|svelte|next\.?js|node(?:\.?js)?|typescript|javascript|python|django|flask|fastapi|java|spring|kotlin|swift|golang|rust|php|laravel|ruby|rails|postgres(?:ql)?|mysql|sqlite|mongodb|redis|firebase|supabase|stripe|paypal|mercado ?pago|docker|kubernetes|aws|gcp|azure|vercel|graphql|oauth|whatsapp|telegram|slack|openai|claude|gemini|ollama|github|gitlab|playwright|vitest|jest)\b/g;

export interface AmbiguityRule {
  id: string;
  kind: AmbiguityKind;
  pattern: RegExp;
  description: Bi;
  question: Bi;
  blocking: boolean;
}

export const AMBIGUITY_RULES: readonly AmbiguityRule[] = [
  {
    id: "past-conversation", kind: "reference", blocking: true,
    pattern: /\b(?:eso|lo|aquello|esto)? ?que (?:conversamos|hablamos|dijimos|vimos|acordamos|te (?:dije|comente|pase))(?: \w*mente| antes| ayer)?\b|\b(?:what|that|the thing) (?:we|i) (?:discussed|talked about|agreed|mentioned|said|told you)(?: earlier| before| yesterday)?\b/,
    description: ["Se refiere a una conversación que no está incluida.", "This refers to a conversation that isn't included."],
    question: ["¿Qué se acordó exactamente? Resume o pega la parte relevante de esa conversación.", "What exactly was agreed? Summarize or paste the relevant part of that conversation."],
  },
  {
    id: "this-thing", kind: "reference", blocking: true,
    pattern: /\b(?:est[ae]|es[ae]) (?:cuestion|cosa|tema|asunto|problema|parte)\b|\b(?:arregla|agrega|cambia|mejora|quita|borra|haz)(?:me|lo|la|le)? (?:eso|esto|aquello)\b|\b(?:this|that) (?:thing|issue|problem|stuff|part)\b|\b(?:fix|add|change|improve|remove|do) (?:it|this|that)\b/,
    description: ["No dice a qué elemento concreto se refiere.", "It's unclear what this refers to."],
    question: ["¿A qué te refieres exactamente? Indica la pantalla, el archivo o el elemento.", "What exactly do you mean? Name the screen, file or element."],
  },
  {
    id: "something", kind: "scope", blocking: true,
    pattern: /\b(?:necesito|quiero|haz|crea|hacer|build|need|want|make) (?:algo|alguna cosa|something)\b/,
    description: ["\"Algo\" no define qué se debe construir.", "\"Something\" does not define what to build."],
    question: ["¿Qué quieres obtener: una aplicación, un asistente, una automatización, un documento u otra cosa?", "What are you looking for: an app, an assistant, an automation, a document or something else?"],
  },
  {
    id: "break-nothing", kind: "vague", blocking: false,
    pattern: /\bsin romper (?:nada|algo)\b|\bwithout breaking (?:anything|things)\b/,
    description: ["No define qué comportamiento hay que proteger ni cómo se comprueba.", "This doesn't say which behavior to protect or how to check it."],
    question: ["¿Qué no se puede romper y cómo lo compruebas hoy (tests, build, revisión manual)?", "What must not break, and how do you check it today (tests, build, manual review)?"],
  },
  {
    id: "vague-quality", kind: "vague", blocking: false,
    pattern: /\b(?:mas |muy |more |very )?(?:rapido|rapida|bonito|bonita|lindo|linda|facil|sencill[oa]|robust[oa]|escalable|profesional|modern[oa]|intuitiv[oa]|eficiente|fast(?:er)?|nice|pretty|easy|simple|robust|scalable|professional|modern|intuitive|efficient|better)\b/,
    description: ["Es una cualidad sin una medida que permita comprobarla.", "This is a quality with nothing to measure it by."],
    question: ["¿Cómo sabrías que lo cumple? Da un número, un ejemplo o una referencia.", "How will you know it's good enough? Give a number, an example or a reference."],
  },
];

/** Pairs that cannot both hold. A clause matching `a` and another matching `b` is a contradiction. */
export const CONTRADICTIONS: readonly { id: string; a: RegExp; b: RegExp; description: Bi }[] = [
  {
    id: "keep-vs-rewrite", a: /\bsin (?:cambiar|modificar|tocar)\b|\bno (?:cambies|modifiques|toques)\b|\bwithout (?:changing|modifying|touching)\b|\b(?:don'?t|do not) (?:change|modify|touch)\b/,
    b: /\b(?:reescrib\w*|desde cero|rehac\w*|rediseña\w*|redisena\w*|rewrite|from scratch|redesign)\b/,
    description: ["Pide conservar algo sin cambios y también rehacerlo.", "The request asks to leave something unchanged and also to redo it."],
  },
  {
    id: "offline-vs-cloud", a: /\b(?:sin (?:internet|conexion)|offline|sin (?:una )?api|without (?:internet|an? api))\b/,
    b: /\b(?:en la nube|cloud|tiempo real desde|via api|con la api|using the api)\b/,
    description: ["Pide funcionar sin conexión y también depender de un servicio en línea.", "The request asks for something that works offline but also depends on an online service."],
  },
  {
    id: "no-deps-vs-lib", a: /\b(?:sin (?:dependencias|librerias)|without (?:dependencies|libraries)|no dependencies)\b/,
    b: /\b(?:usa\w* (?:la |una )?libreria|instala\w*|use (?:the |a )?\w+ library|install)\b/,
    description: ["Pide no agregar dependencias y también usar una librería.", "The request rules out new dependencies but also asks for a library."],
  },
  {
    id: "parallel-vs-sequential", a: /\b(?:en paralelo|in parallel|simultaneamente|simultaneously)\b/,
    b: /\b(?:uno (?:por|a la vez) ?(?:uno|vez)?|en orden|secuencial\w*|one (?:at a time|by one)|in order|sequential\w*)\b/,
    description: ["Pide trabajo en paralelo y también en secuencia.", "The request asks for the work to be done both in parallel and in sequence."],
  },
];

export const RISK_RULES: readonly { id: string; pattern: RegExp; severity: Impact; text: Bi }[] = [
  { id: "auth", pattern: /\b(login|inicio sesion|iniciar sesion|autentica\w*|contrasena\w*|sign ?in|log ?in|auth\w*|passwords?)\b/, severity: "high", text: ["Toca la autenticación: un error puede dejar usuarios fuera o abrir accesos.", "This touches authentication: a mistake could lock users out or let the wrong people in."] },
  { id: "payments", pattern: /\b(pagos?|cobr\w*|tarjetas?|contratar|payments?|billing|credit cards?|hire|hiring)\b/, severity: "high", text: ["Puede mover dinero o crear obligaciones con personas.", "This could move money or create obligations to other people."] },
  { id: "destructive", pattern: /\b(borra\w*|elimina\w*|migra\w*|produccion|delete|drop|remove all|migrat\w*|production)\b/, severity: "high", text: ["Incluye acciones difíciles de deshacer o en producción.", "This includes actions that are hard to undo or that affect production."] },
  { id: "people", pattern: /\b(tareas fisicas|trabajadores|personas para realizar|physical tasks|gig workers?|workers)\b/, severity: "high", text: ["Involucra a personas en el mundo físico: seguridad, seguros y normativa laboral.", "This involves people in the physical world, so safety, insurance and labor law apply."] },
  { id: "personal-data", pattern: /\b(datos personales|clientes|usuarios|emails?|correos?|personal data|customers|users)\b/, severity: "medium", text: ["Puede tratar datos personales.", "This may involve personal data."] },
  { id: "concurrency", pattern: /\b(en paralelo|concurren\w*|in parallel|concurrent\w*)\b/, severity: "medium", text: ["El trabajo en paralelo puede chocar en los mismos archivos o datos.", "Parallel work can cause conflicts in the same files or data."] },
];

/** Answers that do not answer. */
export const NON_ANSWER = /^(?:no (?:se|lo se|idea)|ni idea|nada|eso|esto|lo de siempre|i don'?t know|dunno|idk|no idea|nothing|whatever|that|it|n\/?a|\?+|\.+|-+)[.!]?$/;

const ACCEPTANCE: Slot = {
  id: "acceptance", topic: ["Criterio de término", "Definition of done"], target: "acceptanceCriteria", blocking: false,
  covered: CRITERION,
  description: ["No dice cómo se comprueba que el resultado es correcto.", "The request doesn't say how to tell that the result is right."],
  question: ["¿Cómo comprobarás que quedó bien?", "How will you know it's done right?"],
};

export const TOPICS: readonly Topic[] = [
  {
    id: "bugfix", types: ["bugfix"],
    slots: [
      {
        id: "symptom", topic: ["Síntoma", "Symptom"], target: "context", blocking: true,
        covered: /\b(mensaje|dice que|muestra|pantalla en blanco|codigo \d+|error \d{3}|\b[45]\d\d\b|exception|stack|message|says|shows|blank)\b/,
        description: ["Falta el síntoma observable: mensaje de error, código o comportamiento.", "The visible symptom is missing: an error message, a code or a behavior."],
        question: ["¿Qué ocurre exactamente? Incluye el mensaje de error o lo que se ve.", "What exactly happens? Include the error message or describe what you see."],
      },
      {
        id: "reproduce", topic: ["Pasos para reproducir", "Steps to reproduce"], target: "context", blocking: false,
        covered: /\b(pasos|reproduc\w*|siempre que|cada vez que|steps|every time|whenever)\b/,
        description: ["Falta cuándo ocurre: siempre, a veces, con qué usuario o navegador.", "The request doesn't say when it happens: always or sometimes, and with which user or browser."],
        question: ["¿Cómo se reproduce y ocurre siempre o solo a veces?", "How can it be reproduced? Does it happen every time or only sometimes?"],
      },
      {
        id: "expected", topic: ["Comportamiento esperado", "Expected behavior"], target: "acceptanceCriteria", blocking: false,
        covered: /\b(deberia|se espera|esperado|should|expected)\b/,
        description: ["Falta qué debería pasar cuando funcione.", "The request doesn't say what should happen once it works."],
        question: ["¿Qué debería ocurrir cuando funcione bien?", "What should happen when it works correctly?"],
      },
      {
        id: "stack", topic: ["Proyecto y tecnología", "Project and stack"], target: "dependencies", blocking: false, covered: TECHNOLOGIES,
        description: ["No menciona el proyecto ni sus tecnologías.", "The request doesn't mention the project or its technologies."],
        question: ["¿Con qué tecnologías está hecho y dónde está ese código?", "What is it built with, and where is the code?"],
      },
    ],
    assumptions: [{ id: "regression", impact: "medium", text: ["Antes funcionaba y dejó de hacerlo.", "It used to work and stopped working."] }],
    suggestions: [{ id: "regression-test", field: "acceptanceCriteria", text: ["Una prueba reproduce el fallo antes del arreglo y pasa después.", "A test reproduces the failure before the fix and passes after it."] }],
  },
  {
    id: "performance", when: /\b(rendimiento|performance|lentitud|lent[oa]|slow|optimiza\w*|velocidad)\b/,
    slots: [
      {
        id: "metric", topic: ["Métrica y valor actual", "Metric and current value"], target: "context", blocking: true,
        covered: /\b(\d+ ?(?:ms|s|seg\w*|segundos|seconds|mb|gb|%|fps|rps)|latencia|latency|tiempo de carga|load time|memoria|memory|lcp|inp)\b/,
        description: ["\"Rendimiento\" puede ser carga, respuesta, memoria o costo; no dice cuál ni su valor actual.", "\"Performance\" can mean load, response, memory or cost; it does not say which one or its current value."],
        question: ["¿Qué operación es lenta, y cuánto tarda o consume hoy?", "What is slow, and how much time or resources does it take today?"],
      },
      {
        id: "target", topic: ["Meta", "Target"], target: "acceptanceCriteria", blocking: false,
        covered: /\b(menos de|bajar a|llegar a|under|below|less than|down to)\b/,
        description: ["Falta la mejora que se considera suficiente.", "The request doesn't say how much improvement is enough."],
        question: ["¿Qué valor sería suficiente?", "What result would be good enough?"],
      },
    ],
    assumptions: [{ id: "tests-describe", impact: "high", text: ["Las pruebas actuales describen el comportamiento que hay que conservar.", "The current tests describe the behavior that must be preserved."] }],
    suggestions: [{ id: "measure", field: "acceptanceCriteria", text: ["Se informa la misma medición antes y después del cambio.", "The same measurement is taken before and after the change, and both results are reported."] }],
  },
  {
    id: "parallel-agents", when: /\b(agentes?|agents?)\b.*\b(paralelo|parallel)\b|\b(paralelo|parallel)\b.*\b(agentes?|agents?)\b/,
    slots: [
      {
        id: "agent-tasks", topic: ["Trabajo a repartir", "Work to split"], target: "context", blocking: true,
        covered: /\b(tareas?:|modulos?|tasks?:|modules?)\b/,
        description: ["No dice qué tareas harán los agentes ni si son independientes.", "The request doesn't say which tasks the agents will do or whether those tasks are independent."],
        question: ["¿Qué tareas harán los agentes y en qué partes del proyecto?", "What will each agent work on, and in which parts of the project?"],
      },
      {
        id: "agent-tool", topic: ["Herramienta de agentes", "Agent tool"], target: "dependencies", blocking: false,
        covered: /\b(claude code|codex|gemini cli|opencode|cursor|copilot|orca|langgraph|worktrees?)\b/,
        description: ["No menciona con qué herramienta se ejecutan los agentes.", "The request doesn't mention which tool runs the agents."],
        question: ["¿Con qué herramienta ejecutas los agentes?", "What tool do you use to run the agents?"],
      },
      {
        id: "integration", topic: ["Integración", "Integration"], target: "constraints", blocking: false,
        covered: /\b(merge|integra\w*|revisa\w*|pull request|review)\b/,
        description: ["Falta quién integra y revisa los cambios.", "The request doesn't say who reviews and merges the changes."],
        question: ["¿Quién revisa e integra los cambios de cada agente?", "Who reviews and merges each agent's changes?"],
      },
    ],
    suggestions: [
      { id: "isolation", field: "constraints", text: ["Cada agente trabaja aislado y no edita los mismos archivos que otro.", "Each agent works in isolation, and no two agents edit the same files."] },
      { id: "green", field: "acceptanceCriteria", text: ["Las pruebas y el build pasan después de integrar cada cambio.", "The tests and the build pass after each change is merged."] },
    ],
  },
  {
    id: "marketplace", when: /\b(contratar|hire|hiring|marketplace|freelancers?|tareas fisicas|physical tasks)\b/,
    slots: [
      {
        id: "tasks-region", topic: ["Tareas y país", "Tasks and country"], target: "context", blocking: true,
        covered: /\b(en (?:chile|argentina|mexico|espana|colombia|peru|uruguay)|in the (?:us|uk)|limpieza|entregas|cleaning|deliver(?:y|ies))\b/,
        description: ["No dice qué tareas físicas ni en qué país: de eso dependen la ley y los seguros.", "The request doesn't say which physical tasks or which country. Laws and insurance depend on both."],
        question: ["¿Qué tareas físicas se podrán pedir y en qué país o ciudad?", "What physical tasks can be requested, and in which country or city?"],
      },
      {
        id: "authority", topic: ["Autoridad del agente", "Agent authority"], target: "constraints", blocking: true,
        covered: /\b(aprueba|aprobacion|limite de gasto|presupuesto|approv\w*|spending limit|budget)\b/,
        description: ["No dice quién autoriza la contratación ni el gasto.", "The request doesn't say who approves the hiring or the spending."],
        question: ["¿Puede el agente contratar y pagar solo, o una persona aprueba cada caso? ¿Con qué límite?", "Can the agent hire and pay on its own, or does a person approve each case? What is the spending limit?"],
      },
      {
        id: "proof", topic: ["Verificación del trabajo", "Proof of work"], target: "acceptanceCriteria", blocking: false,
        covered: /\b(foto|evidencia|comprobante|photo|evidence|proof)\b/,
        description: ["Falta cómo se comprueba que la tarea se hizo.", "The request doesn't say how to check that the task was done."],
        question: ["¿Cómo se comprueba que la persona terminó la tarea?", "How will you confirm that the person finished the task?"],
      },
    ],
  },
  {
    id: "real-estate", when: /\b(casas|inmobiliari\w*|propiedades|departamentos|houses|real estate|properties|homes)\b/,
    slots: [
      {
        id: "seller", topic: ["Quién lo usa", "Who uses it"], target: "context", blocking: true,
        covered: /\b(inmobiliaria|corredor\w*|agencia|propietari\w*|agency|realtors?|brokers?|owners?)\b/,
        description: ["No dice quién vende: una inmobiliaria, un corredor o el dueño.", "The request doesn't say who is selling: an agency, a broker or the owner."],
        question: ["¿Quién lo usará para vender y en qué ciudad o mercado?", "Who will use it to sell homes, and in which city or market?"],
      },
      {
        id: "ai-role", topic: ["Papel de la IA", "Role of AI"], target: "objectives", blocking: true,
        covered: /\b(chatbot|descripciones|tasacion|recomend\w*|calific\w*|responder|descriptions|valuation|recommend\w*|qualif\w*|answer)\b/,
        description: ["No dice qué parte de la venta hará la IA.", "The request doesn't say which part of the sale AI will handle."],
        question: ["¿Qué debe hacer la IA: atender interesados, redactar anuncios, estimar precios u otra cosa?", "What should AI do: answer leads, write listings, estimate prices or something else?"],
      },
    ],
  },
  {
    id: "software", types: ["software", "architecture"],
    slots: [
      {
        id: "users", topic: ["Usuarios", "Users"], target: "context", blocking: false,
        covered: /\b(usuarios?|clientes?|equipo|personas|users?|customers?|team|people|agentes?|agents?)\b/,
        description: ["No dice quién lo usará.", "The request doesn't say who will use it."],
        question: ["¿Quién lo usará y para qué?", "Who will use it, and for what?"],
      },
      {
        id: "stack", topic: ["Proyecto y tecnología", "Project and stack"], target: "dependencies", blocking: false, covered: TECHNOLOGIES,
        description: ["No menciona el proyecto ni sus tecnologías.", "The request doesn't mention the project or its technologies."],
        question: ["¿Es un proyecto existente? ¿Con qué tecnologías?", "Is this an existing project? What technologies does it use?"],
      },
      ACCEPTANCE,
    ],
  },
  {
    id: "research", types: ["research"],
    slots: [
      {
        id: "decision", topic: ["Decisión que apoya", "Decision it supports"], target: "context", blocking: false, covered: /\b(para decidir|para elegir|to decide|to choose|porque|because)\b/,
        description: ["No dice qué decisión depende de la investigación.", "The request doesn't say which decision depends on the research."],
        question: ["¿Qué decisión vas a tomar con el resultado?", "What decision will you make based on the result?"],
      },
      {
        id: "sources", topic: ["Fuentes y fecha", "Sources and date"], target: "constraints", blocking: false, covered: /\b(fuentes?|oficial\w*|ultimos|desde 20\d\d|sources?|official|last|since 20\d\d)\b/,
        description: ["Falta qué fuentes son válidas y de qué fecha.", "The request doesn't say which sources are acceptable or how recent they should be."],
        question: ["¿Qué fuentes aceptas y qué tan recientes?", "What sources are acceptable, and how recent should they be?"],
      },
      {
        id: "format", topic: ["Formato del resultado", "Result format"], target: "expectedOutput", blocking: false, covered: OUTPUT,
        description: ["No dice cómo entregar el resultado.", "The request doesn't say how to deliver the result."],
        question: ["¿En qué formato y con qué extensión lo quieres?", "What format and length do you want?"],
      },
    ],
    suggestions: [{ id: "cite", field: "acceptanceCriteria", text: ["Cada afirmación importante cita su fuente.", "Every important claim cites its source."] }],
  },
  {
    id: "business", types: ["business"],
    slots: [
      {
        id: "customer", topic: ["Cliente", "Customer"], target: "context", blocking: false, covered: /\b(clientes? (?:de|que|son)|para (?:empresas|pymes)|inmobiliaria|agency|customers? (?:who|are)|for (?:companies|smbs))\b/,
        description: ["No define a quién va dirigido.", "The request doesn't say who it is for."],
        question: ["¿Quién es el cliente y qué problema tiene hoy?", "Who is the customer, and what problem do they have today?"],
      },
      {
        id: "budget", topic: ["Presupuesto y plazo", "Budget and deadline"], target: "constraints", blocking: false, covered: /\b(presupuesto|plazo|semanas|meses|budget|deadline|weeks|months|\$ ?\d+|usd)\b/,
        description: ["No menciona presupuesto ni plazo.", "The request doesn't mention a budget or a deadline."],
        question: ["¿Con qué presupuesto y plazo cuentas?", "What budget and deadline do you have?"],
      },
      ACCEPTANCE,
    ],
  },
  {
    id: "content", types: ["content"],
    slots: [
      {
        id: "audience", topic: ["Público", "Audience"], target: "context", blocking: true, covered: /\b(para (?:principiantes|desarrolladores|clientes|ninos)|publico|audiencia|audience|for (?:beginners|developers|customers|kids))\b/,
        description: ["No dice para quién es el contenido.", "The request doesn't say who the content is for."],
        question: ["¿Para quién es y qué debería hacer o saber después de leerlo?", "Who is it for, and what should they do or know after reading it?"],
      },
      {
        id: "length", topic: ["Formato y extensión", "Format and length"], target: "expectedOutput", blocking: false, covered: /\b(\d+ (?:palabras|minutos|paginas|words|minutes|pages)|hilo|thread)\b/,
        description: ["Falta el canal, el formato y la extensión.", "The channel, format and length are missing."],
        question: ["¿Dónde se publicará y con qué extensión y tono?", "Where will it be published, and what length and tone should it have?"],
      },
    ],
  },
  {
    id: "data", types: ["data"],
    slots: [
      {
        id: "dataset", topic: ["Datos", "Data"], target: "context", blocking: true, covered: /\b(csv|excel|tabla|base de datos|columnas?|database|table|columns?|spreadsheet)\b/,
        description: ["No dice qué datos analizar ni qué contienen.", "The request doesn't say which data to analyze or what it contains."],
        question: ["¿Qué datos hay que analizar, dónde están y qué columnas tienen?", "What data should be analyzed, where is it, and what columns does it have?"],
      },
      {
        id: "data-question", topic: ["Pregunta a responder", "Question to answer"], target: "objectives", blocking: false, covered: /\?|\b(por que|cuant\w*|cual\w*|why|how many|which)\b/,
        description: ["No dice qué pregunta debe responder el análisis.", "The request doesn't say which question the analysis should answer."],
        question: ["¿Qué pregunta concreta debe responder el análisis?", "What specific question should the analysis answer?"],
      },
      ACCEPTANCE,
    ],
  },
  {
    id: "general", types: ["general", "custom"],
    slots: [
      {
        id: "result", topic: ["Resultado esperado", "Expected result"], target: "expectedOutput", blocking: false, covered: OUTPUT,
        description: ["No describe el resultado final.", "The request doesn't describe the final result."],
        question: ["¿Qué quieres tener en la mano al terminar?", "What do you want to end up with?"],
      },
      ACCEPTANCE,
    ],
  },
];
