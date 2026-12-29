// Woher die Wettervorhersage kommt, steht nur hier (und in der Server-Funktion "wetter"),
// damit sich der Anbieter austauschen lässt. Der letzte Stand bleibt auf dem Gerät.
import * as api from './api.js';

export const QUELLE = { name: 'MET Norway', lizenz: 'CC BY 4.0', link: 'https://creativecommons.org/licenses/by/4.0/deed.de' };
const ablage = revierId => 'hegepilot.wetter.' + revierId;

export function letzter(revierId) {
  try { return JSON.parse(localStorage.getItem(ablage(revierId))); } catch { return null; }
}

export async function laden(revierId) {
  const daten = await api.funktion('wetter', { revier_id: revierId });
  localStorage.setItem(ablage(revierId), JSON.stringify(daten));
  return daten;
}

// Jagdgast ohne Konto: Die Server-Funktion prüft sein Gerät
export async function ladenGast(geraet) {
  const daten = await api.anonymeFunktion('wetter', { geraet });
  localStorage.setItem(ablage('gast'), JSON.stringify(daten));
  return daten;
}
