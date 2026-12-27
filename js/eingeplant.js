// „Eingeplant 26.05., 23:30 · Name“; „spät“ = erst nach 19 Uhr am Vortag des Mähtags
export function eingeplantText(z, datum) {
  const am = new Date(z.am), frist = new Date(datum + 'T19:00:00');
  frist.setDate(frist.getDate() - 1);
  const tag = am.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  const uhr = am.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return `Eingeplant ${tag}, ${uhr}${z.name ? ` · ${z.name}` : ''}${am > frist ? ' · spät' : ''}`;
}
