/** YAML output only. Anything that is not plainly a word sequence is written as a JSON string, which YAML 1.2 accepts. */
const RESERVED = /^(?:true|false|yes|no|on|off|y|n|null|nan|inf|~)$/i;
const PLAIN = /^\p{L}(?:[\p{L}\p{N} ,.()/_-]*[\p{L}\p{N}.)])?$/u;

function scalar(v: string | number | boolean | null): string {
  if (typeof v !== "string") return String(v);
  if (v.length <= 200 && PLAIN.test(v) && !RESERVED.test(v)) return v;
  return JSON.stringify(v).replace(/[\u007f-\u009f\u2028\u2029\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

function emit(value: unknown, indent: string): string {
  if (Array.isArray(value)) {
    if (!value.length) return " []\n";
    return `\n${value.map((v) => {
      const body = emit(v, `${indent}  `);
      // An object or list inside a list starts on the same line as its dash.
      return body.startsWith("\n") ? `${indent}- ${body.slice(1 + indent.length + 2)}` : `${indent}-${body}`;
    }).join("")}`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    if (!entries.length) return " {}\n";
    return `\n${entries.map(([k, v]) => `${indent}${scalar(k)}:${emit(v, `${indent}  `)}`).join("")}`;
  }
  return ` ${scalar(value as string | number | boolean | null)}\n`;
}

export function toYaml(value: unknown): string {
  return emit(value, "").trimStart();
}
