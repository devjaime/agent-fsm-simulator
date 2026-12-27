import { useState, type ReactNode } from "react";
import { EXAMPLES } from "../../domain/citripio/examples";
import {
  blockers, editAssumption, editContext, MAX_QUESTIONS, openQuestions, resolveAssumption, resolveContext, resolveSuggestion, setList, setPrimaryIntent,
  type Answer,
} from "../../domain/citripio/spec";
import type { IntentSpecification, ListField } from "../../domain/citripio/types";
import { useI18n } from "../i18n";
import { Editable, OriginTag, type Origin } from "./parts";
import { useLab } from "./useLab";

const ORIGINS: readonly Origin[] = ["user", "imported", "inferred", "pending"];

export function AnalysisPanel() {
  const { t } = useI18n();
  const { session, state } = useLab();
  const { spec, machine } = state;
  if (session.working) return <p className="lab-empty" role="status"><span className="spinner" aria-hidden="true" /> {t("lab.an.working", { s: t(`lab.state.${machine.state}`) })}</p>;
  if (!spec) {
    return (
      <div className="lab-empty">
        <p>{t("lab.an.empty")}</p>
        <p className="muted">{t("lab.an.emptyBody")}</p>
      </div>
    );
  }
  const locked = !(session.can("edit") || session.can("review"));
  const edit = (change: (s: IntentSpecification) => IntentSpecification) => session.edit(change);
  const list = (field: ListField) => <ListSection key={field} field={field} spec={spec} locked={locked} />;
  const points = (kinds: readonly string[]) => spec.ambiguities.filter((a) => kinds.includes(a.kind));
  const pending = blockers(spec).length;

  return (
    <div className="analysis">
      <Questions key={`${spec.id}:${machine.state}:${openQuestions(spec).map((q) => q.item.id).join()}`} />

      <Section title={t("lab.an.primary")}>
        <div className="item primary">
          <OriginTag origin={spec.primaryIntentConfirmed ? "user" : "pending"} />
          <Editable value={spec.primaryIntent} label={t("lab.an.primary")} disabled={locked} onSave={(v) => v.trim() && edit((s) => setPrimaryIntent(s, v))} />
        </div>
      </Section>
      {list("objectives")}

      <Section title={t("lab.an.context")} count={spec.context.length}>
        {spec.context.map((c) => (
          <li key={c.id} className="item">
            <OriginTag origin={c.source === "inferred" ? (c.confirmed ? "inferred" : "pending") : c.source} />
            <Editable value={c.content} label={t("lab.an.context")} disabled={locked} onSave={(v) => edit((s) => editContext(s, c.id, v))} />
            {!locked && !c.confirmed && <button className="small-btn" onClick={() => edit((s) => resolveContext(s, c.id, true))}>{t("lab.accept")}</button>}
            {!locked && <button className="ghost" aria-label={`${t("lab.remove")}: ${c.content.slice(0, 60)}`} onClick={() => edit((s) => resolveContext(s, c.id, false))}>✕</button>}
          </li>
        ))}
      </Section>

      <Section title={t("lab.an.missing")} count={spec.missingContext.length}>
        {spec.missingContext.map((m) => <Point key={m.id} title={m.topic} detail={m.description} blocking={m.blocking} resolution={m.resolution} answer={m.answer} />)}
      </Section>
      {([["references", ["reference"]], ["ambiguities", ["vague", "scope"]], ["contradictions", ["contradiction"]]] as const).map(([key, kinds]) => (
        <Section key={key} title={t(`lab.an.${key}`)} count={points(kinds).length}>
          {points(kinds).map((a) => <Point key={a.id} title={`“${a.text}”`} detail={a.description} blocking={a.blocking} resolution={a.resolution} answer={a.answer} />)}
        </Section>
      ))}

      <Section title={t("lab.an.assumptions")} count={spec.assumptions.length}>
        {spec.assumptions.map((a) => (
          <li key={a.id} className="item">
            <OriginTag origin={a.confirmed ? "user" : "pending"} />
            <span className={`impact ${a.impact}`}>{t(`lab.impact.${a.impact}`)}</span>
            <Editable value={a.description} label={t("lab.an.assumptions")} disabled={locked} onSave={(v) => edit((s) => editAssumption(s, a.id, v))} />
            {!locked && !a.confirmed && <button className="small-btn" onClick={() => edit((s) => resolveAssumption(s, a.id, true))}>{t("lab.accept")}</button>}
            {!locked && <button className="small-btn" onClick={() => edit((s) => resolveAssumption(s, a.id, false))}>{t(a.confirmed ? "lab.remove" : "lab.reject")}</button>}
          </li>
        ))}
      </Section>
      {list("constraints")}
      {list("dependencies")}
      {list("acceptanceCriteria")}
      {list("expectedOutput")}
      <Section title={t("lab.an.risks")} count={spec.risks.length}>
        {spec.risks.map((r) => (
          <li key={r.id} className="item">
            <OriginTag origin="inferred" />
            <span className={`impact ${r.severity}`}>{t(`lab.impact.${r.severity}`)}</span>
            <span className="item-text">{r.description}</span>
          </li>
        ))}
      </Section>

      <details className="legend-box">
        <summary>{t("lab.an.legend")}</summary>
        {ORIGINS.map((o) => <p key={o}><OriginTag origin={o} /> {t(`lab.src.${o}Hint`)}</p>)}
      </details>

      {session.can("approve") && (
        <div className="approve">
          <button id="lab-approve" className="cta" onClick={() => session.approve()}>{t("lab.approve")}</button>
          <p className="hint">{t("lab.approveHint")} {pending > 0 && t("lab.approveBlocked", { n: pending })}</p>
        </div>
      )}
    </div>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <section className="lab-section">
      <h3>{title}{count !== undefined && <span className="count">{count}</span>}</h3>
      {count === 0 ? <p className="none">{t("lab.an.none")}</p> : count === undefined ? children : <ul>{children}</ul>}
    </section>
  );
}

function Point({ title, detail, blocking, resolution, answer }: { title: string; detail: string; blocking: boolean; resolution: string; answer: string | null }) {
  const { t } = useI18n();
  return (
    <li className={`item point ${resolution}`}>
      <span className={`res ${resolution}`}>{t(`lab.res.${resolution}`)}</span>
      {resolution === "open" && blocking && <span className="impact high">{t("lab.q.blocking")}</span>}
      <span className="item-text"><b>{title}</b> {answer ? `→ ${answer}` : detail}</span>
    </li>
  );
}

/** What the user stated or accepted, and below it what the engine only suggests. */
function ListSection({ field, spec, locked }: { field: ListField; spec: IntentSpecification; locked: boolean }) {
  const { t } = useI18n();
  const { session } = useLab();
  const [text, setText] = useState("");
  const items = spec[field];
  const suggestions = spec.suggestions.filter((s) => s.field === field && s.status === "pending");
  const save = (values: readonly string[]) => session.edit((s) => setList(s, field, values.filter((v) => v.trim())));
  const add = () => {
    if (!text.trim()) return;
    save([...items, text]);
    setText("");
  };
  const title = t(`lab.an.${field}`);
  return (
    <section className="lab-section">
      <h3>{title}<span className="count">{items.length}</span></h3>
      <ul>
        {items.map((x, i) => (
          <li key={x} className="item">
            <OriginTag origin="user" />
            <Editable value={x} label={title} disabled={locked} onSave={(v) => save(items.map((y, j) => (j === i ? v : y)))} />
            {!locked && <button className="ghost" aria-label={`${t("lab.remove")}: ${x.slice(0, 60)}`} onClick={() => save(items.filter((_, j) => j !== i))}>✕</button>}
          </li>
        ))}
        {suggestions.map((s) => (
          <li key={s.id} className="item suggestion">
            <OriginTag origin="pending" />
            <span className="item-text">{s.content}</span>
            {!locked && <button className="small-btn" onClick={() => session.edit((x) => resolveSuggestion(x, s.id, true))}>{t("lab.accept")}</button>}
            {!locked && <button className="small-btn" onClick={() => session.edit((x) => resolveSuggestion(x, s.id, false))}>{t("lab.reject")}</button>}
          </li>
        ))}
      </ul>
      {!locked && (
        <form className="add-row" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input type="text" value={text} aria-label={t("lab.an.newItem", { f: title })} placeholder={t("lab.an.newItem", { f: title })} onChange={(e) => setText(e.target.value)} />
          <button className="small-btn" disabled={!text.trim()}>{t("lab.add")}</button>
        </form>
      )}
    </section>
  );
}

/** One round of at most five questions. Remounted when the open questions change, so it starts clean. */
function Questions() {
  const { t } = useI18n();
  const { session, state } = useLab();
  const spec = state.spec!;
  const open = openQuestions(spec);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  if (!open.length) return null;
  if (state.machine.state !== "CLARIFICATION_REQUIRED") {
    const canAsk = session.can("ask_more") || session.can("review");
    return (
      <p className="note">
        {t("lab.q.open", { n: open.length })}{" "}
        {canAsk && <button className="small-btn" onClick={() => session.askMore()}>{t("lab.q.answerNow")}</button>}
      </p>
    );
  }
  const shown = open.slice(0, MAX_QUESTIONS);
  const sample = EXAMPLES.find((x) => x.input === state.draft.input)?.answers;
  const hasSample = sample && shown.some((q) => Object.hasOwn(sample, q.item.id));
  const set = (id: string, a: Answer | null) => setAnswers(({ [id]: _, ...rest }) => (a ? { ...rest, [id]: a } : rest));
  const canAnswer = session.can("answer");
  const any = Object.values(answers).some((a) => a.kind !== "answer" || a.text.trim());
  return (
    <form className="questions" onSubmit={(e) => { e.preventDefault(); session.answer(answers); }}>
      <h3>{t("lab.q.title")}</h3>
      {hasSample && (
        <p className="note">
          <button type="button" className="small-btn" onClick={() => setAnswers(Object.fromEntries(shown.filter((q) => Object.hasOwn(sample, q.item.id)).map((q) => [q.item.id, sample[q.item.id]])))}>{t("lab.q.sample")}</button>{" "}
          {t("lab.q.sampleHint")}
        </p>
      )}
      {shown.map(({ item }) => {
        const a = answers[item.id];
        const choice = (kind: "delegate" | "dismiss") => (
          <button type="button" className="small-btn" aria-pressed={a?.kind === kind} onClick={() => set(item.id, a?.kind === kind ? null : { kind })}>{t(`lab.q.${kind}`)}</button>
        );
        return (
          <div key={item.id} className="question">
            <label htmlFor={`q-${item.id}`}>
              {item.question} <span className={`impact ${item.blocking ? "high" : "low"}`}>{t(item.blocking ? "lab.q.blocking" : "lab.q.optional")}</span>
            </label>
            <div className="question-row">
              <input
                id={`q-${item.id}`} type="text" disabled={!canAnswer || (a !== undefined && a.kind !== "answer")} value={a?.kind === "answer" ? a.text : ""}
                onChange={(e) => set(item.id, { kind: "answer", text: e.target.value })}
              />
              {choice("delegate")}
              {!item.blocking && choice("dismiss")}
            </div>
          </div>
        );
      })}
      {open.length > shown.length && <p className="hint">{t("lab.q.more", { n: open.length - shown.length })}</p>}
      {!canAnswer && <p className="note warn-note">{t("lab.q.limit", { n: state.machine.limits.maxClarifications })}</p>}
      <div className="btn-row">
        <button className="cta" disabled={!canAnswer || !any}>{t("lab.q.apply")}</button>
        <button type="button" onClick={() => session.skipQuestions()}>{t("lab.q.later")}</button>
      </div>
    </form>
  );
}
