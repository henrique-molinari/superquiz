// Gera os arquivos de modelo (.xlsx e .csv).

import { strToU8, zipSync } from 'fflate';

export const LINHAS_EXEMPLO: string[][] = [
  ['PERGUNTA', 'OPCAO', 'TEXTO', 'RESPOSTA'],
  ['Qual é a capital do Brasil?', 'A', 'Rio de Janeiro', 'ERRADA'],
  ['', 'B', 'Brasília', 'CERTA'],
  ['', 'C', 'São Paulo', 'ERRADA'],
  ['', 'D', 'Salvador', 'ERRADA'],
  ['Quanto é 7 x 8?', 'A', '54', 'ERRADA'],
  ['', 'B', '64', 'ERRADA'],
  ['', 'C', '56', 'CERTA'],
  ['', 'D', '48', 'ERRADA'],
  ['Qual destes é um planeta?', 'A', 'Marte', 'CERTA'],
  ['', 'B', 'Lua', 'ERRADA'],
  ['', 'C', 'Sol', 'ERRADA'],
  ['', 'D', 'Halley', 'ERRADA'],
];

export function gerarCsv(linhas: string[][], separador = ';'): Buffer {
  const campo = (v: string) =>
    v.includes(separador) || /["\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
  const texto = linhas.map((l) => l.map(campo).join(separador)).join('\r\n') + '\r\n';
  return Buffer.from(String.fromCharCode(0xfeff) + texto, 'utf8');
}

const escaparXml = (v: string) =>
  v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function gerarXlsx(linhas: string[][]): Buffer {
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const PACOTE = 'http://schemas.openxmlformats.org/package/2006';
  const DOC = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

  const dados = linhas.map((linha, i) => {
    const celulas = linha.map((valor, j) => valor === '' ? '' :
      `<c r="${String.fromCharCode(65 + j)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${escaparXml(valor)}</t></is></c>`);
    return `<row r="${i + 1}">${celulas.join('')}</row>`;
  }).join('');

  const partes: Record<string, string> = {
    '[Content_Types].xml': `<Types xmlns="${PACOTE}/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + `<Override PartName="/xl/workbook.xml" ContentType="${TIPO}.sheet.main+xml"/>`
      + `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TIPO}.worksheet+xml"/>`
      + '</Types>',
    '_rels/.rels': `<Relationships xmlns="${PACOTE}/relationships">`
      + `<Relationship Id="rId1" Type="${DOC}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${DOC}">`
      + '<sheets><sheet name="Perguntas" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PACOTE}/relationships">`
      + `<Relationship Id="rId1" Type="${DOC}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${MAIN}">`
      + '<cols><col min="1" max="1" width="45" customWidth="1"/><col min="2" max="2" width="10" customWidth="1"/>'
      + '<col min="3" max="3" width="40" customWidth="1"/><col min="4" max="4" width="14" customWidth="1"/></cols>'
      + `<sheetData>${dados}</sheetData></worksheet>`,
  };
  const entradas = Object.fromEntries(Object.entries(partes).map(([nome, xml]) => [nome, strToU8(XML + xml)]));
  return Buffer.from(zipSync(entradas));
}
