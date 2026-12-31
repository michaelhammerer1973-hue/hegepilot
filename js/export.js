// Excel-Datei (.xlsx) ohne zusätzliche Bibliothek. Blatt: { name, kopf: [Text], zeilen: [[Wert]], breiten: [Zeichen] }.
// Wert: Text, Zahl, { datum: 'JJJJ-MM-TT' } oder null (leer). Texte werden nie als Formel ausgewertet.
import { zip } from './drohne.js';

const xml = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const spalte = i => (i < 26 ? '' : spalte(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
// Excel zählt Tage ab dem 30.12.1899
export const excelTag = datum => Math.round((Date.parse(datum + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 86400000);

function zelle(wert, ort, stil) {
  const s = stil ? ` s="${stil}"` : '';
  if (wert == null || wert === '') return '';
  if (typeof wert === 'number' && Number.isFinite(wert)) return `<c r="${ort}"${s}><v>${wert}</v></c>`;
  if (wert.datum) return `<c r="${ort}" s="2"><v>${excelTag(wert.datum)}</v></c>`;
  return `<c r="${ort}" t="inlineStr"${s}><is><t xml:space="preserve">${xml(wert)}</t></is></c>`;
}

export function blattXml({ kopf, zeilen, breiten = [] }) {
  const reihe = (werte, nr, stil) => `<row r="${nr}">${werte.map((w, i) => zelle(w, spalte(i) + nr, stil)).join('')}</row>`;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + (breiten.length ? `<cols>${breiten.map((b, i) => `<col min="${i + 1}" max="${i + 1}" width="${b}" customWidth="1"/>`).join('')}</cols>` : '')
    + `<sheetData>${reihe(kopf, 1, 1)}${zeilen.map((z, i) => reihe(z, i + 2)).join('')}</sheetData></worksheet>`;
}

export function xlsx(blaetter) {
  const kopf = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const paket = 'http://schemas.openxmlformats.org/package/2006', buero = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const typ = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const teile = [
    ['[Content_Types].xml', `<Types xmlns="${paket}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
      + `<Override PartName="/xl/workbook.xml" ContentType="${typ}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${typ}.styles+xml"/>`
      + blaetter.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${typ}.worksheet+xml"/>`).join('') + '</Types>'],
    ['_rels/.rels', `<Relationships xmlns="${paket}/relationships"><Relationship Id="rId1" Type="${buero}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${buero}"><sheets>`
      + blaetter.map((b, i) => `<sheet name="${xml(b.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', `<Relationships xmlns="${paket}/relationships">`
      + blaetter.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${buero}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${blaetter.length + 1}" Type="${buero}/styles" Target="styles.xml"/></Relationships>`],
    // Stil 1: fette Kopfzeile, Stil 2: Datum
    ['xl/styles.xml', '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
      + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
      + '<cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>'],
    ...blaetter.map((b, i) => [`xl/worksheets/sheet${i + 1}.xml`, blattXml(b)]),
  ];
  const paketBlob = zip(teile.map(([name, text]) => ({ name, text: text.startsWith(kopf) ? text : kopf + text })));
  return new Blob([paketBlob], { type: `${typ}.sheet` });
}

export function herunterladen(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
