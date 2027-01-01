// Keeps the simple Citripio app working offline. It only stores the app's own files, never what
// the person writes. The page is asked to the network first, so a new version arrives by itself.
const CACHE = "citripio-simple";
const PAGE = new URL("./", self.location).href;
const EXTRA = ["./manifest.webmanifest", "./icon.svg", "./icon-192.png"].map((x) => new URL(x, PAGE).href);
const WAIT_MS = 4000;

/** Saves the page with the files it names, and drops the files of older versions. */
async function save(response) {
  const html = await response.clone().text();
  const files = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => new URL(m[1], PAGE).href);
  const wanted = new Set([PAGE, ...EXTRA, ...files]);
  const cache = await caches.open(CACHE);
  for (const url of [...files, ...EXTRA]) if (!(await cache.match(url))) await cache.add(url);
  // Last, so a page is never stored without its files.
  await cache.put(PAGE, response);
  for (const request of await cache.keys()) if (!wanted.has(request.url)) await cache.delete(request);
}

async function page(event) {
  const stored = await caches.match(PAGE);
  const fresh = fetch(event.request).then((response) => {
    if (response.ok && !response.redirected) event.waitUntil(save(response.clone()).catch(() => {}));
    return response;
  });
  if (!stored) return fresh;
  const slow = new Promise((resolve) => setTimeout(() => resolve(stored), WAIT_MS));
  return Promise.race([fresh.then((r) => (r.ok ? r : stored)).catch(() => stored), slow]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    fetch(PAGE, { cache: "no-cache" }).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return save(response);
    }),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(page(event));
  else event.respondWith(caches.match(request).then((stored) => stored ?? fetch(request)));
});
