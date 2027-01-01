import { analyzeOffline } from "./heuristics";
import { coverage, detectLanguage, type SpecLang } from "./text";

const W = {
  es: {
    lead: "Ayúdame con esto:", also: "También quiero:", context: "Ten en cuenta:", limits: "Respeta estos límites:",
    important: "Es importante:", output: "Quiero recibirlo así:",
    ask: "Antes de empezar, hazme hasta 3 preguntas sobre lo más importante que te falte saber. Hazlas de a una y espera mis respuestas. Si no sé qué responder, propón una opción y dime por qué.",
    close: "Usa palabras simples y no inventes datos. Al terminar, dime cómo puedo comprobar que quedó bien.",
  },
  en: {
    lead: "Help me with this:", also: "I also want:", context: "Keep in mind:", limits: "Respect these limits:",
    important: "This is important:", output: "This is how I want to receive it:",
    ask: "Before you start, ask me up to 3 questions about the most important things you still need to know. Ask them one at a time and wait for my answers. If I don't know what to answer, suggest an option and tell me why.",
    close: "Use plain words and don't make anything up. When you finish, tell me how I can check that it's right.",
  },
} as const;

/**
 * A prompt for people who are not technical: their own words, in order, and a request for the AI
 * to ask what is missing. The ready-made questions of the lab are written for projects and sound
 * wrong in everyday requests, so they stay out. It adds no facts.
 */
export function simplePrompt(input: string, appLang: SpecLang): string {
  const found = detectLanguage(input);
  const language = found === "und" ? appLang : found;
  const spec = analyzeOffline({
    id: "simple", input, additionalContext: "", imports: [], language, taskType: "auto", targetHarness: "generic-markdown",
  });
  if (!spec.primaryIntent) return "";
  const w = W[language];
  const out = [`${w.lead}\n\n${spec.primaryIntent}`];
  const list = (title: string, items: readonly string[]) => {
    const fresh = items.filter((x) => coverage(x, spec.primaryIntent) < 1);
    if (fresh.length) out.push(`${title}\n${fresh.map((x) => `- ${x}`).join("\n")}`);
  };
  list(w.also, spec.objectives);
  list(w.context, spec.context.map((c) => c.content));
  list(w.limits, spec.constraints);
  list(w.important, spec.acceptanceCriteria);
  list(w.output, spec.expectedOutput);
  out.push(w.ask, w.close);
  return `${out.join("\n\n")}\n`;
}

/** Joins dictated pieces. Chrome on Android sends each result with the earlier ones inside. */
export function joinHeard(before: string, parts: readonly string[]): string {
  const kept: string[] = [];
  for (const part of parts.map((p) => p.trim()).filter(Boolean)) {
    const last = kept.at(-1);
    if (last && part.toLowerCase().startsWith(last.toLowerCase())) kept.pop();
    kept.push(part);
  }
  return [before.trim(), ...kept].filter(Boolean).join(" ");
}
