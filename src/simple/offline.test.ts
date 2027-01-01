import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";

const HOME = "https://example.com/prompt/";
const page = (script: string) => `<link rel="manifest" href="../prompt/manifest.webmanifest" /><script src="../assets/${script}"></script>`;

/** Runs the worker with a fake network and cache. */
function worker() {
  const store = new Map<string, Response>();
  const on: Record<string, (e: unknown) => void> = {};
  const net = { html: page("a.js"), online: true };
  const key = (r: string | { url: string }) => (typeof r === "string" ? r : r.url);
  const fetch = async (r: string | { url: string }) => {
    if (!net.online) throw new TypeError("offline");
    return new Response(key(r) === HOME ? net.html : "file");
  };
  const match = async (r: string | { url: string }) => store.get(key(r))?.clone();
  const cache = {
    match, add: async (u: string) => void store.set(u, await fetch(u)), put: async (u: string, r: Response) => void store.set(u, r),
    keys: async () => [...store.keys()].map((url) => ({ url })), delete: async (r: { url: string }) => store.delete(r.url),
  };
  const self = {
    location: new URL(`${HOME}sw.js`), skipWaiting() {}, clients: { claim: async () => {} },
    addEventListener: (type: string, f: (e: unknown) => void) => void (on[type] = f),
  };
  runInNewContext(readFileSync("public/prompt/sw.js", "utf8"), { self, fetch, caches: { open: async () => cache, match }, URL, Set, Promise, setTimeout, Error });
  const fire = async (type: string, extra = {}) => {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    on[type]({ ...extra, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => (answer = p) });
    const response = await answer;
    await Promise.all(waits);
    return response;
  };
  const open = async () => (await fire("fetch", { request: { method: "GET", mode: "navigate", url: HOME } }))!.text();
  return { store, net, fire, open };
}

it("opens offline after the first visit, with the files the page needs", async () => {
  const w = worker();
  await w.fire("install");
  w.net.online = false;
  expect(await w.open()).toBe(page("a.js"));
  expect(w.store.has("https://example.com/assets/a.js")).toBe(true);
});

it("takes a new version when there is one and drops the old files", async () => {
  const w = worker();
  await w.fire("install");
  w.net.html = page("b.js");
  expect(await w.open()).toBe(page("b.js"));
  expect([...w.store.keys()].filter((k) => k.endsWith(".js"))).toEqual(["https://example.com/assets/b.js"]);
});
