// Reçoit les notifications, même quand l'app est fermée.
importScripts("config.js");
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", ev => ev.waitUntil(self.clients.claim()));
async function lireAnnonce() {
  const abo = await self.registration.pushManager.getSubscription();
  const r = await fetch(self.VILLAGE_API, { method: "POST", body: JSON.stringify({ action: "annonce", abo: abo.endpoint }) });
  return (await r.json()).resultat;
}
self.addEventListener("push", ev => ev.waitUntil((async () => {
  // Une notification s'affiche toujours, même si Google tarde à répondre.
  const a = await Promise.race([lireAnnonce().catch(() => null), new Promise(r => setTimeout(r, 8000))]);
  await self.registration.showNotification("Le Village des Entrepreneures", { body: a?.corps || "Il y a du nouveau au Village.", icon: "img/icone.png", lang: "fr", data: a?.page || "accueil" });
  await self.navigator.setAppBadge?.().catch(() => {});
})()));
self.addEventListener("notificationclick", ev => { ev.notification.close(); ev.waitUntil((async () => {
  const url = new URL("./#" + ev.notification.data, self.registration.scope).href, l = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  if (l[0]) { l[0].postMessage({ page: ev.notification.data }); return l[0].focus() }
  return self.clients.openWindow(url);
})()) });
