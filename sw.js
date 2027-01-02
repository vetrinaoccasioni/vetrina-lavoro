// Service worker Vetrina Lavoro — cache leggera per avvio rapido dell'app installata.
// v5: correzione pannello chat nel dettaglio (chat.js: contenitore creato
// da offerte.js, avvio robusto).
// v4: chat interna tra iscritti (chat.js) al posto del modulo contatti v1.
var CACHE = "vetrina-lavoro-v6";
var PAGINE = [
  "./",
  "./index.html",
  "./categoria.html",
  "./offerta.html",
  "./pubblica.html",
  "./account.html",
  "./privacy.html",
  "./style.css",
  "./chat.js"
];
self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(PAGINE); })
      .then(function () { return self.skipWaiting(); })
  );
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.map(function (k) { if (k !== CACHE) return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request).then(function (r) {
      var copia = r.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copia); });
      return r;
    }).catch(function () { return caches.match(e.request); })
  );
});
