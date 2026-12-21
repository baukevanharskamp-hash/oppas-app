// Service worker: pushberichten tonen en bij een tik de juiste pagina openen.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: "Oppassen", body: event.data && event.data.text() }; }
  const title = data.title || "Oppassen in de Boefjeswijk";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: data.tag,
    data: { url: data.url || "/", settingsUrl: data.settingsUrl || "/profiel#meldingen" },
    actions: [
      { action: "open", title: "Bekijken" },
      { action: "settings", title: "Meldingen aanpassen" },
    ],
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const d = event.notification.data || {};
  const url = event.action === "settings" ? d.settingsUrl : d.url;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if ("focus" in c) { await c.focus(); if ("navigate" in c) return c.navigate(url); }
    }
    return self.clients.openWindow(url);
  })());
});
