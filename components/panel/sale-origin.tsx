'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import ArrivalList from './arrival-list';
import ArrivalSells from './arrival-sells';
import CustomerOrigin from './customer-origin';
import { arrivalBook } from '../../lib/arrival-book';
import { fileNameIn, panelLanguage, sayIn } from '../../lib/download-language';
import { xlsxBook } from '../../lib/xlsx-file';
import type { SaleOriginView } from '../../server/sale-origin';
import { useSeesProfit } from '../../app/panel/shared';
import '../../app/panel/area-productos.css';
import '../../app/panel/area-clientes.css';
import '../../app/panel/area-llegada.css';

// Por dónde llegaron las ventas del período (lib/sale-origin.ts): si los anuncios dejaron plata, qué vende cada lado, por dónde
// entró cada venta y qué lado trae mejores clientes.
type Tab='vende'|'ventas'|'clientes';
const TABS:Array<[Tab,string]>=[['vende','Qué te vende'],['ventas','Cada venta'],['clientes','Mejores clientes']];
const read=async(query:string,signal?:AbortSignal)=>{const response=await fetch(`/api/insights/arrivals?${query}`,{cache:'no-store',signal});if(!response.ok)throw new Error();return await response.json() as SaleOriginView;};

export default function SaleOrigin({query,period,money,canManage,onNavigate}:{query:string;period:string;money:(value:number)=>string;canManage:boolean;onNavigate:(section:string)=>void}) {
  const profit=useSeesProfit(),[picked,setTab]=useState<Tab>('vende'),tab:Tab=profit?picked:'ventas',[file,setFile]=useState<'idle'|'busy'|'error'>('idle');
  const [loaded,setLoaded]=useState<{query:string;report:SaleOriginView|null}|null>(null);
  const load=useCallback((signal?:AbortSignal)=>read(query,signal).then(report=>setLoaded({query,report})).catch(()=>{if(!signal?.aborted)setLoaded({query,report:null});}),[query]);
  useEffect(()=>{const controller=new AbortController();void load(controller.signal);return ()=>controller.abort();},[load]);
  const current=loaded?.query===query?loaded:null,report=current?.report;

  async function download() {
    setFile('busy');
    try {
      const language=panelLanguage(),[say,all]=await Promise.all([sayIn(language),read(`${query}&all=1`)]);
      const url=URL.createObjectURL(new Blob([xlsxBook(arrivalBook(all,say))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');
      link.href=url;link.download=fileNameIn('rentia-por-donde-llegaron.xlsx',language,say);document.body.append(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setFile('idle');
    } catch {setFile('error');}
  }

  return <>
    <div className="p-head"><div><div className="p-eyebrow">{tab==='clientes'?'Últimos 12 meses':period}</div><h1>Por dónde llegaron</h1><p>{profit?'Qué te trajo cada venta y cuánta plata te dejó, contado desde tu tienda y no desde lo que dice cada plataforma.':'Qué te trajo cada venta, contado desde tu tienda y no desde lo que dice cada plataforma.'}</p></div>
      {profit&&tab!=='clientes'&&report&&report.total>0&&<div className="p-actions"><button type="button" className="p-btn" disabled={file==='busy'} onClick={()=>void download()}><Download className="p-i" aria-hidden="true"/><span>{file==='busy'?'Preparando…':'Descargar Excel'}</span></button></div>}</div>
    {file==='error'&&<p className="p-sub p-warnLine" role="alert">No pudimos armar el Excel. Intentá de nuevo.</p>}
    {profit&&<div className="p-lle-gap"><div className="p-tabs p-lle-tabs" role="tablist" aria-label="Qué ver" style={{display:'inline-flex'}}>{TABS.map(([key,label])=><button key={key} type="button" role="tab" aria-selected={tab===key} className={tab===key?'p-on':''} onClick={()=>setTab(key)}>{label}</button>)}</div></div>}
    {tab==='clientes'?<CustomerOrigin money={money} canManage={canManage} onNavigate={onNavigate} onSaved={()=>void load()}/>
      :!current?<div className="p-empty">Buscando por dónde llegó cada venta…</div>
      :!report?<div className="p-notice p-warning" role="alert"><div><b>No pudimos buscar por dónde llegaron tus ventas</b><p>Probá de nuevo en un momento.</p></div><button type="button" className="p-btn p-small" onClick={()=>{setLoaded(null);void load();}}>Reintentar</button></div>
      :tab==='vende'?<ArrivalSells key={query} report={report} query={query} money={money} canManage={canManage} onNavigate={onNavigate} onReload={()=>void load()}/>
      :<ArrivalList key={query} report={report} money={money}/>}
  </>;
}
