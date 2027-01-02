import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";

const HOME = "https://example.com/prompt/";
const page = (script: string) => `<link rel="manifest" href="../prompt/manifest.webmanifest" /><script src="../assets/${script}"></script>`;

/** Runs the worker with a fake network and cache. */
function worker() {
  const store = new Map<string, Response>();
  const on: Record<string, (e: unknown) => void> = {};
  const net = { html: page("a.js"), online: true, slow: undefined as Promise<void> | undefined, redirected: false, ended: undefined as Promise<unknown> | undefined };
  const key = (r: string | { url: string }) => (typeof r === "string" ? r : r.url);
  const fetch = async (r: string | { url: string }) => {
    if (!net.online) throw new TypeError("offline");
    if (key(r) !== HOME) return new Response("file", { headers: { vary: "Origin" } });
    await net.slow;
    return Object.defineProperty(new Response(net.html), "redirected", { value: net.redirected });
  };
  // Like a browser: a page's own request carries an Origin that the stored copy was not asked with.
  const match = async (r: string | { url: string }, options?: { ignoreVary?: boolean }) => {
    const found = store.get(key(r));
    return typeof r !== "string" && found?.headers.has("vary") && !options?.ignoreVary ? undefined : found?.clone();
  };
  const cache = {
    match, add: async (u: string) => void store.set(u, await fetch(u)), put: async (u: string, r: Response) => void store.set(u, r),
    keys: async () => [...store.keys()].map((url) => ({ url })), delete: async (r: { url: string }) => store.delete(r.url),
  };
  const self = {
    location: new URL(`${HOME}sw.js`), skipWaiting() {}, clients: { claim: async () => {} },
    addEventListener: (type: string, f: (e: unknown) => void) => void (on[type] = f),
  };
  runInNewContext(readFileSync("public/prompt/sw.js", "utf8"), { self, fetch, caches: { open: async () => cache, match }, URL, Set, Promise, Response, Error, setTimeout: (f: () => void) => setTimeout(f, 20) });
  const fire = async (type: string, extra = {}) => {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    on[type]({ ...extra, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => (answer = p) });
    const response = await answer;
    // The browser may stop the worker once this is done.
    net.ended = Promise.all(waits);
    if (!net.slow) await net.ended;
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

it("saves a new version that arrives after the stored page was shown", async () => {
  const w = worker();
  await w.fire("install");
  let arrive = () => {};
  w.net.slow = new Promise((resolve) => (arrive = resolve));
  w.net.html = page("b.js");
  expect(await w.open()).toBe(page("a.js"));
  arrive();
  await w.net.ended;
  expect(w.store.has("https://example.com/assets/b.js")).toBe(true);
});

it("stores a page that can be shown offline when the server redirected to it", async () => {
  const w = worker();
  w.net.redirected = true;
  await w.fire("install");
  expect(w.store.get(HOME)!.redirected).toBe(false);
});

it("finds its files offline when the server varies them by origin", async () => {
  const w = worker();
  await w.fire("install");
  w.net.online = false;
  const request = { method: "GET", mode: "cors", url: "https://example.com/assets/a.js" };
  expect(await (await w.fire("fetch", { request }))!.text()).toBe("file");
});
