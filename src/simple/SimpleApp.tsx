import { useEffect, useRef, useState } from "react";
import { findSecrets } from "../domain/citripio/privacy";
import { simplePrompt } from "../domain/citripio/simple";
import { saveLang, savedLang, STRINGS } from "./strings";
import { useDictation } from "./useDictation";

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

/** Two screens: say what you want, copy the prompt. Nothing is stored or sent. */
export function SimpleApp() {
  const [lang, setLang] = useState(savedLang);
  const [text, setText] = useState("");
  const [prompt, setPrompt] = useState("");
  const [notice, setNotice] = useState<"micBlocked" | "micFailed" | "copied" | "copyFailed" | null>(null);
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  const t = STRINGS[lang];
  const voice = useDictation(setText, (e) => setNotice(e === "blocked" ? "micBlocked" : "micFailed"));
  const title = useRef<HTMLHeadingElement>(null);
  const output = useRef<HTMLPreElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const offer = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallPrompt);
    };
    const done = () => setInstall(null);
    addEventListener("beforeinstallprompt", offer);
    addEventListener("appinstalled", done);
    return () => {
      removeEventListener("beforeinstallprompt", offer);
      removeEventListener("appinstalled", done);
    };
  }, []);

  // Screen readers and keyboards follow the change of screen.
  useEffect(() => {
    if (moved.current) title.current?.focus();
    moved.current = true;
  }, [prompt]);

  const go = (next: string) => {
    voice.cancel();
    setNotice(null);
    setPrompt(next);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setNotice("copied");
    } catch {
      getSelection()?.selectAllChildren(output.current!);
      setNotice("copyFailed");
    }
  };
  const made = simplePrompt(text, lang);
  const secret = findSecrets(text).length > 0 && <p className="warning" role="alert">{t.secret}</p>;

  return (
    <div className="app">
      <header>
        <span className="brand"><img src="./icon.svg" alt="" width="28" height="28" />Citripio</span>
        {install && <button onClick={() => { void install.prompt(); setInstall(null); }}>{t.install}</button>}
        <button
          lang={lang === "es" ? "en" : "es"}
          onClick={() => {
            const next = lang === "es" ? "en" : "es";
            saveLang(next);
            setLang(next);
          }}
        >
          {t.other}
        </button>
      </header>
      {prompt ? (
        <main>
          <h1 ref={title} tabIndex={-1}>{t.ready}</h1>
          <p className="hint">{t.next}</p>
          {secret}
          <pre ref={output} id="prompt" tabIndex={0}>{prompt}</pre>
          <button id="copy" className="main" onClick={() => void copy()}>{t.copy}</button>
          <p className="notice" role="status">{notice && t[notice]}</p>
          <div className="row">
            <button onClick={() => go("")}>{t.edit}</button>
            <button onClick={() => { go(""); setText(""); }}>{t.again}</button>
          </div>
        </main>
      ) : (
        <main>
          <h1 ref={title} tabIndex={-1}><label htmlFor="want">{t.title}</label></h1>
          <p className="hint">{t.hint}</p>
          <textarea id="want" value={text} placeholder={t.placeholder} readOnly={voice.listening} onChange={(e) => setText(e.target.value)} />
          {voice.supported ? (
            <>
              <button
                id="talk" className={voice.listening ? "talk on" : "talk"}
                onClick={() => {
                  setNotice(null);
                  if (voice.listening) voice.stop();
                  else voice.start(lang, text);
                }}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                </svg>
                {voice.listening ? t.listening : t.talk}
              </button>
              <p className="small">{t.voiceNotice}</p>
            </>
          ) : (
            <p className="small">{t.noVoice}</p>
          )}
          {secret}
          <p className="notice" role="status">{notice && t[notice]}</p>
          <button id="make" className="main" disabled={!made} onClick={() => go(made)}>{t.make}</button>
          {isIos() && !standalone() && <p className="small">{t.ios}</p>}
        </main>
      )}
    </div>
  );
}
