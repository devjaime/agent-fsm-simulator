/**
 * Local checks before any text leaves the page or lands in a file. Pattern matching finds the
 * usual formats, not every secret: the send preview still asks the user to read the payload.
 */
export interface SecretFinding {
  kind: string;
  index: number;
  length: number;
  /** Masked preview, safe to show ("sk-a…9f"). */
  preview: string;
}

const SECRETS: readonly { kind: string; pattern: RegExp; group?: number }[] = [
  { kind: "private-key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g },
  { kind: "anthropic-key", pattern: /\bsk-ant-[A-Za-z0-9_-]{10,}/g },
  { kind: "openai-key", pattern: /\bsk-(?!ant-)[A-Za-z0-9_-]{16,}/g },
  { kind: "google-key", pattern: /\bAIza[A-Za-z0-9_-]{30,}/g },
  { kind: "github-token", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g },
  { kind: "aws-key", pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { kind: "slack-token", pattern: /\bxox[abeoprs]-[A-Za-z0-9-]{10,}/g },
  { kind: "stripe-key", pattern: /\b[rs]k_(?:live|test)_[A-Za-z0-9]{10,}/g },
  { kind: "jwt", pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  { kind: "url-password", pattern: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:([^\s@/]+)@/gi, group: 1 },
  { kind: "bearer", pattern: /\bBearer\s+([A-Za-z0-9._~+/-]{16,}=*)/g, group: 1 },
  {
    kind: "assigned-secret", group: 1,
    pattern: /\b[\w-]*(?:password|passwd|pwd|secret|token|api[_-]?key|contrase(?:ñ|n)a|clave)["']?\s*[:=]\s*["']?([^\s"',;]{6,})/gi,
  },
];

export function findSecrets(text: string): SecretFinding[] {
  const found: SecretFinding[] = [];
  for (const { kind, pattern, group } of SECRETS) {
    for (const m of text.matchAll(pattern)) {
      const value = group ? m[group] : m[0];
      const index = m.index + (group ? m[0].lastIndexOf(value) : 0);
      if (value.startsWith("[REDACTED:")) continue;
      if (found.some((f) => index < f.index + f.length && f.index < index + value.length)) continue;
      const preview = value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-2)}` : "…";
      found.push({ kind, index, length: value.length, preview });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

export function redactSecrets(text: string): string {
  let out = "";
  let at = 0;
  for (const f of findSecrets(text)) {
    out += `${text.slice(at, f.index)}[REDACTED:${f.kind}]`;
    at = f.index + f.length;
  }
  return out + text.slice(at);
}

/** Applies a text change to every string of a JSON value. Keys stay as they are. */
export function mapStrings<T>(value: T, change: (s: string) => string): T {
  if (typeof value === "string") return change(value) as T;
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, change)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, change)])) as T;
  }
  return value;
}

const PERSONAL: readonly { label: string; pattern: RegExp }[] = [
  { label: "EMAIL", pattern: /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu },
  { label: "IP", pattern: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g },
  { label: "PHONE", pattern: /(?<![\w.])\+?\d{1,3}?[ .-]?\(?\d{1,4}\)?(?:[ .-]\d{2,4}){2,3}(?![\w.])/g },
  { label: "USER_PATH", pattern: /(?:\/Users\/|\/home\/|[A-Z]:\\Users\\)[^\s/\\"']+/g },
];

/** Replaces personal data with stable placeholders. The map stays in the page to restore it later. */
export class Anonymizer {
  private readonly byValue = new Map<string, string>();
  private readonly counts = new Map<string, number>();

  apply = (text: string): string => {
    let out = text;
    for (const { label, pattern } of PERSONAL) {
      out = out.replace(pattern, (value) => {
        const known = this.byValue.get(value);
        if (known) return known;
        const n = (this.counts.get(label) ?? 0) + 1;
        this.counts.set(label, n);
        const placeholder = `[${label}_${n}]`;
        this.byValue.set(value, placeholder);
        return placeholder;
      });
    }
    return out;
  };

  restore = (text: string): string => {
    let out = text;
    for (const [value, placeholder] of this.byValue) out = out.replaceAll(placeholder, () => value);
    return out;
  };

  get size(): number {
    return this.byValue.size;
  }
}
