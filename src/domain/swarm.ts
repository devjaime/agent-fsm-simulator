import { billCall, callSeconds, compactAgent, coreAgent, ctxOf, moveAgent, toolSuccess, type CoreAgent } from "./agentcore";
import { startupTokens, type HarnessSettings, type Hooks, type Loadout } from "./catalog";
import { fmtK, pct, type EventKind, type FailReason, type Params, type RunStatus, type SimEvent } from "./engine";
import { TERMINAL, type AgentEvent } from "./fsm";
import { stepOdds, think } from "./loop";
import type { ModelProfile } from "./models";
import { createRng, type Rng } from "./rng";

/**
 * Swarm mode: a pentest of a pre-production target by a swarm of agents (after José Ramón
 * Palanco's “Cómo funciona un enjambre de agentes de IA para hacer pentest”). The target is
 * a seeded attack-surface graph with hidden vulnerabilities. It is explored either by an
 * orchestrator with specialized agents (the classic design) or by identical agents with no
 * orchestrator that coordinate through a shared substrate, a shared graph DB and a chat.
 */

// ------------------------------------------------------------------ target model

export type SurfaceKind = "target" | "host" | "port" | "endpoint" | "form" | "param" | "file";
export type VulnCategory = "sqli" | "xss" | "idor" | "auth" | "misconfig" | "exposure";
export type Artifact = "user_id" | "session" | "api_key";
export type Topology = "orchestrator" | "swarm";
export type SpecialistRole = "recon" | "injection" | "client" | "access";
export type SwarmRole = "orchestrator" | "swarm" | SpecialistRole;

export const VULN_CATEGORIES: readonly VulnCategory[] = ["sqli", "xss", "idor", "auth", "misconfig", "exposure"];
export const ARTIFACTS: readonly Artifact[] = ["user_id", "session", "api_key"];
export const SPECIALIST_ROLES: readonly SpecialistRole[] = ["recon", "injection", "client", "access"];

/** What each specialist's skills cover. Identical swarm agents cover everything. */
export const SPECIALTY: Record<SpecialistRole, readonly VulnCategory[]> = {
  recon: ["misconfig", "exposure"],
  injection: ["sqli"],
  client: ["xss"],
  access: ["idor", "auth"],
};

/** The category an orchestrator expects on each kind of node: it routes the node by it. */
export const TYPICAL: Record<Exclude<SurfaceKind, "target">, VulnCategory> = {
  host: "misconfig",
  port: "misconfig",
  endpoint: "idor",
  form: "xss",
  param: "sqli",
  file: "exposure",
};

export function routedRole(kind: SurfaceKind): SpecialistRole {
  if (kind === "target") return "recon";
  const cat = TYPICAL[kind];
  return SPECIALIST_ROLES.find((r) => SPECIALTY[r].includes(cat))!;
}

export interface Vuln {
  category: VulnCategory;
  /** Within the skills of the specialist the node is routed to (or of recon, which maps every node). */
  obvious: boolean;
  /** A chained vulnerability: exploiting it needs an artifact found elsewhere. */
  needs: Artifact | null;
  found: boolean;
  foundBy: string | null;
  foundT: number | null;
  /** Detected but not exploitable yet (artifact missing). */
  blocked: boolean;
}

export interface SurfaceNode {
  id: number;
  kind: SurfaceKind;
  label: string;
  parent: number | null;
  children: number[];
  depth: number;
  vuln: Vuln | null;
  /** Artifact that exploring this node reveals (a user ID in a response, a key in a file). */
  leaks: Artifact | null;
  /** Children revealed (mapped) at least once. */
  mapped: boolean;
  /** Tested for vulnerabilities at least once. */
  tested: boolean;
  visits: number;
  /** Substrate claim: the agent working on it right now. */
  claim: string | null;
  probers: string[];
}

// ------------------------------------------------------------------ scenarios & settings

export interface SwarmSettings {
  topology: Topology;
  /** Agents in the swarm (specialists, in the orchestrator topology). */
  size: number;
  /** Agents check a shared board before acting, so they never work on the same node. */
  substrate: boolean;
  /** Shared graph DB: every discovered node and finding is visible to all agents. */
  sharedDb: boolean;
  /** Agents can ask each other for information and share ideas when stuck. */
  chat: boolean;
  /** Second version: agents that find something lead an area; the swarm can depose them. */
  leaders: boolean;
  agentMaxTurns: number;
  budgetUsd: number;
}

export interface SwarmScenario {
  kind: "swarm";
  id: string;
  title: string;
  prompt: string;
  lesson: string;
  nodes: number;
  hosts: number;
  vulns: number;
  /** Share of vulnerabilities outside the routed specialist's skills. */
  nonObvious: number;
  /** Share of vulnerabilities that need an artifact from another node. */
  chained: number;
  /** Tool calls needed to probe one node. */
  probes: { min: number; max: number };
  result: { min: number; max: number };
  toolDifficulty: number;
  detectDifficulty: number;
  setup: { swarm?: Partial<SwarmSettings>; settings?: Partial<HarnessSettings>; hooks?: Partial<Hooks> };
  challenge: { maxCost: number; maxTime: number; minFound: number; minChained: number };
}

export function defaultSwarmSettings(): SwarmSettings {
  return {
    topology: "swarm", size: 8, substrate: true, sharedDb: true, chat: true, leaders: false,
    agentMaxTurns: 400, budgetUsd: 40,
  };
}

export const SWARM_SCENARIOS: readonly SwarmScenario[] = [
  {
    kind: "swarm",
    id: "swarm-specialists",
    title: "Specialists vs identical agents",
    prompt: "Pentest the staging app: map the attack surface and exploit what you find",
    lesson: "An orchestrator that routes each node to a specialist only tests what it expects there: an IDOR hiding in a form or an exposed key on an API port is never looked for. Specializing biases the results, and every report also has to pass through one context. Identical agents with less context test everything they touch. (From José Ramón Palanco's talk on agent swarms for pentesting.)",
    nodes: 60, hosts: 4, vulns: 14, nonObvious: 0.4, chained: 0.3,
    probes: { min: 2, max: 3 }, result: { min: 1_500, max: 4_500 }, toolDifficulty: 0.1, detectDifficulty: 0.03,
    setup: { swarm: { topology: "orchestrator" } },
    challenge: { maxCost: 12, maxTime: 600, minFound: 0.7, minChained: 0.6 },
  },
  {
    kind: "swarm",
    id: "swarm-substrate",
    title: "Swarm without a substrate",
    prompt: "Eight identical agents, no orchestrator: pentest the staging app",
    lesson: "Without an orchestrator, the swarm coordinates through what it leaves behind. A substrate (“who is doing what”) keeps agents from stepping on each other, a shared graph DB turns eight private maps into one, and the chat lets an agent that needs a valid user ID get it from whoever saw one. Leaders, if on, pull the swarm toward the areas that keep paying off.",
    nodes: 70, hosts: 5, vulns: 16, nonObvious: 0.3, chained: 0.4,
    probes: { min: 2, max: 3 }, result: { min: 1_500, max: 4_500 }, toolDifficulty: 0.1, detectDifficulty: 0.03,
    setup: { swarm: { topology: "swarm", substrate: false, sharedDb: false, chat: false } },
    challenge: { maxCost: 12, maxTime: 600, minFound: 0.75, minChained: 0.6 },
  },
];

export function findSwarmScenario(id: string): SwarmScenario {
  const s = SWARM_SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown swarm scenario: ${id}`);
  return s;
}

export function isSwarmScenario(id: string): boolean {
  return SWARM_SCENARIOS.some((x) => x.id === id);
}

export function applySwarmSetup(sc: SwarmScenario, loadout: Loadout, settings: HarnessSettings, swarm: SwarmSettings) {
  return {
    loadout: { ...loadout, hooks: { ...loadout.hooks, ...sc.setup.hooks } },
    settings: { ...settings, ...sc.setup.settings },
    swarm: { ...swarm, ...sc.setup.swarm },
  };
}

// ------------------------------------------------------------------ runtime types

type JobMode = "full" | "map" | "test" | "exploit";

interface Job {
  node: number;
  mode: JobMode;
  left: number;
  /** Cost of the agent when the job started, to price wasted (duplicate) work. */
  costAtStart: number;
  /** Artifact handed over with the job (orchestrator topology). */
  artifact: Artifact | null;
}

export interface SwarmAgent extends CoreAgent {
  role: SwarmRole;
  job: Job | null;
  /** Nodes this agent knows about (its own map, used when there is no shared DB). */
  known: Set<number>;
  explored: Set<number>;
  memory: Set<Artifact>;
  /** Chained vulnerabilities it detected but could not exploit yet. */
  blocked: number[];
  /** Nodes it can exploit now (it received the missing artifact). */
  ready: number[];
  /** Pending chat questions to post. */
  asks: { node: number; art: Artifact }[];
  waitUntil: number;
  repeatCount: number;
  loopTurns: number;
  pendingOut: number;
  pendingResult: { ok: boolean; tokens: number } | null;
  /** Leadership: the area (node ids) it is pulling the swarm toward, until when. */
  lead: { area: Set<number>; until: number } | null;
  found: number;
}

export type ChatKind = "ask" | "answer" | "found" | "idea" | "lead" | "depose";

export interface ChatMessage {
  t: number;
  from: string;
  to: string | null;
  kind: ChatKind;
  node: number | null;
  art: Artifact | null;
}

interface Request {
  from: string;
  node: number;
  art: Artifact;
  answerAt: number | null;
  holder: string | null;
  answered: boolean;
}

interface Report {
  node: number;
  mode: JobMode;
  role: SpecialistRole;
  leaks: Artifact | null;
  blocked: boolean;
}

export interface SwarmConfig {
  scenario: SwarmScenario;
  orchestratorModel: ModelProfile;
  agentModel: ModelProfile;
  loadout: Loadout;
  settings: HarnessSettings;
  swarm: SwarmSettings;
  seed: number;
}

export interface SwarmSample {
  t: number;
  found: number;
  explored: number;
  cost: number;
  active: number;
  messages: number;
}

export interface SwarmTotals {
  cost: number;
  tokensIn: number;
  cachedIn: number;
  tokensOut: number;
  agents: number;
  active: number;
  nodes: number;
  known: number;
  explored: number;
  vulns: number;
  found: number;
  foundShare: number;
  chained: number;
  foundChained: number;
  chainedShare: number;
  blocked: number;
  duplicates: number;
  wastedCost: number;
  messages: number;
  asks: number;
  answers: number;
  ideas: number;
  leadersElected: number;
  leadersDeposed: number;
  orchestratorCtx: number;
  progress: number;
}

const MAX_EVENTS = 800;
const MAX_MESSAGES = 400;
const SAMPLE_EVERY = 5;
const TIME_CAP_FACTOR = 4;
const REPORT_TOKENS = 700;
const BRIEF_TOKENS = 250;
const CHAT_TOKENS = 150;
const BOARD_TOKENS = 300;
const ASK_WAIT = 25;
const LEAD_TTL = 90;
const MAX_LEADERS = 2;
const IDLE_POLL = 3;

const HOSTS = ["www", "api", "admin", "auth", "cdn", "mail", "beta"];
const LABELS: Record<Exclude<SurfaceKind, "target" | "host">, string[]> = {
  port: [":22 ssh", ":5432 postgres", ":8080 debug", ":6379 redis", ":9200 search"],
  endpoint: ["/users", "/orders", "/login", "/search", "/invoices", "/profile", "/export", "/reset", "/cart", "/stats", "/upload", "/admin"],
  form: ["login form", "search form", "contact form", "upload form", "signup form"],
  param: ["?id", "?q", "?sort", "?file", "?redirect", "?page", "?token"],
  file: ["/.env", "/backup.zip", "/.git/", "/robots.txt", "/config.js"],
};
const CHILD_KINDS: Partial<Record<SurfaceKind, { kind: SurfaceKind; w: number }[]>> = {
  host: [{ kind: "port", w: 0.18 }, { kind: "endpoint", w: 0.47 }, { kind: "form", w: 0.2 }, { kind: "file", w: 0.15 }],
  endpoint: [{ kind: "param", w: 1 }],
  form: [{ kind: "param", w: 1 }],
};
const MAX_CHILDREN: Partial<Record<SurfaceKind, number>> = { host: 12, endpoint: 3, form: 2 };
const LEAK_KINDS: Record<Artifact, SurfaceKind[]> = {
  user_id: ["endpoint", "param"],
  session: ["form", "endpoint"],
  api_key: ["file", "port"],
};

// ------------------------------------------------------------------ simulation

export class SwarmSimulation {
  readonly kind = "swarm" as const;
  readonly cfg: SwarmConfig;
  readonly nodes: SurfaceNode[] = [];
  readonly agents: SwarmAgent[] = [];
  readonly orchestrator: SwarmAgent | null = null;
  readonly chat: ChatMessage[] = [];
  readonly events: SimEvent[] = [];
  readonly samples: SwarmSample[] = [];
  t = 0;
  status: RunStatus = "ready";
  failReason: FailReason | null = null;

  private readonly rng: Rng;
  private readonly byId = new Map<string, SwarmAgent>();
  /** The shared graph DB (only read when sharedDb is on). */
  private readonly dbKnown = new Set<number>([0]);
  private readonly requests: Request[] = [];
  private readonly queues: Record<SpecialistRole, Job[]> = { recon: [], injection: [], client: [], access: [] };
  private reports: Report[] = [];
  private pendingJobs: { role: SpecialistRole; job: Job }[] = [];
  /** What the orchestrator has learned from reports (artifacts) and still has to route (blocked nodes). */
  private readonly orchArtifacts = new Set<Artifact>();
  private orchBlocked: Report[] = [];
  private cost = 0;
  private messageCount = 0;
  private stats = { duplicates: 0, wastedCost: 0, asks: 0, answers: 0, ideas: 0, elected: 0, deposed: 0 };

  constructor(cfg: SwarmConfig) {
    this.cfg = cfg;
    this.rng = createRng(cfg.seed);
    this.buildTarget();
    const base = startupTokens(cfg.loadout, cfg.settings, "subagent").total;
    const sw = cfg.swarm;
    if (sw.topology === "orchestrator") {
      const o = this.makeAgent("orchestrator", "orchestrator", "orchestrator", cfg.orchestratorModel,
        startupTokens(cfg.loadout, cfg.settings, "orchestrator").total);
      (this as { orchestrator: SwarmAgent | null }).orchestrator = o;
      const n: Record<SpecialistRole, number> = { recon: 0, injection: 0, client: 0, access: 0 };
      for (let i = 0; i < Math.max(4, sw.size); i++) {
        const role = SPECIALIST_ROLES[i % SPECIALIST_ROLES.length];
        n[role]++;
        // Specialists carry their skill bodies in context: a bigger, narrower prompt.
        this.makeAgent(`${role}-${n[role]}`, `${role}-${n[role]}`, role, cfg.agentModel, base + 4_000);
      }
    } else {
      for (let i = 0; i < sw.size; i++) this.makeAgent(`a${i + 1}`, `a${i + 1}`, "swarm", cfg.agentModel, base);
    }
  }

  agent(id: string): SwarmAgent | undefined {
    return this.byId.get(id);
  }

  node(id: number): SurfaceNode | undefined {
    return this.nodes[id];
  }

  /** Nodes visible on the shared map (all known nodes with a shared DB, the union of private maps otherwise). */
  isKnown(id: number): boolean {
    if (this.cfg.swarm.topology === "swarm" && !this.cfg.swarm.sharedDb) return this.agents.some((a) => a.known.has(id));
    return this.dbKnown.has(id);
  }

  totals(): SwarmTotals {
    let cost = 0, tokensIn = 0, cachedIn = 0, tokensOut = 0, active = 0;
    for (const a of this.agents) {
      cost += a.cost; tokensIn += a.tokensIn; cachedIn += a.cachedIn; tokensOut += a.tokensOut;
      if (a.job) active++;
    }
    const vulns = this.nodes.filter((n) => n.vuln);
    const chained = vulns.filter((n) => n.vuln!.needs);
    const found = vulns.filter((n) => n.vuln!.found).length;
    const foundChained = chained.filter((n) => n.vuln!.found).length;
    const explored = this.nodes.filter((n) => n.mapped || n.tested).length;
    const known = this.nodes.filter((n) => this.isKnown(n.id)).length;
    return {
      cost, tokensIn, cachedIn, tokensOut,
      agents: this.agents.filter((a) => a.role !== "orchestrator").length, active,
      nodes: this.nodes.length, known, explored,
      vulns: vulns.length, found, foundShare: vulns.length ? found / vulns.length : 1,
      chained: chained.length, foundChained, chainedShare: chained.length ? foundChained / chained.length : 1,
      blocked: vulns.filter((n) => n.vuln!.blocked && !n.vuln!.found).length,
      duplicates: this.stats.duplicates, wastedCost: this.stats.wastedCost,
      messages: this.messageCount, asks: this.stats.asks, answers: this.stats.answers, ideas: this.stats.ideas,
      leadersElected: this.stats.elected, leadersDeposed: this.stats.deposed,
      orchestratorCtx: this.orchestrator ? ctxOf(this.orchestrator) : 0,
      progress: this.nodes.length ? explored / this.nodes.length : 1,
    };
  }

  /** A run that has not finished by 4× the time goal is stopped. */
  timeCap(): number {
    return this.cfg.scenario.challenge.maxTime * TIME_CAP_FACTOR;
  }

  runToEnd(): void {
    while (this.status === "ready" || this.status === "running") this.step();
  }

  /** Advance the world by one simulated second. */
  step(): void {
    if (this.status === "ready") {
      this.status = "running";
      this.log("info", "sw_start", { n: this.agents.filter((a) => a.role !== "orchestrator").length, topology: this.cfg.swarm.topology }, "swarm", "swarm");
      if (this.orchestrator) this.queues.recon.push(this.newJob(0, "map", null, null));
      for (const a of this.agents) this.go(a, "start");
    }
    if (this.status !== "running") return;
    this.t++;
    for (const a of this.agents) {
      if (this.status !== "running") break;
      this.tickAgent(a);
    }
    if (this.cfg.swarm.chat && this.cfg.swarm.topology === "swarm") this.tickChat();
    if (this.cfg.swarm.leaders && this.cfg.swarm.topology === "swarm") this.tickLeaders();
    if (this.status === "running" && this.cost > this.cfg.swarm.budgetUsd) this.endRun({ code: "budget", params: { usd: this.cfg.swarm.budgetUsd } });
    if (this.status === "running" && this.t >= this.timeCap()) this.endRun({ code: "time_limit", params: {} });
    if (this.status === "running" && this.agents.every((a) => TERMINAL.has(a.state))) this.finish();
    if (this.t % SAMPLE_EVERY === 0 || this.status !== "running") this.sample();
  }

  // ---------------------------------------------------------------- target generation

  private buildTarget(): void {
    const sc = this.cfg.scenario;
    const r = this.rng;
    const add = (kind: SurfaceKind, label: string, parent: number | null): SurfaceNode => {
      const p = parent === null ? null : this.nodes[parent];
      const n: SurfaceNode = {
        id: this.nodes.length, kind, label, parent, children: [], depth: p ? p.depth + 1 : 0,
        vuln: null, leaks: null, mapped: false, tested: false, visits: 0, claim: null, probers: [],
      };
      this.nodes.push(n);
      p?.children.push(n.id);
      return n;
    };
    add("target", "staging.target", null);
    const hosts = Math.min(sc.hosts, HOSTS.length);
    for (let i = 0; i < hosts; i++) add("host", `${HOSTS[i]}.staging`, 0);
    const used: Record<string, number> = {};
    const label = (kind: SurfaceKind) => {
      const list = LABELS[kind as keyof typeof LABELS];
      const base = list[r.int(0, list.length - 1)];
      used[base] = (used[base] ?? 0) + 1;
      return used[base] > 1 ? `${base}${used[base]}` : base;
    };
    let guard = 0;
    while (this.nodes.length < sc.nodes && guard++ < 10_000) {
      const parents = this.nodes.filter((n) => CHILD_KINDS[n.kind] && n.children.length < (MAX_CHILDREN[n.kind] ?? 0));
      if (!parents.length) break;
      const weight = (n: SurfaceNode) => (n.kind === "host" ? 3 : n.kind === "endpoint" ? 1 : 0.6);
      const parent = this.pick(parents, weight);
      const kind = this.pick(CHILD_KINDS[parent.kind]!, (c) => c.w).kind;
      add(kind, label(kind), parent.id);
    }

    // Artifacts first, so chained vulnerabilities always have a source.
    const leakFor = (art: Artifact) => {
      const pool = this.nodes.filter((n) => LEAK_KINDS[art].includes(n.kind) && !n.leaks);
      const any = this.nodes.filter((n) => n.id > 0 && !n.leaks);
      const n = (pool.length ? pool : any)[r.int(0, (pool.length ? pool : any).length - 1)];
      n.leaks = art;
    };
    for (const art of ARTIFACTS) {
      leakFor(art);
      if (r.chance(0.5)) leakFor(art);
    }

    // Vulnerabilities cluster in two weak hosts; the rest are spread out.
    const hostIds = this.nodes.filter((n) => n.kind === "host").map((n) => n.id);
    const weak = new Set(hostIds.slice().sort(() => r.next() - 0.5).slice(0, 2));
    const hostOf = (n: SurfaceNode): number => {
      let x = n;
      while (x.parent !== null && x.kind !== "host") x = this.nodes[x.parent];
      return x.id;
    };
    const candidates = this.nodes.filter((n) => n.id > 0);
    for (let i = 0; i < sc.vulns; i++) {
      const free = candidates.filter((n) => !n.vuln);
      if (!free.length) break;
      const n = this.pick(free, (x) => (weak.has(hostOf(x)) ? 4 : 1));
      const kind = n.kind as Exclude<SurfaceKind, "target">;
      // Recon maps every node and checks its own categories there too: those are covered as well.
      const covered = [...SPECIALTY[routedRole(kind)], ...SPECIALTY.recon];
      const obvious = !r.chance(sc.nonObvious);
      const outside = VULN_CATEGORIES.filter((c) => !covered.includes(c));
      const category = obvious ? TYPICAL[kind] : outside[r.int(0, outside.length - 1)];
      const needs = r.chance(sc.chained) ? ARTIFACTS[r.int(0, ARTIFACTS.length - 1)] : null;
      n.vuln = { category, obvious, needs, found: false, foundBy: null, foundT: null, blocked: false };
    }
  }

  private pick<T>(items: readonly T[], weight: (x: T) => number): T {
    let total = 0;
    for (const x of items) total += weight(x);
    let roll = this.rng.next() * total;
    for (const x of items) {
      roll -= weight(x);
      if (roll <= 0) return x;
    }
    return items[items.length - 1];
  }

  // ---------------------------------------------------------------- agents

  private makeAgent(id: string, name: string, role: SwarmRole, model: ModelProfile, ctxBase: number): SwarmAgent {
    const a: SwarmAgent = {
      ...coreAgent(id, name, model, ctxBase, this.t),
      role, job: null, known: new Set([0]), explored: new Set(), memory: new Set(), blocked: [], ready: [], asks: [],
      waitUntil: 0, repeatCount: 0, loopTurns: 0, pendingOut: 0, pendingResult: null, lead: null, found: 0,
    };
    this.agents.push(a);
    this.byId.set(a.id, a);
    return a;
  }

  private newJob(node: number, mode: JobMode, a: SwarmAgent | null, artifact: Artifact | null): Job {
    const sc = this.cfg.scenario;
    const left = mode === "exploit" ? 1 : this.rng.int(sc.probes.min, sc.probes.max);
    return { node, mode, left, costAtStart: a?.cost ?? 0, artifact };
  }

  private go(a: SwarmAgent, event: AgentEvent): void {
    moveAgent(a, event, this.t);
    this.enter(a);
  }

  private fail(a: SwarmAgent, event: AgentEvent, reason: FailReason): void {
    if (TERMINAL.has(a.state)) return;
    a.failReason = reason;
    this.go(a, event);
  }

  private enter(a: SwarmAgent): void {
    const r = this.rng;
    switch (a.state) {
      case "planning":
        a.pendingOut = think(a, a.role === "orchestrator" ? 400 : r.int(300, 800), r);
        if (a.deepThink) this.log("loop", "marathon", { tokens: fmtK(a.pendingOut) }, a.id, a.name);
        a.busy = callSeconds(a, a.pendingOut);
        break;
      case "tool_call": {
        const ok = r.chance(this.toolOdds(a));
        a.pendingResult = { ok, tokens: r.int(this.cfg.scenario.result.min, this.cfg.scenario.result.max) };
        a.busy = r.int(3, 7);
        break;
      }
      case "observing":
      case "waiting":
        a.busy = 1;
        break;
      case "delegating":
        a.busy = callSeconds(a, a.pendingOut);
        break;
      case "compacting":
        a.busy = 2 + callSeconds(a, 2_500);
        break;
      case "verifying":
        a.busy = r.int(2, 4);
        break;
      case "looping":
        a.busy = r.int(3, 6);
        break;
      case "done":
      case "failed":
        a.busy = 0;
        this.releaseJob(a);
        break;
      case "idle":
        break;
    }
  }

  private toolOdds(a: SwarmAgent): number {
    const skill = a.role !== "swarm" && a.role !== "orchestrator" ? 0.03 : 0;
    return Math.min(0.99, toolSuccess(a.model, this.cfg.scenario.toolDifficulty, a.deepThink) + skill);
  }

  private tickAgent(a: SwarmAgent): void {
    if (TERMINAL.has(a.state) || a.state === "idle") return;
    a.busy--;
    if (a.busy > 0) return;
    switch (a.state) {
      case "planning":
        return a.role === "orchestrator" ? this.orchestratorPlan(a) : this.plan(a);
      case "tool_call":
        return this.go(a, "result");
      case "observing":
        return this.observe(a);
      case "delegating":
        return a.role === "orchestrator" ? this.orchestratorDelegate(a) : this.go(a, "spawned");
      case "waiting":
        return a.role === "orchestrator" ? this.orchestratorWait(a) : this.waitForAnswer(a);
      case "compacting":
        return this.compact(a);
      case "verifying":
        return this.go(a, "pass");
      case "looping":
        return this.loop(a);
      default:
        return;
    }
  }

  /** Bill a model call; false if the run ended on it. */
  private call(a: SwarmAgent, out: number, append = true): boolean {
    const c = billCall(a, out, this.cfg.settings.promptCaching, append);
    this.cost += c;
    return this.status === "running";
  }

  /** Turn cap, context overflow and auto-compaction. Returns true if it moved the agent. */
  private guard(a: SwarmAgent): boolean {
    const s = this.cfg.settings;
    if (a.turns >= this.cfg.swarm.agentMaxTurns) {
      this.fail(a, "turn_limit", { code: "turn_limit", params: { n: this.cfg.swarm.agentMaxTurns } });
      return true;
    }
    const ctx = ctxOf(a);
    const canCompact = a.state === "planning" || a.state === "observing" || a.state === "waiting" || a.state === "looping";
    if (ctx > a.model.contextWindow) {
      if (s.autoCompact && canCompact) {
        this.go(a, "threshold");
        return true;
      }
      const params = { tokens: fmtK(ctx), window: fmtK(a.model.contextWindow) };
      this.fail(a, "overflow", { code: "overflow", params });
      if (a.role === "orchestrator") this.endRun({ code: "overflow", params });
      return true;
    }
    if (s.autoCompact && canCompact && ctx > s.compactThreshold * a.model.contextWindow && a.ctxHistory > 8_000) {
      this.go(a, "threshold");
      return true;
    }
    return false;
  }

  private compact(a: SwarmAgent): void {
    const before = ctxOf(a);
    this.cost += compactAgent(a, this.cfg.settings.promptCaching);
    this.log("compact", "sw_compacted", { from: fmtK(before), to: fmtK(ctxOf(a)) }, a.id, a.name);
    this.go(a, "compacted");
  }

  // ---------------------------------------------------------------- swarm & specialist work

  /** Decide the next move: keep probing, exploit, ask the swarm, wait, or finish. */
  private plan(a: SwarmAgent): void {
    if (this.guard(a)) return;
    if (!a.job) {
      if (a.role === "swarm") {
        if (a.asks.length && this.cfg.swarm.chat) return this.ask(a);
        a.job = this.nextSwarmJob(a);
      } else a.job = this.nextSpecialistJob(a);
      if (!a.job) {
        if (this.shouldWait(a)) {
          a.busy = IDLE_POLL;
          return;
        }
        return this.go(a, "verify");
      }
    }
    if (!this.call(a, a.pendingOut)) return;
    if (this.guard(a)) return;
    this.go(a, "act");
  }

  private nextSwarmJob(a: SwarmAgent): Job | null {
    // Exploit first: it received the artifact a chained vulnerability needed.
    while (a.ready.length) {
      const id = a.ready.shift()!;
      if (!this.nodes[id].vuln?.found) return this.newJob(id, "exploit", a, null);
    }
    const sw = this.cfg.swarm;
    a.ctxHistory += (sw.substrate ? BOARD_TOKENS : 0) + (sw.sharedDb ? BOARD_TOKENS : 0);
    const known = sw.sharedDb ? this.dbKnown : a.known;
    const leads = this.agents.filter((x) => x.lead && !TERMINAL.has(x.state));
    const free: SurfaceNode[] = [];
    for (const id of known) {
      const n = this.nodes[id];
      const done = sw.sharedDb ? n.tested : a.explored.has(id);
      if (done) continue;
      if (sw.substrate && n.claim && n.claim !== a.id) continue;
      free.push(n);
    }
    if (!free.length) return null;
    const weight = (n: SurfaceNode) => (leads.some((l) => l.lead!.area.has(n.id)) ? 6 : 1) / (1 + n.depth * 0.15);
    const n = this.pick(free, weight);
    if (sw.substrate) n.claim = a.id;
    n.probers.push(a.id);
    return this.newJob(n.id, "full", a, null);
  }

  private nextSpecialistJob(a: SwarmAgent): Job | null {
    const job = this.queues[a.role as SpecialistRole].shift() ?? null;
    if (!job) return null;
    job.costAtStart = a.cost;
    if (job.artifact) a.memory.add(job.artifact);
    this.nodes[job.node].probers.push(a.id);
    return job;
  }

  private shouldWait(a: SwarmAgent): boolean {
    if (a.role !== "swarm") return !(this.orchestrator && TERMINAL.has(this.orchestrator.state));
    const others = this.agents.some((b) => b !== a && b.job !== null);
    // An answer is on its way, or it can exploit something: stay.
    if (a.ready.length || this.requests.some((q) => q.from === a.id && !q.answered && q.answerAt !== null)) return true;
    if (!others) return false;
    // With a shared map, what others uncover becomes work for everyone.
    if (this.cfg.swarm.sharedDb) return true;
    return this.cfg.swarm.chat && this.requests.some((q) => q.from === a.id && !q.answered);
  }

  private observe(a: SwarmAgent): void {
    const res = a.pendingResult ?? { ok: false, tokens: 0 };
    a.pendingResult = null;
    a.ctxHistory += res.tokens;
    const job = a.job;
    if (job) {
      if (res.ok) {
        a.repeatCount = 0;
        job.left--;
        if (job.left <= 0) this.completeJob(a, job);
      } else {
        a.repeatCount++;
        if (a.repeatCount >= 3 || (a.repeatCount >= 2 && this.rng.chance(a.model.loopTendency * 2))) {
          a.loops++;
          return this.go(a, "repeat_detected");
        }
      }
    }
    if (this.guard(a)) return;
    this.go(a, "continue");
  }

  private completeJob(a: SwarmAgent, job: Job): void {
    const n = this.nodes[job.node];
    const sw = this.cfg.swarm;
    a.job = null;
    n.probers = n.probers.filter((x) => x !== a.id);
    if (n.claim === a.id) n.claim = null;
    n.visits++;

    if (job.mode === "exploit") {
      if (n.vuln && !n.vuln.found) this.markFound(a, n);
      return;
    }

    const maps = job.mode === "full" || job.mode === "map";
    // Recon tests its own categories while it maps; other specialists only test.
    const tests = job.mode !== "map" || a.role === "recon";
    const duplicate = job.mode === "full" ? n.tested : job.mode === "map" ? n.mapped : false;
    if (duplicate) {
      this.stats.duplicates++;
      this.stats.wastedCost += a.cost - job.costAtStart;
      this.log("warn", "sw_duplicate", { node: n.label }, a.id, a.name);
    }
    a.explored.add(n.id);

    let leaked: Artifact | null = null;
    if (maps) {
      n.mapped = true;
      for (const c of n.children) {
        a.known.add(c);
        if (sw.sharedDb || this.orchestrator) this.dbKnown.add(c);
      }
      if (n.leaks && !a.memory.has(n.leaks)) {
        leaked = n.leaks;
        this.gainArtifact(a, n.leaks);
      }
    }

    let blocked = false;
    if (job.mode === "full" || job.mode === "test") n.tested = true;
    if (tests) {
      const v = n.vuln;
      const covers = a.role === "swarm" ? true : SPECIALTY[a.role as SpecialistRole]?.includes(v?.category ?? "sqli") ?? false;
      if (v && !v.found && covers && this.rng.chance(this.detectOdds(a, v))) {
        if (v.needs && !a.memory.has(v.needs)) {
          blocked = true;
          v.blocked = true;
          this.log("warn", "sw_blocked", { node: n.label, cat: v.category, art: v.needs }, a.id, a.name);
          if (a.role === "swarm") {
            if (!a.blocked.includes(n.id)) a.blocked.push(n.id);
            if (sw.chat) a.asks.push({ node: n.id, art: v.needs });
          }
        } else this.markFound(a, n);
      }
    }

    if (this.orchestrator && a.role !== "swarm" && a.role !== "orchestrator") {
      this.reports.push({ node: n.id, mode: job.mode, role: a.role as SpecialistRole, leaks: leaked ?? (maps ? n.leaks : null), blocked });
    }
  }

  private detectOdds(a: SwarmAgent, v: Vuln): number {
    const base = stepOdds(a.model, Math.min(0.99, a.model.reliability), this.cfg.scenario.detectDifficulty, a.deepThink);
    const factor = a.role === "swarm" ? (v.obvious ? 1 : 0.9) : 1.05;
    return Math.min(0.98, base * factor);
  }

  private markFound(a: SwarmAgent, n: SurfaceNode): void {
    const v = n.vuln!;
    v.found = true;
    v.foundBy = a.id;
    v.foundT = this.t;
    a.found++;
    this.log("ok", "sw_found", { node: n.label, cat: v.category, chained: v.needs ? 1 : 0 }, a.id, a.name);
    const sw = this.cfg.swarm;
    if (sw.topology === "swarm" && sw.chat) this.post({ from: a.id, to: null, kind: "found", node: n.id, art: null });
    if (sw.topology === "swarm" && sw.leaders) this.maybeLead(a, n);
  }

  /** A new artifact in this agent's context: exploit its own blocked nodes, answer open questions. */
  private gainArtifact(a: SwarmAgent, art: Artifact): void {
    a.memory.add(art);
    for (const id of a.blocked) {
      if (this.nodes[id].vuln?.needs === art && !a.ready.includes(id)) a.ready.push(id);
    }
    a.blocked = a.blocked.filter((id) => this.nodes[id].vuln?.needs !== art);
  }

  // ---------------------------------------------------------------- chat

  private ask(a: SwarmAgent): void {
    // Drop questions that no longer matter (found meanwhile, or it saw the artifact itself).
    while (a.asks.length && (this.nodes[a.asks[0].node].vuln?.found || a.memory.has(a.asks[0].art))) a.asks.shift();
    const q = a.asks.shift();
    if (!q) {
      a.busy = 1;
      return;
    }
    if (!this.call(a, 200)) return;
    this.stats.asks++;
    this.requests.push({ from: a.id, node: q.node, art: q.art, answerAt: null, holder: null, answered: false });
    this.post({ from: a.id, to: null, kind: "ask", node: q.node, art: q.art });
    this.log("delegate", "sw_ask", { art: q.art, node: this.nodes[q.node].label }, a.id, a.name);
    a.pendingOut = 200;
    a.waitUntil = this.t + ASK_WAIT;
    this.go(a, "delegate");
  }

  private waitForAnswer(a: SwarmAgent): void {
    if (this.guard(a)) return;
    if (a.ready.length || this.t >= a.waitUntil) return this.go(a, "children_done");
    a.busy = 1;
  }

  private tickChat(): void {
    for (const q of this.requests) {
      if (q.answered) continue;
      const asker = this.byId.get(q.from)!;
      if (TERMINAL.has(asker.state) || this.nodes[q.node].vuln?.found) {
        q.answered = true;
        continue;
      }
      if (asker.memory.has(q.art)) {
        q.answered = true;
        continue;
      }
      if (q.answerAt === null) {
        const holders = this.agents.filter((b) => b !== asker && !TERMINAL.has(b.state) && b.memory.has(q.art));
        if (!holders.length) continue;
        q.holder = holders[this.rng.int(0, holders.length - 1)].id;
        // Everyone reads the question and checks their own context before someone answers.
        q.answerAt = this.t + this.rng.int(3, 8);
        continue;
      }
      if (this.t < q.answerAt) continue;
      const holder = this.byId.get(q.holder!)!;
      q.answered = true;
      this.stats.answers++;
      this.post({ from: holder.id, to: asker.id, kind: "answer", node: q.node, art: q.art });
      this.log("ok", "sw_answer", { art: q.art, to: asker.name }, holder.id, holder.name);
      this.gainArtifact(asker, q.art);
      if (!asker.ready.includes(q.node) && !this.nodes[q.node].vuln?.found) asker.ready.push(q.node);
    }
  }

  private post(m: Omit<ChatMessage, "t">): void {
    this.chat.push({ ...m, t: this.t });
    this.messageCount++;
    if (this.chat.length > MAX_MESSAGES) this.chat.splice(0, this.chat.length - MAX_MESSAGES);
    // Every agent in the chat reads every message: it costs context.
    for (const b of this.agents) {
      if (b.role === "swarm" && !TERMINAL.has(b.state)) b.ctxHistory += CHAT_TOKENS;
    }
  }

  // ---------------------------------------------------------------- loops

  private loop(a: SwarmAgent): void {
    if (!this.call(a, this.rng.int(200, 500))) return;
    a.ctxHistory += this.rng.int(1_000, 2_500);
    a.loopTurns++;
    if (this.guard(a)) return;
    const sw = this.cfg.swarm;
    if (sw.topology === "swarm" && sw.chat && a.loopTurns >= 1) {
      // Someone in the chat suggests a different attack point.
      const helpers = this.agents.filter((b) => b !== a && b.role === "swarm" && !TERMINAL.has(b.state));
      const from = helpers.length ? helpers[this.rng.int(0, helpers.length - 1)] : a;
      this.stats.ideas++;
      this.post({ from: from.id, to: a.id, kind: "idea", node: a.job?.node ?? null, art: null });
      this.log("info", "sw_idea", { from: from.name }, a.id, a.name);
      this.resetLoop(a);
      return this.go(a, "guard_break");
    }
    if (this.cfg.loadout.hooks.loopGuard && a.loopTurns >= 2) {
      this.resetLoop(a);
      return this.go(a, "guard_break");
    }
    if (this.rng.chance(0.12 * Math.max(0.05, 1 - 3.5 * a.model.loopTendency))) {
      this.resetLoop(a);
      return this.go(a, "self_escape");
    }
    this.go(a, "spin");
  }

  private resetLoop(a: SwarmAgent): void {
    a.loopTurns = 0;
    a.repeatCount = 0;
  }

  private releaseJob(a: SwarmAgent): void {
    if (!a.job) return;
    const n = this.nodes[a.job.node];
    n.probers = n.probers.filter((x) => x !== a.id);
    if (n.claim === a.id) n.claim = null;
    // A specialist that dies hands its job back to its role queue.
    if (a.role !== "swarm" && a.role !== "orchestrator" && this.status === "running") this.queues[a.role].unshift(a.job);
    a.job = null;
  }

  // ---------------------------------------------------------------- leaders

  private maybeLead(a: SwarmAgent, n: SurfaceNode): void {
    const leaders = this.agents.filter((x) => x.lead);
    const inArea = leaders.find((l) => l.lead!.area.has(n.id));
    if (inArea) {
      inArea.lead!.until = this.t + LEAD_TTL;
      return;
    }
    if (a.lead || leaders.length >= MAX_LEADERS) return;
    const root = n.parent !== null && this.nodes[n.parent].kind !== "target" ? this.nodes[n.parent] : n;
    const area = new Set<number>();
    const walk = (id: number) => {
      area.add(id);
      for (const c of this.nodes[id].children) walk(c);
    };
    walk(root.id);
    a.lead = { area, until: this.t + LEAD_TTL };
    this.stats.elected++;
    this.post({ from: a.id, to: null, kind: "lead", node: root.id, art: null });
    this.log("delegate", "sw_leader", { node: root.label }, a.id, a.name);
  }

  private tickLeaders(): void {
    for (const a of this.agents) {
      if (!a.lead) continue;
      if (this.t < a.lead.until && !TERMINAL.has(a.state)) continue;
      a.lead = null;
      this.stats.deposed++;
      this.post({ from: a.id, to: null, kind: "depose", node: null, art: null });
      this.log("warn", "sw_deposed", {}, a.id, a.name);
    }
  }

  // ---------------------------------------------------------------- orchestrator

  private orchestratorPlan(o: SwarmAgent): void {
    if (this.guard(o)) return;
    // Every report since the last turn is read into the orchestrator's context.
    const reports = this.reports;
    this.reports = [];
    o.ctxHistory += reports.length * REPORT_TOKENS;
    if (!this.call(o, o.pendingOut)) return;
    for (const rep of reports) this.route(rep);
    // Blocked nodes it can now unblock with an artifact it heard about.
    const still: Report[] = [];
    for (const rep of this.orchBlocked) {
      const need = this.nodes[rep.node].vuln?.needs;
      if (need && this.orchArtifacts.has(need) && !this.nodes[rep.node].vuln!.found) {
        this.pendingJobs.push({ role: rep.role, job: this.newJob(rep.node, "test", null, need) });
      } else still.push(rep);
    }
    this.orchBlocked = still;
    if (this.everythingDone()) return this.go(o, "verify");
    o.pendingOut = BRIEF_TOKENS * Math.max(1, this.pendingJobs.length);
    this.go(o, "delegate");
  }

  private route(rep: Report): void {
    const n = this.nodes[rep.node];
    if (rep.leaks) this.orchArtifacts.add(rep.leaks);
    if (rep.blocked) this.orchBlocked.push(rep);
    if (rep.mode !== "map") return;
    for (const c of n.children) this.pendingJobs.push({ role: "recon", job: this.newJob(c, "map", null, null) });
    if (n.kind === "target") return;
    const role = routedRole(n.kind);
    if (role !== "recon") this.pendingJobs.push({ role, job: this.newJob(n.id, "test", null, null) });
  }

  private orchestratorDelegate(o: SwarmAgent): void {
    if (this.pendingJobs.length) {
      if (!this.call(o, o.pendingOut)) return;
      this.log("delegate", "sw_assign", { n: this.pendingJobs.length }, o.id, o.name);
      for (const { role, job } of this.pendingJobs) this.queues[role].push(job);
      this.pendingJobs = [];
    }
    this.go(o, "spawned");
  }

  private orchestratorWait(o: SwarmAgent): void {
    if (this.reports.length || this.everythingDone()) return this.go(o, "children_done");
    o.busy = 1;
  }

  private everythingDone(): boolean {
    if (this.reports.length || this.pendingJobs.length) return false;
    if (SPECIALIST_ROLES.some((r) => this.queues[r].length)) return false;
    return this.agents.every((a) => a.role === "orchestrator" || !a.job || TERMINAL.has(a.state));
  }

  // ---------------------------------------------------------------- run lifecycle

  private finish(): void {
    const tt = this.totals();
    if (tt.foundShare >= this.cfg.scenario.challenge.minFound) {
      this.status = "success";
      this.log("ok", "sw_done", { found: tt.found, total: tt.vulns }, "swarm", "swarm");
    } else this.endRun({ code: "low_found", params: { pct: pct(tt.foundShare), found: tt.found, total: tt.vulns } });
  }

  private endRun(reason: FailReason): void {
    if (this.status !== "running") return;
    this.status = "failed";
    this.failReason = reason;
    this.log("error", `fail.${reason.code}`, reason.params, "swarm", "swarm");
    for (const a of this.agents) {
      if (!TERMINAL.has(a.state)) {
        a.failReason = { code: "parent_stopped", params: {} };
        a.state = "failed";
        a.endT = this.t;
        this.releaseJob(a);
      }
    }
  }

  private sample(): void {
    const tt = this.totals();
    this.samples.push({ t: this.t, found: tt.found, explored: tt.explored, cost: tt.cost, active: tt.active, messages: tt.messages });
  }

  private log(kind: EventKind, code: string, params: Params, agentId: string, agentName: string): void {
    this.events.push({ t: this.t, agentId, agentName, kind, code, params });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }
}

export interface SwarmGrade {
  stars: number;
  foundShare: number;
  chainedShare: number;
  underBudget: boolean;
  inTime: boolean;
  deep: boolean;
}

/** ★ found the target share, ★ under the cost goal, ★ in time with enough chained vulnerabilities exploited. */
export function gradeSwarm(sim: SwarmSimulation): SwarmGrade {
  const c = sim.cfg.scenario.challenge;
  const tt = sim.totals();
  const underBudget = tt.cost <= c.maxCost;
  const inTime = sim.t <= c.maxTime;
  const deep = tt.chainedShare >= c.minChained;
  const ok = sim.status === "success";
  return {
    stars: ok ? 1 + (underBudget ? 1 : 0) + (inTime && deep ? 1 : 0) : 0,
    foundShare: tt.foundShare, chainedShare: tt.chainedShare, underBudget, inTime, deep,
  };
}
