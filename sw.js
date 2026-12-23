// 腎機能別 抗菌薬投与量チェッカー：オフライン保存
// index.html を更新したら、ここと index.html の OFF_VERSION を同じ番号に上げる
const CACHE_VERSION = "v13";
const CACHE = "renal-abx-" + CACHE_VERSION;
const OPTIONAL = ["./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-512-maskable.png", "./apple-touch-icon.png"];
const isPage = res => (res.headers.get("content-type") || "").includes("text/html");

// 本物のアプリ画面で、版が同じときだけ保存する（404やWi-Fiログイン画面を保存しない）
async function saveApp(cache) {
  const res = await fetch(new Request("./index.html", {cache: "reload"}));
  if (!res.ok || res.redirected) throw new Error("index.html を取得できません: " + res.status);
  const text = await res.clone().text();
  if (!text.includes('OFF_VERSION = "' + CACHE_VERSION + '"') || !text.includes("</html>")) throw new Error("index.html と sw.js の版が違います");
  await cache.put("./index.html", res);
}

self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await saveApp(cache); // 失敗したら前の版を使い続ける
  OPTIONAL.forEach(async u => { try { const r = await fetch(u, {cache: "reload"}); if (r.ok && !isPage(r)) await cache.put(u, r); } catch (e) {} });
  await self.skipWaiting();
})()));

self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("renal-abx-") && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // 画面：保存済みをすぐ出す（電波が弱い、非公開になった、のどちらでも開く）
  if (req.mode === "navigate") {
    event.respondWith((async () => (await (await caches.open(CACHE)).match("./index.html")) || fetch(req))());
    return;
  }
  const font = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!font && url.origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE), hit = await cache.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if ((res.ok || res.type === "opaque") && !isPage(res)) cache.put(req, res.clone()).catch(() => {});
    return res;
  })());
});
