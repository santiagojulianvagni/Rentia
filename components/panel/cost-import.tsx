'use client';

import { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import RpSelect from './rp-select';
import { columnLabel, type Cell } from '../../lib/sales-import';
import { fileNameIn, panelLanguage, sayIn } from '../../lib/download-language';
import { buildCostImport, costSheet, guessCostMapping, type CostCatalogRow, type CostMapping } from '../../lib/cost-import';
import { xlsxFile } from '../../lib/xlsx-file';
import { MAX_SPREADSHEET_BYTES, readSpreadsheet } from '../../lib/spreadsheet-file';

// Carga de costos desde Excel: se lee en el navegador, se muestra qué cambia y recién se guarda con
// el botón de siempre. sheet: los productos que van en nuestra planilla (sin los packs, que se calculan solos).
export default function CostImport({catalog,sheet,money,onApply,onClose}:{catalog:CostCatalogRow[];sheet:CostCatalogRow[];money:(value:number)=>string;onApply:(updates:Array<{variantId:number;cost:number}>)=>void;onClose:()=>void}) {
  const input=useRef<HTMLInputElement>(null);
  const [fileName,setFileName]=useState('');
  const [rows,setRows]=useState<Cell[][]|null>(null);
  const [mapping,setMapping]=useState<CostMapping|null>(null);
  const [error,setError]=useState('');

  async function choose(file:File|undefined) {
    if(!file)return;
    setError('');setRows(null);setMapping(null);setFileName(file.name);
    if(file.size>MAX_SPREADSHEET_BYTES){setError('El archivo pesa más de 15 MB. Dejá solo las columnas de producto, SKU y costo.');return;}
    try {
      const data=await readSpreadsheet(file);
      if(!data.length){setError('El archivo está vacío.');return;}
      const guess=guessCostMapping(data);
      setRows(data);setMapping(guess);
      if(guess.cost===null||(guess.code===null&&guess.sku===null&&guess.name===null))setError('No reconocimos todas las columnas: elegilas abajo.');
    } catch(reason) {
      setError(reason instanceof Error&&reason.message==='xls'?'Los archivos .xls viejos no se pueden leer: abrilo en Excel y guardalo como .xlsx o CSV.':'No pudimos leer el archivo. Probá exportarlo como .xlsx o CSV.');
    }
    if(input.current)input.current.value='';
  }

  async function download() {
    const lang=panelLanguage(),say=await sayIn(lang);
    const {headers,rows:lines}=costSheet(sheet,say),url=URL.createObjectURL(new Blob([xlsxFile(say('Costos'),headers,lines) as BlobPart],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const link=document.createElement('a');link.href=url;link.download=fileNameIn('costos-de-mis-productos.xlsx',lang);
    document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  const width=rows?Math.max(...rows.slice(0,50).map(row=>row.length)):0;
  const columns=useMemo(()=>rows&&mapping?Array.from({length:width},(_,column)=>({value:String(column),label:columnLabel(rows,mapping.headerRow,column)})):[],[rows,mapping,width]);
  const preview=useMemo(()=>rows&&mapping?buildCostImport(rows,mapping,catalog):null,[rows,mapping,catalog]);
  const byId=useMemo(()=>new Map(catalog.map(row=>[row.variant_id,row])),[catalog]);
  const changes=preview?preview.updates.filter(item=>Math.abs((byId.get(item.variantId)?.effective_cost||0)-item.cost)>=0.005):[];
  const set=(key:'sku'|'name'|'cost',value:string)=>{setError('');setMapping(current=>current&&{...current,[key]:value===''?null:Number(value)});};
  const picker=(key:'sku'|'name'|'cost',label:string,empty:string)=><div className="p-field"><label>{label}</label><span className="p-input"><RpSelect value={mapping?.[key]===null||mapping?.[key]===undefined?'':String(mapping[key])} onChange={event=>set(key,event.target.value)} aria-label={label}><option value="">{empty}</option>{columns.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</RpSelect></span></div>;

  return <div className="p-card p-reveal p-storeImport" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><span className="p-eyebrowS">CARGAR TODOS JUNTOS</span><h3>Subir costos desde Excel</h3><span className="p-sub">Usá tu propia planilla o descargá la nuestra, que ya viene con tus productos: completá la columna Costo y subila. Buscamos cada producto por SKU o por nombre.</span></div><div className="p-actions"><button type="button" className="p-btn p-small" onClick={download} disabled={!sheet.length}><Download className="p-i" aria-hidden="true"/>Descargar planilla</button><button type="button" className="p-iconBtn" onClick={onClose} aria-label="Cerrar"><X className="p-i" aria-hidden="true"/></button></div></div>
    <label className="p-dropzone" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();void choose(event.dataTransfer.files[0]);}}>
      <input ref={input} type="file" accept=".xlsx,.csv,.txt" aria-label="Archivo de costos" onChange={event=>void choose(event.target.files?.[0])}/>
      {fileName?<FileSpreadsheet aria-hidden="true"/>:<Upload aria-hidden="true"/>}
      <span><b>{fileName||'Elegí o arrastrá el archivo'}</b><small>Excel (.xlsx) o CSV, hasta 15 MB</small></span>
    </label>
    {error&&<p className="p-sub p-warnLine" role="alert">{error}</p>}
    {rows&&mapping&&preview&&<>
      <div className="p-importMap">
        {picker('cost','Columna del costo','Elegí la columna')}
        {picker('sku','Columna del SKU','No tiene')}
        {picker('name','Columna del producto','No tiene')}
      </div>
      {changes.length>0&&<div className="p-tableWrap" style={{marginTop:14}}><table><thead><tr><th>Producto</th><th className="p-r">Costo de hoy</th><th className="p-r">Costo nuevo</th></tr></thead>
        <tbody>{changes.slice(0,8).map(item=>{const row=byId.get(item.variantId)!;return <tr key={item.variantId}><td><span translate="no">{row.product_name}</span>{row.sku&&<><br/><small className="p-sub">{row.sku}</small></>}</td><td className="p-r p-mono">{row.effective_cost>0?money(row.effective_cost):<span className="p-sub">Sin costo</span>}</td><td className="p-r p-mono"><b>{money(item.cost)}</b></td></tr>;})}</tbody>
      </table></div>}
      {changes.length>8&&<p className="p-sub" style={{margin:'8px 0 0'}}>{changes.length-8===1?'Y 1 producto más.':`Y ${changes.length-8} productos más.`}</p>}
      {!changes.length&&mapping.cost!==null&&<p className="p-sub p-warnLine">{preview.updates.length?'Todos los costos del archivo ya son los que tenés cargados.':'Con estas columnas no encontramos ninguno de tus productos. Probá elegir otras.'}</p>}
      {preview.unmatched.length>0&&<p className="p-sub p-warnLine">{preview.unmatched.length===1?'1 fila no está entre tus productos':`${preview.unmatched.length} filas no están entre tus productos`}: {preview.unmatched.slice(0,4).map(item=>item.label).join(' · ')}{preview.unmatched.length>4?' · …':''}</p>}
      {preview.invalid.length>0&&<p className="p-sub p-warnLine">{preview.invalid.length===1?'1 fila tiene un costo que no se entiende':`${preview.invalid.length} filas tienen un costo que no se entiende`}: {preview.invalid.slice(0,4).map(item=>item.label).join(' · ')}{preview.invalid.length>4?' · …':''}</p>}
      {preview.conflicts.length>0&&<p className="p-sub p-warnLine">Aparecen con dos costos distintos y no los tomamos: {preview.conflicts.slice(0,4).join(' · ')}{preview.conflicts.length>4?' · …':''}</p>}
      <div style={{display:'flex',alignItems:'center',gap:12,marginTop:14,flexWrap:'wrap'}}>
        <button type="button" className="p-btn p-primary" disabled={!changes.length} onClick={()=>onApply(changes)}>{changes.length===1?'Usar 1 costo':`Usar ${changes.length} costos`}</button>
        <span className="p-sub">Todavía no se guarda: los ves en la lista y elegís desde cuándo valen.</span>
      </div>
    </>}
  </div>;
}
