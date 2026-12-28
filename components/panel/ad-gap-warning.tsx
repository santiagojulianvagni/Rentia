'use client';

import { useCallback, useEffect, useState } from 'react';
import { CircleCheck, RotateCcw, TriangleAlert } from 'lucide-react';
import { ManualAdForm, useAdSpendChange, useManualAds } from './manual-ad-spend';
import '../../app/panel/area-publicidad.css';

// Aviso del Estado de resultados: un mes con ventas y publicidad en $ 0, cuando en otros meses la
// publicidad pasó el 10 % de lo vendido. Casi siempre es una cuenta de Meta que Rentia no está sumando.
export type AdGaps={flagged:string[];reviewed:string[];reference:Array<{month:string;share:number}>;metaAccounts:number;months?:Array<{month:string;revenue:number}>};

export function useAdGaps(enabled:boolean) {
  const [gaps,setGaps]=useState<AdGaps|null>(null);
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    if(!enabled)return;
    const controller=new AbortController();
    fetch('/api/ads/spend',{cache:'no-store',signal:controller.signal}).then(response=>response.ok?response.json():null).then((data:{accounts?:unknown[];gaps?:Omit<AdGaps,'metaAccounts'>}|null)=>{
      if(data?.gaps)setGaps({flagged:data.gaps.flagged,reviewed:data.gaps.reviewed,reference:data.gaps.reference,months:data.gaps.months,metaAccounts:data.accounts?.length||0});
    }).catch(()=>undefined);
    return ()=>controller.abort();
  },[enabled,version]);
  const reload=useCallback(()=>setVersion(value=>value+1),[]);
  // Un monto cargado a mano puede completar un mes marcado: se vuelve a preguntar.
  useAdSpendChange(reload);
  return {gaps,reload};
}

const monthName=(month:string,withYear:boolean,locale='es-AR')=>new Intl.DateTimeFormat(locale,withYear?{month:'long',year:'numeric',timeZone:'UTC'}:{month:'long',timeZone:'UTC'}).format(new Date(`${month}-01T12:00:00Z`));
const notThisYear=(month:string)=>month.slice(0,4)!==new Date().toISOString().slice(0,4);
const join=(items:string[])=>items.length>1?`${items.slice(0,-1).join(', ')} y ${items.at(-1)}`:items[0]||'';
// «diciembre de 2025, agosto y octubre»: el año solo cuando no es el actual.
export const adMonthNames=(months:string[],locale='es-AR')=>new Intl.ListFormat(locale).format([...months].sort().map(month=>monthName(month,notThisYear(month),locale)));
const share=(value:number)=>`${Math.round(value*100)} %`;

async function review(months:string[],value:boolean) {
  const response=await fetch('/api/ads/spend',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({action:'no-ads',months,value})});
  if(!response.ok)throw new Error(response.status===403?'forbidden':'failed');
}

// missing: meses a la vista (el elegido y el anterior) con ventas y publicidad en $ 0 que el servidor marcó.
export function AdGapAlert({missing,reviewed=[],revenue,gaps,money,onChanged}:{missing:string[];reviewed?:string[];revenue:number;gaps:AdGaps;money:(value:number)=>string;onChanged:()=>void}) {
  const [done,setDone]=useState<string[]|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [manual,setManual]=useState(false);
  const manualData=useManualAds(manual);
  async function mark(months:string[],value:boolean) {
    setBusy(true);setError('');
    try {await review(months,value);setDone(value?months:null);onChanged();}
    catch(reason){setError(reason instanceof Error&&reason.message==='forbidden'?'No tenés permiso para cambiar esto. Pedíselo al dueño de la tienda.':'No pudimos guardarlo. Probá de nuevo en unos minutos.');}
    finally {setBusy(false);}
  }
  if(done)return <div className="p-pg-alert p-pg-ok" role="status"><CircleCheck aria-hidden="true"/><div>
    <b>Listo: no te lo volvemos a marcar</b>
    <p>Dejamos {join(done.map(month=>monthName(month,false)))} con publicidad en $ 0 porque nos dijiste que no hiciste.</p>
    <button type="button" className="p-btn p-small" disabled={busy} onClick={()=>void mark(done,false)}><RotateCcw className="p-i" aria-hidden="true"/>Volver a ver el aviso</button>
  </div></div>;
  if(!missing.length)return reviewed.length?<ReviewedAdMonths months={reviewed} onChanged={onChanged}/>:null;
  const refs=gaps.reference.slice(0,2);
  const names=adMonthNames(missing),lastMissing=[...missing].sort().at(-1)!;
  const refNames=join([...refs].reverse().map(row=>monthName(row.month,notThisYear(row.month))));
  const shares=refs.map(row=>row.share),low=Math.min(...shares),high=Math.max(...shares);
  return <div className="p-pg-alert" role="alert"><TriangleAlert aria-hidden="true"/><div>
    <b>En {names} no figura publicidad, y seguramente falta</b>
    <p>Vendiste {money(revenue)} en {monthName(lastMissing,notThisYear(lastMissing))} y la publicidad está en $ 0. En {refNames} la publicidad fue {refs.length>1&&Math.round(low*100)!==Math.round(high*100)?`entre el ${share(low)} y el ${share(high)}`:`el ${share(high)}`} de lo que vendiste. Lo más probable es que {missing.length>1?'esos meses hayas':'ese mes hayas'} pagado con otra cuenta de Meta que hoy no está sumando Rentia. Mientras tanto, el resultado se ve mucho mejor de lo que fue.</p>
    <div className="p-pg-actions">
      <a className="p-btn p-primary p-small" href="/panel?section=integraciones">{gaps.metaAccounts>1?'Sumar la otra cuenta de Meta':'Revisar mis cuentas de Meta'}</a>
      <button type="button" className={`p-btn p-small ${manual?'p-on':''}`} aria-expanded={manual} onClick={()=>setManual(value=>!value)}>Cargar la publicidad a mano</button>
      <button type="button" className="p-btn p-ghost p-small" disabled={busy} onClick={()=>void mark(missing,true)}>{missing.length>1?'Esos meses no hice publicidad':'Ese mes no hice publicidad'}</button>
    </div>
    {manual&&(manualData.data?<div className="p-pg-alertForm"><ManualAdForm today={manualData.data.today} initial={{month:missing[missing.length-1]}} connected={manualData.data.connected} money={money} onSaved={()=>{setManual(false);onChanged();}} onCancel={()=>setManual(false)}/></div>:manualData.failed?<p role="status" style={{margin:'8px 0 0'}}>No pudimos abrir el formulario. Probá de nuevo en unos minutos.</p>:null)}
    {error&&<p role="status" style={{margin:'8px 0 0'}}>{error}</p>}
  </div></div>;
}

// Meses ya confirmados sin publicidad: una línea para poder deshacerlo.
export function ReviewedAdMonths({months,onChanged}:{months:string[];onChanged:()=>void}) {
  const [busy,setBusy]=useState(false);
  if(!months.length)return null;
  return <p className="p-pg-sub" style={{margin:'0 0 12px'}}>Nos dijiste que en {join(months.map(month=>monthName(month,false)))} no hiciste publicidad. <button type="button" className="p-linkBtn" disabled={busy} onClick={()=>{setBusy(true);void review(months,false).then(onChanged).catch(()=>undefined).finally(()=>setBusy(false));}}>Volver a ver el aviso</button></p>;
}
