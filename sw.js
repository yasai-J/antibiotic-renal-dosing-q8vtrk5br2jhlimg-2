/* 腎機能別 抗菌薬投与量チェッカー：オフライン用 Service Worker
 * index.html やデータを更新したら、CACHE_VERSION の番号を1つ上げてください。
 */
const CACHE_VERSION = "v14";
const CACHE = `renal-abx-${CACHE_VERSION}`;
const FONT_CACHE = "renal-abx-fonts";

const OPTIONAL = ["./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-512-maskable.png", "./apple-touch-icon.png"];

// 本物のアプリ画面かを確かめてから保存する（404画面や院内Wi-Fiのログイン画面を保存しないため）
async function saveApp(cache) {
  const res = await fetch(new Request("./index.html", {cache: "reload"}));
  if (!res.ok || res.redirected) throw new Error("index.html を取得できません: " + res.status);
  const text = await res.clone().text();
  if (!text.includes('name="app-id" content="renal-abx"') || !text.includes('const VERSION = "' + CACHE_VERSION + '"') || !text.includes("</html>")) throw new Error("アプリの画面ではありません");
  await cache.put("./index.html", res);
}
const isPage = res => (res.headers.get("content-type") || "").includes("text/html");

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await saveApp(cache);  // 失敗したら前の版をそのまま使い続ける
    // アイコンなどは、取得できたものだけ保存（待たずに先へ進む）
    Promise.all(OPTIONAL.map(async u => { const r = await fetch(new Request(u, {cache: "reload"})); if (r.ok && !isPage(r)) await cache.put(u, r); }).map(p => p.catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("renal-abx-") && k !== CACHE && k !== FONT_CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // 画面本体：保存済みの画面をすぐ表示する。通信が弱い・サイトが非公開（404）でも開ける
  // 新しい版への切り替えは、CACHE_VERSION を上げた sw.js が読み込まれたときに行う
  if (req.mode === "navigate") {
    event.respondWith((async () => (await (await caches.open(CACHE)).match("./index.html")) || fetch(req))());
    return;
  }

  // Google Fonts：キャッシュを使いつつ裏で更新（オフラインでは標準フォントで表示）
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith((async () => {
      const cache = await caches.open(FONT_CACHE);
      const hit = await cache.match(req);
      const net = fetch(req).then(res => { if (res.ok || res.type === "opaque") cache.put(req, res.clone()); return res; }).catch(() => null);
      event.waitUntil(net);
      return hit || (await net) || Response.error();
    })());
    return;
  }

  // 同じサイト内のファイル：キャッシュ優先
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok && !isPage(res)) (await caches.open(CACHE)).put(req, res.clone());
        return res;
      } catch {
        return Response.error();
      }
    })());
  }
});
