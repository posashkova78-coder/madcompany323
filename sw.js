/* MC: MadCompany Service Worker — Web Push, Call Vibration & Fast Media/GIF Cache */
const STATIC_CACHE = "mc-static-v4";
const MEDIA_CACHE = "mc-media-v2";
const GIF_CACHE = "mc-gif-v2";
const MAX_GIF_ENTRIES = 160;
const MAX_MEDIA_ENTRIES = 120;

const PRECACHE_URLS = [
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/badge-96.png",
  "/data/meme-templates.json",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([STATIC_CACHE, MEDIA_CACHE, GIF_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const toDelete = keys.slice(0, keys.length - maxEntries);
      await Promise.all(toDelete.map((req) => cache.delete(req)));
    }
  } catch {
    // ignore cache cleanup errors
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.headers.get("range")) return; // Let range requests stream directly

  const url = new URL(request.url);

  // Cache-first for local stickers, icons, and meme catalog
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/stickers/") ||
      url.pathname.startsWith("/emojis/") ||
      url.pathname.startsWith("/gifs/") ||
      url.pathname.startsWith("/icons/") ||
      url.pathname.startsWith("/data/"))
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const fresh = await fetch(request);
        if (fresh.ok) {
          cache.put(request, fresh.clone()).catch(() => {});
        }
        return fresh;
      })
    );
    return;
  }

  // Fast cache-first for external GIF animations (api.memegen.link)
  if (url.hostname === "api.memegen.link" && url.pathname.endsWith(".gif")) {
    event.respondWith(
      caches.open(GIF_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const fresh = await fetch(request);
        if (fresh.ok || fresh.type === "opaque") {
          cache
            .put(request, fresh.clone())
            .then(() => trimCache(GIF_CACHE, MAX_GIF_ENTRIES))
            .catch(() => {});
        }
        return fresh;
      })
    );
    return;
  }

  // Cache-first for uploaded immutable images/avatars by pathname (ignoring ?st= query token)
  if (url.origin === self.location.origin && url.pathname.startsWith("/api/uploads/")) {
    const cacheKey = new Request(url.origin + url.pathname);
    event.respondWith(
      caches.open(MEDIA_CACHE).then(async (cache) => {
        const cached = await cache.match(cacheKey);
        if (cached) return cached;
        const fresh = await fetch(request);
        const ct = fresh.headers.get("content-type") || "";
        const len = Number(fresh.headers.get("content-length") || "0");
        if (fresh.ok && ct.startsWith("image/") && len > 0 && len < 4 * 1024 * 1024) {
          cache
            .put(cacheKey, fresh.clone())
            .then(() => trimCache(MEDIA_CACHE, MAX_MEDIA_ENTRIES))
            .catch(() => {});
        }
        return fresh;
      })
    );
  }
});

// Background Web Push notification handler (works even when tab/PWA is completely closed)
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {
      title: "MC: MadCompany",
      body: event.data ? event.data.text() : "Новое уведомление",
      type: "message",
    };
  }

  const isCall = data.type === "call";
  const title = data.title || (isCall ? "Входящий звонок — MC: MadCompany" : "MC: MadCompany");
  const body = data.body || (isCall ? "Нажмите, чтобы ответить" : "Новое сообщение");
  const vibrate = Array.isArray(data.vibrate)
    ? data.vibrate
    : isCall
      ? [400, 200, 400, 200, 600, 250, 400, 200, 600]
      : [150, 80, 150];

  const options = {
    body,
    icon: data.icon || "/icons/icon-192.png",
    badge: data.badge || "/icons/badge-96.png",
    tag: data.tag || (isCall ? `mc-call-${data.callId || "live"}` : `mc-msg-${data.conversationId || Date.now()}`),
    renotify: true,
    requireInteraction: isCall ? true : Boolean(data.requireInteraction),
    vibrate,
    silent: false,
    timestamp: data.timestamp || Date.now(),
    data: {
      url: data.url || "/",
      type: data.type || "message",
      conversationId: data.conversationId || null,
      callId: data.callId || null,
      callType: data.callType || "audio",
      messageId: data.messageId || null,
    },
    actions: isCall
      ? [
          { action: "answer", title: "Ответить" },
          { action: "decline", title: "Отклонить" },
        ]
      : [{ action: "open", title: "Открыть" }],
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      // Also wake up any open/backgrounded client windows to trigger immediate UI refresh & navigator.vibrate
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          client.postMessage({
            type: "MC_PUSH_EVENT",
            payload: data,
          });
        }
      }),
    ])
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const payload = event.notification.data || {};
  const action = event.action || "open";

  let targetUrl = payload.url || "/";
  if (payload.type === "call" && payload.callId) {
    if (action === "decline") {
      event.waitUntil(
        fetch(`/api/calls/${encodeURIComponent(payload.callId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ action: "decline" }),
        }).catch(() => {})
      );
      return;
    }
    targetUrl = `/?chat=${encodeURIComponent(payload.conversationId || "")}&call=${encodeURIComponent(payload.callId)}&action=${encodeURIComponent(action)}`;
  }

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.postMessage({
            type: "MC_NOTIFICATION_CLICK",
            action,
            payload,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
