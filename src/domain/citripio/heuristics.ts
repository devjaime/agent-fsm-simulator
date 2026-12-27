import {
  ACTION, AMBIGUITY_RULES, CONSTRAINT, CONSTRAINT_CLAUSE, CONTRADICTIONS, CRITERION, OUTPUT, RISK_RULES, TASK_PATTERNS, TECHNOLOGIES, TOPICS,
  type Bi,
} from "./lexicon";
import { baseSpecification, sync, type AnalysisRequest } from "./spec";
import { detectLanguage, fold, normalizeInput, sentences, tidy, uniq, wordingFor } from "./text";
import type { Ambiguity, IntentSpecification, TaskTypeId } from "./types";

/** `search` ignores the state of global patterns, unlike `test`. */
const has = (re: RegExp, folded: string) => folded.search(re) >= 0;

export function detectTaskType(input: string): TaskTypeId {
  const f = fold(input);
  let best: TaskTypeId = "general";
  let score = 0;
  for (const { type, pattern } of TASK_PATTERNS) {
    const n = f.match(pattern)?.length ?? 0;
    if (n > score) {
      best = type;
      score = n;
    }
  }
  return best;
}

/** The clause from the keyword on, cut where the next request starts ("sin romper nada y agrega…"). */
function constraintClauses(sentence: string): string[] {
  const f = fold(sentence);
  return [...f.matchAll(CONSTRAINT_CLAUSE)].map((m) => {
    let end = m.index + m[0].length;
    for (const j of m[0].matchAll(/,? (?:y|e|and|pero|but) /g)) {
      const rest = m.index + j.index + j[0].length;
      if (ACTION.test(f.slice(rest))) {
        end = m.index + j.index;
        break;
      }
    }
    return tidy(sentence.slice(m.index, end));
  });
}

function findAmbiguities(input: string, pick: (t: Bi) => string): Ambiguity[] {
  const f = fold(input);
  const spans: [number, number][] = [];
  const found: Ambiguity[] = [];
  for (const rule of AMBIGUITY_RULES) {
    const m = rule.pattern.exec(f);
    if (!m) continue;
    const span: [number, number] = [m.index, m.index + m[0].length];
    if (spans.some(([a, b]) => span[0] < b && a < span[1])) continue;
    spans.push(span);
    found.push({
      id: rule.id, kind: rule.kind, text: input.slice(...span).trim(), description: pick(rule.description), question: pick(rule.question),
      blocking: rule.blocking, resolution: "open", answer: null,
    });
  }
  for (const c of CONTRADICTIONS) {
    const a = c.a.exec(f);
    const b = c.b.exec(f);
    if (!a || !b) continue;
    const quote = (m: RegExpExecArray) => input.slice(m.index, m.index + m[0].length).trim();
    found.push({
      id: c.id, kind: "contradiction", text: `${quote(a)} / ${quote(b)}`, description: pick(c.description),
      question: pick(["¿Cuál de las dos manda si no se pueden cumplir ambas?", "Which of the two wins if both cannot hold?"]),
      blocking: true, resolution: "open", answer: null,
    });
  }
  return found;
}

/**
 * Offline analysis with rules only. It recognizes wording, not meaning: it finds what is
 * usually missing for a kind of task and quotes the user, but it cannot understand the domain.
 */
export function analyzeOffline(req: AnalysisRequest): IntentSpecification {
  const input = normalizeInput(req.input);
  const language = req.language === "auto" ? detectLanguage(input) : req.language;
  const taskType = req.taskType === "auto" ? detectTaskType(input) : req.taskType;
  const pick = (t: Bi) => (wordingFor(language) === "es" ? t[0] : t[1]);
  const spec = baseSpecification(req, language, taskType);

  // What the user said, sorted by role and quoted as written.
  const parts = sentences(input);
  const isRequest = (s: string) => ACTION.test(fold(s));
  const primaryAt = Math.max(0, parts.findIndex(isRequest));
  spec.primaryIntent = parts.length ? tidy(parts[primaryAt]) : "";
  // A literal quote needs no interpretation, but the choice of which sentence leads does.
  spec.primaryIntentConfirmed = parts.length === 1;
  const constraints: string[] = parts.length ? constraintClauses(parts[primaryAt]) : [];
  parts.forEach((s, i) => {
    if (i === primaryAt) return;
    const f = fold(s);
    if (has(CONSTRAINT, f)) constraints.push(tidy(s));
    else if (has(CRITERION, f)) spec.acceptanceCriteria.push(tidy(s));
    else if (has(OUTPUT, f)) spec.expectedOutput.push(tidy(s));
    else if (isRequest(s)) spec.objectives.push(tidy(s));
    else spec.context.push({ id: `said-${i + 1}`, content: tidy(s), source: "user", confirmed: true });
  });
  spec.constraints = uniq(constraints);

  // Coverage looks at everything the user provided, not only at the main text.
  const all = [input, req.additionalContext, ...req.imports.map((x) => x.content)].join("\n").normalize("NFC");
  const f = fold(all);
  spec.dependencies = uniq([...f.matchAll(TECHNOLOGIES)].map((m) => all.slice(m.index, m.index + m[0].length)));
  spec.ambiguities = findAmbiguities(input, pick);

  const known = TOPICS.some((x) => x.types?.includes(taskType as TaskTypeId)) ? (taskType as TaskTypeId) : "custom";
  for (const topic of TOPICS) {
    if (!topic.types?.includes(known) && !(topic.when && has(topic.when, fold(input)))) continue;
    for (const s of topic.slots) {
      if (has(s.covered, f) || spec.missingContext.some((x) => x.id === s.id)) continue;
      spec.missingContext.push({
        id: s.id, topic: pick(s.topic), description: pick(s.description), question: pick(s.question),
        target: s.target, blocking: s.blocking, resolution: "open", answer: null,
      });
    }
    for (const a of topic.assumptions ?? []) spec.assumptions.push({ id: a.id, description: pick(a.text), impact: a.impact, confirmed: false });
    for (const s of topic.suggestions ?? []) spec.suggestions.push({ id: s.id, field: s.field, content: pick(s.text), status: "pending" });
  }
  spec.risks = RISK_RULES.filter((r) => has(r.pattern, fold(input))).map((r) => ({ id: r.id, description: pick(r.text), severity: r.severity }));
  return sync(spec);
}
