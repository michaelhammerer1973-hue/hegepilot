// Eine installierte App bleibt oft tagelang im Hintergrund offen. Beim Zurückholen wird deshalb
// nachgesehen, ob es eine neue Version gibt. Geladen wird erst auf Tippen, damit nichts verloren geht.
const LAEUFT = Number(new URL(import.meta.url).searchParams.get('v'));
let zuletzt = 0, leiste = null;

async function neuste() {
  const antwort = await fetch('sw.js', { cache: 'no-store' });
  return antwort.ok ? Number((await antwort.text()).match(/VERSION = '(\d+)'/)?.[1]) : 0;
}

async function laden(knopf) {
  knopf.disabled = true; knopf.textContent = 'Wird geladen …';
  try {
    // Erst die neue Startseite holen und merken, sonst käme bei schwachem Netz wieder die alte
    await fetch(location.pathname, { cache: 'reload' });
    await (await navigator.serviceWorker?.getRegistration())?.update();
  } catch { /* dann eben nur neu laden */ }
  location.reload();
}

function zeige() {
  if (leiste) return;
  const los = Object.assign(document.createElement('button'), { type: 'button', className: 'btn pri', textContent: 'Neue Version – jetzt laden' });
  los.addEventListener('click', () => laden(los));
  const zu = Object.assign(document.createElement('button'), { type: 'button', className: 'btn zux', textContent: '✕' });
  zu.setAttribute('aria-label', 'Später');
  zu.addEventListener('click', () => { leiste.remove(); leiste = null; });
  leiste = Object.assign(document.createElement('div'), { className: 'versionleiste' });
  leiste.setAttribute('role', 'status');
  leiste.append(los, zu);
  document.body.append(leiste);
}

async function pruefe() {
  // Höchstens einmal je Minute, ohne Netz gar nicht
  if (!LAEUFT || document.hidden || !navigator.onLine || Date.now() - zuletzt < 60000) return;
  zuletzt = Date.now();
  try { if (await neuste() > LAEUFT) zeige(); } catch { /* beim nächsten Mal */ }
}

document.addEventListener('visibilitychange', pruefe);
setInterval(pruefe, 30 * 60000);
setTimeout(pruefe, 5000);
