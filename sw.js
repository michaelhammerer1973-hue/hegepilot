// HegePilot – Start ohne Netz: die App-Dateien und bereits gesehene Karten-Ausschnitte werden auf dem Gerät gemerkt.
// Daten aus Supabase merkt sich die Datenschicht (js/api.js), nicht diese Datei.
// Bei jeder Veröffentlichung VERSION zusammen mit den ?v= in den HTML-Dateien hochzählen.
const VERSION = '81';
const APP = 'hegepilot-app-' + VERSION;
const LUFTBILD = 'hegepilot-luftbild';
const KACHELN_HOECHSTENS = 800;

const MODULE = ['abrechnung', 'api', 'arbeit', 'dialog', 'push', 'captcha', 'astro', 'bericht', 'dank', 'darstellung', 'installieren', 'teams', 'drohne', 'einladung', 'feedback', 'flaechen', 'flaechenkarte', 'fotos', 'hochsitz', 'ibalis', 'info', 'jagd', 'jagduhr', 'jagdzeiten', 'jzregeln', 'karten', 'kasse',
  'kitz', 'landwirt', 'main', 'offline', 'passwort', 'recht', 'statistik', 'uvv', 'verwalten', 'verwaltung', 'wetter', 'wind', 'windfahne', 'zeichnen', 'scheine'];
const DATEIEN = ['./', 'recht/impressum.html', 'recht/datenschutz.html', 'recht/nutzung.html', 'recht/avv.html', 'recht/widerruf.html', 'recht/kuendigen.html', 'js/kuendigen.js', 'js/api.js', 'config.js', 'recht/recht.css', 'index.html', 'landwirt.html', 'verwaltung.html', 'manifest.webmanifest',
  `css/app.css?v=${VERSION}`, `config.js?v=${VERSION}`, ...MODULE.map(m => `js/${m}.js?v=${VERSION}`),
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'vendor/astronomy/astronomy.browser.min.js',
  'icons/logo-login.png?v=4', 'icons/logo-kopf.png?v=4', 'icons/favicon-32.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(APP)
    .then(c => c.addAll(DATEIEN.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys()
    .then(namen => Promise.all(namen.filter(n => n.startsWith('hegepilot-app-') && n !== APP).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

async function ausSpeicherSonstNetz(anfrage, name) {
  const speicher = await caches.open(name);
  const da = await speicher.match(anfrage);
  if (da) return da;
  const neu = await fetch(anfrage);
  if (neu.ok) speicher.put(anfrage, neu.clone());
  return neu;
}

// Seiten zuerst aus dem Netz (damit Updates ankommen), ohne Netz aus dem Speicher
async function netzSonstSpeicher(anfrage) {
  const speicher = await caches.open(APP);
  try {
    const neu = await fetch(anfrage);
    if (neu.ok) speicher.put(anfrage, neu.clone());
    return neu;
  } catch (e) {
    const da = await speicher.match(anfrage, { ignoreSearch: anfrage.mode === 'navigate' });
    if (da) return da;
    throw e;
  }
}

async function kachel(anfrage) {
  const antwort = await ausSpeicherSonstNetz(anfrage, LUFTBILD);
  const speicher = await caches.open(LUFTBILD);
  const alle = await speicher.keys();
  if (alle.length > KACHELN_HOECHSTENS) await Promise.all(alle.slice(0, alle.length - KACHELN_HOECHSTENS).map(k => speicher.delete(k)));
  return antwort;
}

self.addEventListener('fetch', ev => {
  const anfrage = ev.request;
  if (anfrage.method !== 'GET') return;
  const url = new URL(anfrage.url);
  // Nur Luftbilder mit CORS merken (sonst belegen sie ein Vielfaches an Speicher)
  if (url.hostname === 'geoservices.bayern.de' || url.hostname === 'wmtsod1.bayernwolke.de') { if (anfrage.mode === 'cors') ev.respondWith(kachel(anfrage)); return; }
  if (url.origin !== location.origin) return;
  const fest = url.searchParams.has('v') || /\/(vendor|icons)\//.test(url.pathname);
  ev.respondWith(fest ? ausSpeicherSonstNetz(anfrage, APP) : netzSonstSpeicher(anfrage));
});

// Push-Nachrichten anzeigen; ein Tipp darauf öffnet die App an der passenden Stelle
self.addEventListener('push', ev => {
  let n = {};
  try { n = ev.data.json(); } catch { /* ohne Inhalt */ }
  ev.waitUntil(self.registration.showNotification(n.titel || 'HegePilot', { body: n.text || '', icon: 'icons/icon-192.png', data: { url: n.url || './' } }));
});
self.addEventListener('notificationclick', ev => {
  ev.notification.close();
  const ziel = new URL(ev.notification.data.url, self.registration.scope).href;
  ev.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async fenster => {
    const offen = fenster.find(f => f.url.startsWith(self.registration.scope));
    if (!offen) return self.clients.openWindow(ziel);
    await offen.focus();
    return offen.navigate(ziel).catch(() => self.clients.openWindow(ziel));
  }));
});
