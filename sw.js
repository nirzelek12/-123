/* Service Worker — התראות רקע ולחיצה שפותחת את האתר */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (event) { event.waitUntil(self.clients.claim()); });
var ICON = "https://media.base44.com/images/public/6a91620bb63bd7c1b5a2d9e8/0a36110dd_717f280bed475230e0023ddf508c79d1_tplv-tiktokx-cropcenter_1080_1080-removebg-preview.png";
self.addEventListener("push", function (event) {
    var data = {};
    try { data = event.data ? event.data.json() : {}; } catch (e) { try { data = { body: event.data.text() }; } catch (x) { data = {}; } }
    var title = data.title || "⚽ ניחושי הבלאנקוס";
    var options = {
        body: data.body || data.message || "עדכון חדש במשחק",
        icon: ICON, badge: ICON, dir: "rtl", lang: "he",
        tag: data.tag || "blancos-push", renotify: true, vibrate: [180, 90, 180],
        data: { url: data.url || self.registration.scope }
    };
    event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener("notificationclick", function (event) {
    event.notification.close();
    var url = (event.notification.data && event.notification.data.url) || self.registration.scope;
    event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
        for (var i = 0; i < list.length; i++) {
            if (list[i].url.indexOf(self.location.origin) === 0 && "focus" in list[i]) return list[i].focus();
        }
        return self.clients.openWindow(url);
    }));
});
