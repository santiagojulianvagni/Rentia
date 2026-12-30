'use client';

import { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Undo2, Upload } from 'lucide-react';
import { useSeesProfit } from '../../app/panel/shared';
import type { ChannelBook } from '../../db/own-channels';
import { fileNameIn, panelLanguage, sayIn } from '../../lib/download-language';
import { todayInArgentina } from '../../lib/own-channels';
import { aggregateDays, columnLabel, findHeaderRow, guessMapping, salesTemplate, type Cell, type Mapping } from '../../lib/sales-import';
import { MAX_SPREADSHEET_BYTES, readSpreadsheet } from '../../lib/spreadsheet-file';
import { xlsxBook } from '../../lib/xlsx-file';
import { confirmDialog } from './rp-confirm';
import RpSelect from './rp-select';
import { count, dayLabel, send, type Money } from './own-shared';

const long=(day:string)=>dayLabel(day,{day:'numeric',month:'short',year:'numeric'}),daysText=(value:number)=>value===1?'1 día':`${count(value)} días`;

// Sube las ventas de un canal desde el Excel o CSV del sistema de caja, o desde la planilla modelo.
export default function OwnSheet({channel,money,onChanged}:{channel:ChannelBook;money:Money;onChanged:(message?:string)=>Promise<unknown>}) {
  const seesProfit=useSeesProfit(),input=useRef<HTMLInputElement>(null),[fileName,setFileName]=useState(''),[rows,setRows]=useState<Cell[][]|null>(null),[mapping,setMapping]=useState<Mapping|null>(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function choose(file:File|undefined) {
    if(!file)return;
    setError('');setRows(null);setMapping(null);setFileName(file.name);
    if(file.size>MAX_SPREADSHEET_BYTES){setError('El archivo pesa más de 15 MB. Probá con menos meses.');return;}
    try {
      const data=await readSpreadsheet(file);
      if(!data.length){setError('El archivo está vacío.');return;}
      setRows(data);
      const guess=guessMapping(data);
      setMapping(guess||{date:0,revenue:Math.min(1,Math.max(0,(data[0]?.length||1)-1)),orders:null,cost:null,rowsAre:'days',headerRow:findHeaderRow(data)});
      if(!guess)setError('No encontramos la columna de la fecha y la del importe. Elegilas acá abajo.');
    }catch(reason) {setError(reason instanceof Error&&reason.message==='xls'?'Los archivos .xls viejos no se pueden leer: abrilo en Excel y guardalo como .xlsx.':'No pudimos leer el archivo. Probá guardarlo como .xlsx o CSV.');}
  }
  async function template() {
    const language=panelLanguage(),say=await sayIn(language),url=URL.createObjectURL(new Blob([xlsxBook(salesTemplate(todayInArgentina(),say)) as BlobPart],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');
    link.href=url;link.download=fileNameIn('rentia-planilla-de-ventas.xlsx',language,say);link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const width=rows?Math.max(...rows.slice(0,50).map(row=>row.length)):0;
  const columns=useMemo(()=>rows&&mapping?Array.from({length:width},(_,column)=>({value:String(column),label:columnLabel(rows,mapping.headerRow,column)})):[],[rows,mapping,width]);
  const preview=useMemo(()=>rows&&mapping?aggregateDays(rows,mapping,todayInArgentina()):null,[rows,mapping]);
  const set=(key:'date'|'revenue'|'orders'|'cost',value:string)=>setMapping(current=>current&&{...current,[key]:value===''?null:Number(value)});
  const pick=(label:string,key:'date'|'revenue'|'orders'|'cost',none?:string)=>{const value=mapping![key];return <div className="p-field"><span className="p-fieldLabel">{label}</span><span className="p-input"><RpSelect value={value===null?'':String(value)} onChange={event=>set(key,event.target.value)} aria-label={label}>{[...(none?[<option key="" value="">{none}</option>]:[]),...columns.map(option=><option key={option.value} value={option.value}>{option.label}</option>)]}</RpSelect></span></div>;};

  async function save() {
    if(!preview?.days.length||busy)return;
    setBusy(true);setError('');
    const {error:failed}=await send('POST','/api/sales/import',{id:channel.id,file:fileName.slice(0,120),days:preview.days});
    if(failed)setError(failed);
    else {setRows(null);setMapping(null);setFileName('');if(input.current)input.current.value='';await onChanged(`Listo: cargamos ${daysText(preview.days.length)} en ${channel.name}.`);}
    setBusy(false);
  }
  async function undo() {
    if(!channel.lastImport||!await confirmDialog({title:'¿Deshacer la última planilla?',message:'Esos días vuelven a como estaban antes. Los que corregiste después a mano no cambian.',confirmLabel:'Deshacer'}))return;
    setBusy(true);
    const {data,error:failed}=await send<{undone:number;kept:number}>('DELETE','/api/sales/import',{id:channel.id});
    if(failed)setError(failed);else await onChanged(data!.kept?`Deshicimos ${daysText(data!.undone)}. Los que habías corregido a mano quedaron.`:`Listo: deshicimos ${daysText(data!.undone)}.`);
    setBusy(false);
  }

  return <div className="p-oc-sheet">
    <div className="p-oc-sheetHead"><p>Subí el Excel de tu sistema de caja o tu propia planilla. También podés completar la nuestra.</p><button type="button" className="p-btn p-small" onClick={()=>void template()}><Download className="p-i" aria-hidden="true"/>Bajar la planilla modelo</button></div>
    <label className="p-dropzone" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();void choose(event.dataTransfer.files[0]);}}>
      <input ref={input} type="file" accept=".xlsx,.csv,.txt" aria-label="Elegir el archivo de ventas" onChange={event=>void choose(event.target.files?.[0])}/>{fileName?<FileSpreadsheet aria-hidden="true"/>:<Upload aria-hidden="true"/>}
      <span><b translate={fileName?'no':undefined}>{fileName||'Elegí o arrastrá el archivo'}</b><small>Excel (.xlsx) o CSV. Una fila por venta o una por día.</small></span></label>
    {error&&<p className="p-ec-error" role="alert">{error}</p>}
    {channel.lastImport&&!rows&&<div className="p-oc-last"><span><b>Última planilla</b><small><span translate="no">{channel.lastImport.file||'Sin nombre'}</span><span>{daysText(channel.lastImport.days)}</span><span>{`Cargada el ${long(channel.lastImport.at)}`}</span></small></span><button type="button" className="p-btn p-small" disabled={busy} onClick={()=>void undo()}><Undo2 className="p-i" aria-hidden="true"/>Deshacer</button></div>}
    {rows&&mapping&&preview&&<>
      <div className="p-oc-more">{pick('Fecha','date')}{pick('Importe vendido','revenue')}{pick('Cantidad de ventas','orders','No tiene')}{seesProfit&&pick('Costo de la mercadería','cost','No tiene')}</div>
      {mapping.orders===null&&<div className="p-seg" role="group" aria-label="Qué es cada fila">{([['sales','Cada fila es una venta'],['days','Cada fila es un día']] as const).map(([key,label])=><button type="button" key={key} className={mapping.rowsAre===key?'p-on':''} aria-pressed={mapping.rowsAre===key} onClick={()=>setMapping({...mapping,rowsAre:key})}>{label}</button>)}</div>}
      {preview.days.length?<>
        <p className="p-oc-found"><b>{`Vamos a cargar ${daysText(preview.days.length)}: ${money(preview.totals.revenue)}`}</b> <span>{preview.range?`Del ${long(preview.range.from)} al ${long(preview.range.to)}.`:''}</span></p>
        <div className="p-tableWrap"><table><thead><tr><th>Día</th><th className="p-r">Ventas</th><th className="p-r">Total vendido</th></tr></thead><tbody>{preview.days.slice(-5).reverse().map(day=><tr key={day.date}><td>{dayLabel(day.date)}</td><td className="p-r p-mono">{day.orders?count(day.orders):'—'}</td><td className="p-r p-mono">{money(day.revenue)}</td></tr>)}</tbody></table></div>
        {preview.days.length>5&&<p className="p-sub">Te mostramos los últimos 5 días.</p>}</>:<p className="p-ec-error">Con estas columnas no se entiende ninguna fila. Probá elegir otras.</p>}
      {preview.skipped.length>0&&<p className="p-sub">{preview.skipped.length===1?`No tomamos 1 fila (la ${preview.skipped[0].row}). Si es un total o una nota, está bien.`:`No tomamos ${count(preview.skipped.length)} filas (la ${preview.skipped[0].row} es la primera). Si son totales o notas, está bien.`}</p>}
      {preview.future>0&&<p className="p-sub">{preview.future===1?'Dejamos afuera 1 día que todavía no llegó.':`Dejamos afuera ${count(preview.future)} días que todavía no llegaron.`}</p>}
      {preview.negative.length>0&&<p className="p-sub">{preview.negative.length===1?'Dejamos afuera 1 día con total negativo.':`Dejamos afuera ${count(preview.negative.length)} días con total negativo.`}</p>}
      {preview.days.length>0&&<div className="p-oc-save"><span>Los días que ya estaban cargados se reemplazan. Después lo podés deshacer.</span><button type="button" className="p-btn p-primary" disabled={busy} onClick={()=>void save()}>{busy?'Guardando…':'Cargar estas ventas'}</button></div>}
    </>}
  </div>;
}
