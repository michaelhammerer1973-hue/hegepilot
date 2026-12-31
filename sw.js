// HegePilot – Start ohne Netz: die App-Dateien und bereits gesehene Karten-Ausschnitte werden auf dem Gerät gemerkt.
// Daten aus Supabase merkt sich die Datenschicht (js/api.js), nicht diese Datei.
// Bei jeder Veröffentlichung VERSION zusammen mit den ?v= in den HTML-Dateien hochzählen.
const VERSION = '228';
const APP = 'hegepilot-app-' + VERSION;
const LUFTBILD = 'hegepilot-luftbild';
const KACHELN_HOECHSTENS = 800;

const MODULE = ['abrechnung', 'neu', 'assistent', 'api', 'arbeit', 'dialog', 'push', 'captcha', 'astro', 'bericht', 'dank', 'darstellung', 'installieren', 'teams', 'drohne', 'einladung', 'feedback', 'flaechen', 'flaechenkarte', 'fotos', 'hochsitz', 'zeichen', 'ibalis', 'info', 'jagd', 'jagduhr', 'jagdzeiten', 'jzregeln', 'karten', 'kasse',
  'kitz', 'landwirt', 'main', 'offline', 'passwort', 'recht', 'statistik', 'uvv', 'verwalten', 'verwaltung', 'wetter', 'wind', 'windfahne', 'zeichnen', 'scheine', 'zeitraum', 'pflicht', 'wildarten', 'eingeplant', 'meldungen', 'chance', 'chancedaten', 'reihenfolge', 'gemarkung', 'aufgaben', 'gaeste', 'gast', 'neuversion', 'rotfilter', 'sitzblick', 'export', 'regen', 'abschusswarte', 'abschussplan', 'messen'];
const DATEIEN = ['./', 'recht/impressum.html', 'recht/datenschutz.html', 'recht/nutzung.html', 'recht/avv.html', 'recht/landwirte.html', 'recht/widerruf.html', 'recht/kuendigen.html', 'js/kuendigen.js', 'js/api.js', 'config.js', 'recht/recht.css', 'index.html', 'landwirt.html', 'gast.html', 'verwaltung.html', 'manifest.webmanifest',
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

// Seiten zuerst aus dem Netz (damit Updates ankommen), ohne Netz aus dem Speicher. Bei schwachem Netz wird
// auf die Startseite nicht länger als 2 Sekunden gewartet; was dann noch ankommt, gilt beim nächsten Öffnen.
async function netzSonstSpeicher(anfrage) {
  const speicher = await caches.open(APP);
  const seite = anfrage.mode === 'navigate';
  const netz = fetch(anfrage).then(neu => { if (neu.ok) speicher.put(anfrage, neu.clone()); return neu; });
  const gemerkt = () => speicher.match(anfrage, { ignoreSearch: seite });
  try {
    if (!seite) return await netz;
    const zuLange = new Promise(ok => setTimeout(ok, 2000)).then(gemerkt);
    return await Promise.race([netz, zuLange.then(da => da || netz)]);
  } catch (e) {
    const da = await gemerkt();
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
  // Gemarkungsgrenzen braucht man nur beim Anlegen der Reviergrenze: nichts davon auf dem Gerät merken
  if (url.pathname.includes('/daten/gmk/') || url.pathname.includes('/wfs/')) return;
  if (url.hostname === 'geoservices.bayern.de' || url.hostname === 'owsproxy.lgl-bw.de' || url.hostname === 'sgx.geodatenzentrum.de') { if (anfrage.mode === 'cors') ev.respondWith(kachel(anfrage)); return; }
  if (url.origin !== location.origin) return;
  const fest = url.searchParams.has('v') || /\/(vendor|icons)\//.test(url.pathname);
  ev.respondWith(fest ? ausSpeicherSonstNetz(anfrage, APP) : netzSonstSpeicher(anfrage));
});

// Push-Nachrichten anzeigen; ein Tipp darauf öffnet die App und zeigt die Nachricht dort als Fenster
self.addEventListener('push', ev => {
  let n = {};
  try { n = ev.data.json(); } catch { /* ohne Inhalt */ }
  const nachricht = { titel: (n.titel || 'HegePilot').replace(/^Meldung · /, 'Chat · '), text: n.text || '', url: n.url || './' };
  ev.waitUntil(self.registration.showNotification(nachricht.titel, { body: nachricht.text, icon: 'icons/icon-192.png', data: nachricht }));
});

self.addEventListener('notificationclick', ev => {
  ev.notification.close();
  const n = ev.notification.data || {};
  const nachricht = { titel: n.titel || ev.notification.title, text: n.text || ev.notification.body || '', url: n.url || './' };
  ev.waitUntil((async () => {
    // Die Nachricht auf dem Gerät hinterlegen; die App holt sie dort ab (auch nach einem Neustart)
    await (await caches.open('hegepilot-nachricht')).put('nachricht', new Response(JSON.stringify(nachricht)));
    const offen = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .find(c => { const p = new URL(c.url).pathname; return c.url.startsWith(self.registration.scope) && (p.endsWith('/') || p.endsWith('/index.html')); });
    if (!offen) return self.clients.openWindow(new URL(nachricht.url, self.registration.scope).href);
    offen.postMessage('nachricht');
    return offen.focus();
  })());
});
