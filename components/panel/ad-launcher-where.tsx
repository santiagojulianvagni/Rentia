'use client';

import { useState } from 'react';
import { AGES, COUNTRIES, openAudience, salesToCover, type CampaignOptions, type Gender, type NewCampaign } from '../../lib/ad-campaign';
import { LIMITS, type LaunchOptions } from '../../lib/ad-launch';
import { dateTimeLabel } from '../../lib/local-date';
import { failureOf, type Failure } from './ad-launcher-api';
import { Refusal } from './ad-launcher-preview';
import RpDate from './rp-date';
import RpSelect from './rp-select';

export type Start={mode:'mine'|'date';day:string;hour:string};
type Money=(value:number)=>string;
export type CampaignSetup={data:CampaignOptions|null;failure:Failure|null};
const HOURS=Array.from({length:24},(_,hour)=>`${String(hour).padStart(2,'0')}:00`);
// El momento elegido, en la hora de la persona.
export const startIso=(start:Start)=>{const time=new Date(`${start.day}T${start.hour}:00`);return start.mode==='date'&&!Number.isNaN(time.getTime())?time.toISOString():'';};
export const setupFailure=(error:unknown):CampaignSetup=>({data:null,failure:failureOf(error)});

function Existing({options,adsets,onAdsets,results,period,money}:{options:LaunchOptions;adsets:string[];onAdsets:(ids:string[])=>void;results:Record<string,number|null>;period:string;money:Money}) {
  const [search,setSearch]=useState('');
  const words=search.trim().toLowerCase(),shown=options.adsets.filter(item=>!words||`${item.campaign} ${item.name}`.toLowerCase().includes(words));
  if(!options.adsets.length)return <p className="p-sub">No encontramos campañas donde sumar un anuncio que lleve a tu tienda. Creá una nueva acá mismo.</p>;
  return <><p className="p-sub p-lz-lead">Podés elegir varias. Usan el público y el presupuesto que ya tienen.</p>
    {options.adsets.length>8&&<span className="p-input p-lz-search"><input type="search" aria-label="Buscar campaña" placeholder="Buscar campaña" value={search} onChange={event=>setSearch(event.target.value)}/></span>}
    <ul className="p-lz-sets">{shown.map(item=>{const on=adsets.includes(item.id),profit=results[item.campaignId];return <li key={item.id}><label><input type="checkbox" checked={on} disabled={!on&&adsets.length>=LIMITS.adsets} onChange={()=>onAdsets(on?adsets.filter(id=>id!==item.id):[...adsets,item.id])}/>
      <span><b>{item.campaign}</b><small className="p-sub"><span>{item.name}</span>{item.dailyBudget?<> · <span>{money(item.dailyBudget)} por día</span></>:null}{!item.active&&<> · <span className="p-warnText">Pausado</span></>}</small></span>
      {profit!==undefined&&profit!==null&&<strong className={profit<0?'p-neg':'p-pos'}><small>{profit<0?'Pierde':'Deja'}</small> {money(Math.abs(profit))}</strong>}</label></li>;})}</ul>
    {!shown.length&&<p className="p-sub">No hay campañas con ese nombre.</p>}
    {Object.keys(results).length>0&&<small className="p-sub"><span>Ganancia estimada de toda la campaña en el período elegido arriba:</span> <span>{period}</span></small>}
    {options.hidden>0&&<small className="p-sub p-lz-lead">Conjuntos que no mostramos porque no aceptan un anuncio común: {options.hidden}.</small>}
  </>;
}

function Fresh({campaign,onCampaign,setup,onRetry,money,perSale}:{campaign:NewCampaign;onCampaign:(values:Partial<NewCampaign>)=>void;setup:CampaignSetup;onRetry:()=>void;money:Money;perSale:number|null}) {
  if(setup.failure)return <><Refusal failure={setup.failure}/><button type="button" className="p-btn p-small" onClick={onRetry}>Probar de nuevo</button></>;
  if(!setup.data)return <p className="p-sub" role="status">Preparando tu campaña…</p>;
  const {pixels,minimum}=setup.data;
  if(!pixels.length)return <div className="p-note p-warn p-lz-fail"><b>Tu cuenta de Meta no tiene un píxel que mida las ventas.</b><small>Sin eso, Meta no sabe a quién mostrarle tus anuncios para que compren. Conectalo desde tu tienda y volvé, o usá una campaña que ya tengas.</small></div>;
  const needed=salesToCover(campaign.dailyBudget,perSale),low=minimum!==null&&campaign.dailyBudget<minimum,floor=Math.max(1,Math.ceil(minimum||0)),size=10**Math.max(0,Math.floor(Math.log10(Math.max(floor,campaign.dailyBudget,10)))-1);
  const from=Math.ceil(floor/size)*size,to=Math.max(floor*20,size*60);
  const pixel=pixels.find(item=>item.id===campaign.pixelId),open=openAudience(campaign);
  return <>
    <label className="p-field"><span className="p-fieldLabel">Nombre de la campaña</span><span className="p-input"><input value={campaign.name} maxLength={LIMITS.name} onChange={event=>onCampaign({name:event.target.value})}/></span></label>
    <div className="p-field"><label className="p-fieldLabel" htmlFor="p-lz-budget">Presupuesto por día</label>
      <div className="p-lz-budget"><span className="p-input"><input id="p-lz-budget" type="number" inputMode="decimal" min={floor} value={campaign.dailyBudget||''} onChange={event=>onCampaign({dailyBudget:Math.max(0,Number(event.target.value)||0)})}/></span><strong>{money(campaign.dailyBudget)}</strong></div>
      <input type="range" className="p-lz-range" aria-label="Presupuesto por día" min={from} max={to} step={size} value={campaign.dailyBudget} style={{'--fill':`${Math.min(100,Math.max(0,(campaign.dailyBudget-from)/(to-from)*100))}%`} as React.CSSProperties} onChange={event=>onCampaign({dailyBudget:Number(event.target.value)})}/>
      {low?<small className="p-neg" role="alert">{`Meta pide al menos ${money(minimum!)} por día.`}</small>:<small className="p-sub">{needed?`Para no perder plata tenés que vender al menos ${needed} por día. `:''}{`En un mes son hasta ${money(campaign.dailyBudget*30)}.`}</small>}</div>
    <dl className="p-lz-facts p-lz-setup"><div><dt>Qué busca</dt><dd>Ventas en tu tienda</dd></div><div><dt>Dónde se ve</dt><dd>Facebook, Instagram y todo Meta</dd></div>
      {pixels.length===1&&<div><dt>Mide las ventas con</dt><dd translate="no">{pixels[0].name}</dd></div>}</dl>
    {pixels.length>1&&<div className="p-field"><span className="p-fieldLabel">Con qué píxel se miden las ventas</span><span className="p-input"><RpSelect value={campaign.pixelId} aria-label="Con qué píxel se miden las ventas" onChange={event=>onCampaign({pixelId:event.target.value})}>{pixels.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</RpSelect></span></div>}
    {pixel&&!pixel.lastFired&&<small className="p-warnText">Ese píxel todavía no registró nada. Fijate que esté conectado con tu tienda.</small>}
    <div className="p-lz-audience">
      <div className="p-field"><span className="p-fieldLabel">País</span><span className="p-input"><RpSelect value={campaign.country} aria-label="País" onChange={event=>onCampaign({country:event.target.value})}>{COUNTRIES.map(([code,name])=><option key={code} value={code}>{name}</option>)}</RpSelect></span></div>
      <div className="p-field"><span className="p-fieldLabel">A quién</span><span className="p-input"><RpSelect value={campaign.gender} aria-label="A quién" onChange={event=>onCampaign({gender:event.target.value as Gender})}><option value="all">Todos</option><option value="women">Mujeres</option><option value="men">Hombres</option></RpSelect></span></div>
      <div className="p-field"><span className="p-fieldLabel">Desde</span><span className="p-input"><RpSelect value={String(campaign.ageMin)} aria-label="Edad desde" onChange={event=>{const ageMin=Number(event.target.value);onCampaign({ageMin,ageMax:Math.max(ageMin,campaign.ageMax)});}}>{AGES.map(age=><option key={age} value={String(age)}>{`${age} años`}</option>)}</RpSelect></span></div>
      <div className="p-field"><span className="p-fieldLabel">Hasta</span><span className="p-input"><RpSelect value={String(campaign.ageMax)} aria-label="Edad hasta" onChange={event=>{const ageMax=Number(event.target.value);onCampaign({ageMax,ageMin:Math.min(ageMax,campaign.ageMin)});}}>{AGES.map(age=><option key={age} value={String(age)}>{age===65?'65 o más':`${age} años`}</option>)}</RpSelect></span></div>
    </div>
    <small className="p-sub">{open?'Público abierto: Meta busca solo a quién le interesa. Es lo que mejor funciona para empezar.':'Meta lo va a mostrar solo a esas personas. Con un público más chico, suele salir más caro.'}</small>
  </>;
}

// Paso 3: en qué campañas salen (las que ya tiene o una nueva) y cuándo empiezan.
export default function AdLauncherWhere({options,where,onWhere,adsets,onAdsets,results,period,money,accountMoney,campaign,onCampaign,setup,onRetry,perSale,start,onStart,today}:{
  options:LaunchOptions;where:'mine'|'new';onWhere:(value:'mine'|'new')=>void;adsets:string[];onAdsets:(ids:string[])=>void;results:Record<string,number|null>;period:string;money:Money;accountMoney:Money;
  campaign:NewCampaign;onCampaign:(values:Partial<NewCampaign>)=>void;setup:CampaignSetup;onRetry:()=>void;perSale:number|null;start:Start;onStart:(values:Partial<Start>)=>void;today:string;
}) {
  const at=startIso(start),fresh=where==='new';
  return <div className="p-lz-grid"><div className="p-lz-col"><section className="p-card p-reveal">
    <div className="p-lz-previewHead"><h3>¿Dónde salen?</h3><div className="p-seg" role="group" aria-label="En qué campañas">{([['mine','Campañas que ya tengo'],['new','Campaña nueva']] as const).map(([value,label])=><button key={value} type="button" aria-pressed={where===value} className={where===value?'p-on':''} onClick={()=>onWhere(value)}>{label}</button>)}</div></div>
    {fresh?<Fresh campaign={campaign} onCampaign={onCampaign} setup={setup} onRetry={onRetry} money={accountMoney} perSale={perSale}/>:<Existing options={options} adsets={adsets} onAdsets={onAdsets} results={results} period={period} money={money}/>}
  </section></div>
  <div className="p-lz-col p-lz-side"><section className="p-card p-reveal"><h3>¿Cuándo empiezan?</h3>
    <ul className="p-lz-sets p-lz-when">
      <li><label><input type="radio" name="p-lz-when" checked={start.mode==='mine'} onChange={()=>onStart({mode:'mine'})}/><span><b>{fresh?'La activo yo':'Los activo yo'}</b><small className="p-sub">{fresh?'Queda pausada, sin gastar.':'Quedan pausados, sin gastar.'}</small></span></label></li>
      <li><label><input type="radio" name="p-lz-when" checked={start.mode==='date'} onChange={()=>onStart({mode:'date'})}/><span><b>Un día y hora</b><small className="p-sub">{start.mode==='date'&&at?`Empiezan solos el ${dateTimeLabel(at)}`:'Empiezan solos, sin que tengas que entrar.'}</small></span></label></li>
    </ul>
    {start.mode==='date'&&<><div className="p-lz-day"><span className="p-input"><RpDate value={start.day} min={today} aria-label="Día en que empiezan" onChange={event=>onStart({day:event.target.value})}/></span><span className="p-input"><RpSelect value={start.hour} aria-label="Hora en que empiezan" onChange={event=>onStart({hour:event.target.value})}>{HOURS.map(hour=><option key={hour} value={hour}>{hour}</option>)}</RpSelect></span></div>
      <small className="p-sub">Meta los revisa antes, así que conviene dejar varias horas. Los podés pausar cuando quieras.</small></>}
  </section></div></div>;
}
