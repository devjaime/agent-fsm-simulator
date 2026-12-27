import { describe, expect, it } from "vitest";
import { Anonymizer, findSecrets, mapStrings, redactSecrets } from "./privacy";

// Built at run time so no secret scanner mistakes the fixtures for real credentials.
const FAKE = {
  "anthropic-key": `sk-${"ant"}-api03-${"a1".repeat(12)}`,
  "openai-key": `sk-${"proj"}-${"b2".repeat(12)}`,
  "google-key": `AI${"za"}${"c3".repeat(17)}`,
  "github-token": `gh${"p_"}${"d4".repeat(14)}`,
  "aws-key": `AK${"IA"}${"E5".repeat(8)}`,
  jwt: `ey${"J"}${"f6".repeat(6)}.${"g7".repeat(6)}.${"h8".repeat(6)}`,
};

describe("privacy", () => {
  it("finds and redacts common secrets without showing them", () => {
    for (const [kind, value] of Object.entries(FAKE)) {
      const text = `Use ${value} to connect`;
      const [f] = findSecrets(text);
      expect(f.kind).toBe(kind);
      expect(f.preview).not.toContain(value);
      expect(redactSecrets(text)).toBe(`Use [REDACTED:${kind}] to connect`);
    }
    expect(redactSecrets("DB_PASSWORD=hunter2hunter")).toBe("DB_PASSWORD=[REDACTED:assigned-secret]");
    expect(redactSecrets("postgres://app:s3cr3t@db/x")).toBe("postgres://app:[REDACTED:url-password]@db/x");
  });

  it("is idempotent and leaves ordinary text alone", () => {
    const once = redactSecrets(`key ${FAKE["openai-key"]}, password: supersecret1`);
    expect(redactSecrets(once)).toBe(once);
    expect(findSecrets("Arregla el login: la contraseña no se guarda y el token expira.")).toEqual([]);
  });

  it("anonymizes with stable placeholders and restores the answer", () => {
    const a = new Anonymizer();
    const out = a.apply("Escribe a ana@example.com y a ana@example.com, IP 10.0.0.8, /Users/ana/app, +56 9 1234 5678");
    expect(out).toBe("Escribe a [EMAIL_1] y a [EMAIL_1], IP [IP_1], [USER_PATH_1]/app, [PHONE_1]");
    expect(mapStrings({ x: ["Avisar a [EMAIL_1]"] }, a.restore)).toEqual({ x: ["Avisar a ana@example.com"] });
  });
});
