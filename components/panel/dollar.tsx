'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, RefreshCw } from 'lucide-react';
import { activeOn, type StoredRule } from '../../lib/cost-rules';
import { dollarProducts, salesInDollars, type DollarLoad } from '../../lib/dollar-use';
import { adjustedRate } from '../../lib/exchange-rates';
import type { StockLink } from '../../lib/inventory-plan';
import { argentinaDay } from '../../lib/local-date';
import type { UsdRateKind } from '../../lib/ad-currency';
import type { ProductCostRow } from '../product-costs';
import DollarCalculator from './dollar-calculator';
import DollarForm from './dollar-form';
import DollarHistory from './dollar-history';
import { DollarRise, DollarUses, SalesCompared } from './dollar-impact';
import { dayText, daysBefore, percentText, pesos, rateNames, type DollarData, type History } from './dollar-shared';
import '../../app/panel/area-dolar.css';

// Cotización dólar: a cuánto toma Rentia el dólar, en qué se usa y cuánto cambia la ganancia si se mueve.
type Day={date:string;storeRevenue:number;externalRevenue:number;profit:number};
export type DollarProps={canManage:boolean;costRows:ProductCostRow[];sold:Map<number,number>;links:StockLink[];rules:StoredRule[];ads:{pesos:number;kind:UsdRateKind}|null;billing:'mercadopago'|'shopify'|null;timeline:Day[]|null;period:string;onChanged:()=>Promise<unknown>;onNavigate:(section:string)=>void};

const moment=(value:string)=>{const day=argentinaDay(value),time=new Date(value).toLocaleTimeString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});return {day,time};};

export default function Dollar({canManage,costRows,sold,links,rules,ads,billing,timeline,period,onChanged,onNavigate}:DollarProps) {
  const [data,setData]=useState<DollarData|null>(null),[history,setHistory]=useState<{type:string}&History|null>(null),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false),[editing,setEditing]=useState(false),[saved,setSaved]=useState('');
  const load=useCallback(async()=>{
    const response=await fetch('/api/finance/exchange-rate',{cache:'no-store'});
    if(!response.ok)throw new Error('load');
    const next=await response.json() as DollarData;setData(next);setFailed(false);
    return next;
  },[]);
  useEffect(()=>{void Promise.resolve().then(load).catch(()=>setFailed(true));},[load]);
  const live=data?.live,rateType=live?.rateType;
  // Con el dólar manual se muestra la historia del oficial, como referencia.
  const chartType=!rateType||rateType==='manual'?'official':rateType;
  useEffect(()=>{
    if(!rateType)return;
    let gone=false;
    fetch(`/api/finance/exchange-history?type=${chartType}`).then(response=>response.ok?response.json():null).then((result:{history:History['points'];late:boolean}|null)=>{if(!gone)setHistory({type:chartType,points:result?.history||[],late:Boolean(result?.late)});}).catch(()=>{if(!gone)setHistory({type:chartType,points:[],late:false});});
    return()=>{gone=true;};
  },[rateType,chartType]);
  const today=argentinaDay(new Date().toISOString()),points=history?.type===chartType?history.points:null;
  const adsPesos=ads?.pesos||0;
  const load30=useMemo<DollarLoad>(()=>({products:dollarProducts(costRows,sold,links),expensesUsd:rules.filter(rule=>rule.amount_usd&&activeOn(rule,today)).reduce((sum,rule)=>sum+Number(rule.amount_usd),0),adsPesos}),[costRows,sold,links,rules,today,adsPesos]);
  const compared=useMemo(()=>timeline&&points?.length&&data?.currency==='ARS'&&live?.effectiveRate&&live.rateType!=='manual'?salesInDollars(timeline,points,live.adjustmentPercent,live.effectiveRate):null,[timeline,points,live,data?.currency]);
  const refresh=async()=>{setBusy(true);setSaved('');try{await load();await onChanged();}catch{setFailed(true);}finally{setBusy(false);}};

  const head=<div className="p-head"><div><div className="p-eyebrow">CONVERSIÓN DE MONEDA</div><h1>Cotización <em>del dólar</em></h1><p>El dólar que usa Rentia para pasar de pesos a dólares, y al revés.</p></div>
    <div className="p-actions"><button type="button" className={`p-btn ${busy?'p-spin':''}`} disabled={busy||!data} onClick={()=>void refresh()}><RefreshCw className="p-i" aria-hidden="true"/>{busy?'Actualizando…':'Actualizar'}</button></div></div>;
  if(!data||!live)return <section className="p-du">{head}<div className="p-card p-empty">{failed?<><span>No pudimos leer la cotización.</span> <button type="button" className="p-linkBtn" onClick={()=>void refresh()}>Probar de nuevo</button></>:'Buscando la cotización…'}</div></section>;

  const updated=live.updatedAt?moment(live.updatedAt):null,old=live.status==='fallback'||live.status==='cached';
  const current=live.rateType==='manual'?null:live.quotes[live.rateType]?.sell??live.baseRate;
  const moves=points?.length&&current?[{label:'7 días',days:7},{label:'30 días',days:30},{label:'1 año',days:365}].map(({label,days})=>{const target=daysBefore(today,days),before=[...points].reverse().find(point=>point.date<=target&&point.date>=daysBefore(target,7));return {label,before:adjustedRate(before?.sell??null,live.adjustmentPercent),change:before?(current/before.sell-1)*100:null};}):[];
  return <section className="p-du">
    {head}
    {saved&&<p className="p-ec-saved" role="status">{saved}</p>}
    {failed&&<p className="p-ec-error" role="alert">No pudimos actualizar. Seguís viendo el último precio.</p>}
    <div className="p-du-top">
      <section className="p-card p-du-now">
        <header><div><h2>Rentia usa</h2><p>{rateNames[live.rateType]}</p></div>{canManage&&!editing&&<button type="button" className="p-btn p-small" onClick={()=>{setSaved('');setEditing(true);}}><Pencil className="p-i" aria-hidden="true"/>Cambiar</button>}</header>
        <b className="p-mono p-du-big">{pesos(live.effectiveRate)}</b>
        <small>{updated&&<span>{live.rateType==='manual'?`Lo pusiste el ${dayText(updated.day,true)}`:updated.day===today?`Actualizado hoy a las ${updated.time}`:`Precio del ${dayText(updated.day)}`}</span>}{live.adjustmentPercent!==0&&live.baseRate&&<span>{`${pesos(live.baseRate)} ${live.adjustmentPercent>0?'más':'menos'} ${percentText(Math.abs(live.adjustmentPercent))}`}</span>}</small>
        {old&&<p className="p-du-warn">No pudimos leer el precio de hoy: usamos el último que tenemos.</p>}
        {!live.effectiveRate&&<p className="p-du-warn">Hoy no hay cotización. Probá en un rato o escribí el valor vos.</p>}
        {moves.length>0&&<ul className="p-du-moves">{moves.map(({label,before,change})=><li key={label}><small>{`Hace ${label}`}</small><b className="p-mono">{pesos(before)}</b>{change!==null&&<span>{Math.abs(change)<.05?'Igual':change>0?`Subió ${percentText(change)}`:`Bajó ${percentText(-change)}`}</span>}</li>)}</ul>}
      </section>
      <DollarCalculator rate={live.effectiveRate}/>
    </div>
    {editing&&<DollarForm data={data} load={load30} onClose={()=>setEditing(false)} onSaved={async()=>{await load();await onChanged();setEditing(false);setSaved('Listo, Rentia ya usa ese dólar.');}}/>}
    <DollarUses data={data} load={load30} ads={ads} billing={billing} onNavigate={onNavigate}/>
    {live.effectiveRate&&<DollarRise key={live.effectiveRate} load={load30} rate={live.effectiveRate}/>}
    {compared&&<SalesCompared sales={compared} period={period}/>}
    <DollarHistory type={chartType} manual={live.rateType==='manual'} points={points} late={Boolean(history?.late)} now={live.quotes[chartType]?.sell??null} today={today}/>
  </section>;
}
