// Abschuss und Fallwild ohne Netz: jede neue Meldung wird zuerst auf dem Gerät gemerkt (mit Foto) und dann
// übertragen. Die Kennung `meldung_id` sorgt dafür, dass nichts doppelt ankommt (SQL 89).
import { spaeterNochmal } from './offline.js';

// Ablage auf dem Gerät (IndexedDB, weil das Foto nicht in den kleinen localStorage passt)
export function geraeteAblage(name = 'hegepilot-abschuss') {
  let db = null;
  const oeffnen = () => db || (db = new Promise((ok, nein) => {
    const a = indexedDB.open(name, 1);
    a.onupgradeneeded = () => a.result.createObjectStore('meldungen', { keyPath: 'id' });
    a.onsuccess = () => ok(a.result);
    a.onerror = () => { db = null; nein(a.error); };
  }));
  const tun = async (art, fn) => {
    const d = await oeffnen();
    return new Promise((ok, nein) => {
      const t = d.transaction('meldungen', art), anfrage = fn(t.objectStore('meldungen'));
      t.oncomplete = () => ok(anfrage.result); t.onerror = t.onabort = () => nein(t.error);
    });
  };
  return { alle: () => tun('readonly', s => s.getAll()), setze: e => tun('readwrite', s => s.put(e)), weg: id => tun('readwrite', s => s.delete(id)) };
}

export function erzeugeAbschussWarte({ ablage, benutzer, fotoHochladen, einfuegen }) {
  let laeuft = null;
  const meine = async () => (await ablage.alle()).filter(e => e.benutzer === benutzer()).sort((a, b) => a.zeit.localeCompare(b.zeit));

  const dazu = ({ id, bogen, wert, foto }) => ablage.setze({ id, bogen, wert, foto: foto || null, benutzer: benutzer(), zeit: new Date().toISOString(), fehler: '' });

  async function sende(e) {
    if (e.foto) {
      const pfad = `${e.benutzer}/${e.id}-${Date.now()}.jpg`;
      await fotoHochladen(pfad, e.foto);
      // Gleich merken, damit beim nächsten Versuch nicht noch einmal hochgeladen wird
      e.wert = { ...e.wert, foto_pfad: pfad }; e.foto = null;
      await ablage.setze(e);
    }
    try { await einfuegen(e.bogen, { bogen_id: e.bogen, meldung_id: e.id, ...e.wert }); }
    catch (x) { if (!(x.code === '23505' && /meldung/.test(x.message))) throw x; }   // war schon angekommen
  }

  // Der Reihe nach übertragen. Abgelehntes bleibt mit Grund liegen, bis man es selbst verwirft oder neu sendet.
  // Liefert die Zahl der angekommenen Meldungen.
  function uebertragen(nochmal = false) {
    if (laeuft) return laeuft;
    laeuft = (async () => {
      let angekommen = 0;
      for (const e of await meine()) {
        if (e.fehler && !nochmal) continue;
        try { await sende(e); await ablage.weg(e.id); angekommen++; }
        catch (x) {
          if (spaeterNochmal(x)) break;
          await ablage.setze({ ...e, fehler: x.message });
        }
      }
      return angekommen;
    })().finally(() => { laeuft = null; });
    return laeuft;
  }

  return { dazu, meine, uebertragen, verwerfen: ablage.weg };
}
