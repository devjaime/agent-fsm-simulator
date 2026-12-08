import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getLang, setLang, t as translate, type Lang } from "../ui/i18n";
import { esc } from "./format";

export type Params = Record<string, string | number>;

interface I18n {
  lang: Lang;
  /** Plain-text translation; React escapes it when rendered. */
  t: (key: string, params?: Params) => string;
  /** Translation that keeps the dictionary's own markup (<b>, <code>…); string params are escaped. */
  th: (key: string, params?: Params) => string;
  toggle: () => void;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getLang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const toggle = useCallback(() => {
    const next: Lang = getLang() === "en" ? "es" : "en";
    setLang(next);
    setLangState(next);
  }, []);

  const value = useMemo<I18n>(
    () => ({
      lang,
      t: (key, params) => translate(key, params),
      th: (key, params = {}) =>
        translate(key, Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === "string" ? esc(v) : v]))),
      toggle,
    }),
    [lang, toggle],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside <I18nProvider>");
  return ctx;
}
