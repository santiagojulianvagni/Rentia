// Arma un archivo de Excel (.xlsx) de una o varias hojas, sin librerías. A diferencia de un .csv, se abre bien con
// cualquier configuración regional: las fechas y los números llegan como tales y cada dato en su columna.
export type XlsxCell=string|number|Date|{value:number;format:'money'|'percent'|'cents'}|null|undefined;
// bold: filas (0 = la primera debajo del encabezado) que van en negrita.
export type XlsxSheet={name:string;headers:string[];rows:XlsxCell[][];bold?:number[]};

const encoder=new TextEncoder();
const escape=(value:string)=>value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function columnName(index:number) { let name='';for (let n=index+1;n>0;n=Math.floor((n-1)/26)) name=String.fromCharCode(65+(n-1)%26)+name;return name; }
// Días desde el 30/12/1899, que es como Excel guarda las fechas (en el horario de la persona).
const serial=(value:Date)=>Math.floor((value.getTime()-value.getTimezoneOffset()*60000)/86400000)+25569;

function cell(value:XlsxCell,ref:string,strong:boolean) {
  if (value===null||value===undefined||value==='') return '';
  if (value instanceof Date) return Number.isNaN(value.getTime())?'':`<c r="${ref}" s="1"><v>${serial(value)}</v></c>`;
  if (typeof value==='number') return Number.isFinite(value)?`<c r="${ref}"><v>${value}</v></c>`:'';
  if (typeof value==='object') return Number.isFinite(value.value)?`<c r="${ref}" s="${value.format==='cents'?(strong?8:7):(value.format==='money'?3:4)+(strong?2:0)}"><v>${value.value}</v></c>`:'';
  return `<c r="${ref}" t="inlineStr"${strong?' s="2"':''}><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
}

const CRC=Array.from({length:256},(_,n)=>{let c=n;for (let k=0;k<8;k++) c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(data:Uint8Array) { let c=0xffffffff;for (const byte of data) c=CRC[(c^byte)&255]^(c>>>8);return (c^0xffffffff)>>>0; }

// Un .xlsx es un .zip con varios XML. Van sin comprimir.
function zip(files:Array<[string,string]>) {
  const parts:Uint8Array[]=[],central:Uint8Array[]=[];
  let offset=0;
  for (const [name,text] of files) {
    const path=encoder.encode(name),data=encoder.encode(text),crc=crc32(data);
    const local=new Uint8Array(30+path.length),view=new DataView(local.buffer);
    view.setUint32(0,0x04034b50,true);view.setUint16(4,20,true);view.setUint16(6,0x0800,true);view.setUint16(12,0x21,true);
    view.setUint32(14,crc,true);view.setUint32(18,data.length,true);view.setUint32(22,data.length,true);view.setUint16(26,path.length,true);
    local.set(path,30);
    const entry=new Uint8Array(46+path.length),directory=new DataView(entry.buffer);
    directory.setUint32(0,0x02014b50,true);directory.setUint16(4,20,true);directory.setUint16(6,20,true);directory.setUint16(8,0x0800,true);directory.setUint16(14,0x21,true);
    directory.setUint32(16,crc,true);directory.setUint32(20,data.length,true);directory.setUint32(24,data.length,true);directory.setUint16(28,path.length,true);directory.setUint32(42,offset,true);
    entry.set(path,46);
    parts.push(local,data);central.push(entry);offset+=local.length+data.length;
  }
  const size=central.reduce((sum,item)=>sum+item.length,0);
  const end=new Uint8Array(22),tail=new DataView(end.buffer);
  tail.setUint32(0,0x06054b50,true);tail.setUint16(8,files.length,true);tail.setUint16(10,files.length,true);tail.setUint32(12,size,true);tail.setUint32(16,offset,true);
  const all=[...parts,...central,end];
  const out=new Uint8Array(all.reduce((sum,item)=>sum+item.length,0));
  let at=0;for (const item of all) { out.set(item,at);at+=item.length; }
  return out;
}

const HEAD='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN='http://schemas.openxmlformats.org/spreadsheetml/2006/main',DOC='http://schemas.openxmlformats.org/officeDocument/2006/relationships',PACKAGE='http://schemas.openxmlformats.org/package/2006';
export const xlsxFile=(sheet:string,headers:string[],rows:XlsxCell[][])=>xlsxBook([{name:sheet,headers,rows}]);

export function xlsxBook(sheets:XlsxSheet[]) {
  const each=(item:(number:number,sheet:XlsxSheet)=>string)=>sheets.map((sheet,index)=>item(index+1,sheet)).join('');
  return zip([
    ['[Content_Types].xml',`${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${each(number=>`<Override PartName="/xl/worksheets/sheet${number}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels',`${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${DOC}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml',`${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${DOC}"><sheets>${each((number,sheet)=>`<sheet name="${escape(sheet.name.replace(/[\\/?*[\]:]/g,' ').slice(0,31))}" sheetId="${number}" r:id="rId${number}"/>`)}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels',`${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${each(number=>`<Relationship Id="rId${number}" Type="${DOC}/worksheet" Target="worksheets/sheet${number}.xml"/>`)}<Relationship Id="rId${sheets.length+1}" Type="${DOC}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml',`${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="9"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>`],
    ...sheets.map((sheet,index):[string,string]=>[`xl/worksheets/sheet${index+1}.xml`,sheetXml(sheet)]),
  ]);
}

function sheetXml({headers,rows,bold=[]}:XlsxSheet) {
  const widths=headers.map((header,index)=>Math.min(48,Math.max(12,header.length+2,...rows.map(row=>typeof row[index]==='string'?(row[index] as string).length+2:0))));
  const strong=new Set([1,...bold.map(row=>row+2)]);
  const line=(values:XlsxCell[],number:number)=>`<row r="${number}">${values.map((value,index)=>cell(value,`${columnName(index)}${number}`,strong.has(number))).join('')}</row>`;
  return `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((width,index)=>`<col min="${index+1}" max="${index+1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${[headers,...rows].map((row,index)=>line(row,index+1)).join('')}</sheetData></worksheet>`;
}
