'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { USD_RATE_KINDS, usdRateLabels, type UsdRateKind } from '../../lib/ad-currency';
import { metaAccountGroups, spendRecency, type MetaAccountRow } from '../../lib/counted-ads';
import { argentinaDay } from '../../lib/local-date';
import { PgTip } from './ad-breakeven';
import '../../app/panel/area-publicidad.css';

// Integraciones · Meta: a la vista, la cuenta principal (la que se ve en Publicidad). Las demás se despliegan: las tildadas
// suman su gasto y las que no tienen gasto quedan escondidas. Abajo, con qué dólar se pasan a pesos.
type SpendData={storeCurrency:string;usdRate:UsdRateKind;accounts:MetaAccountRow[]};
const currencyName=(currency:string)=>({ARS:'Pesos',USD:'Dólares'} as Record<string,string>)[currency.toUpperCase()]||currency||'Moneda no informada';
const monthName=(day:string)=>new Intl.DateTimeFormat('es-AR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${day.slice(0,7)}-01T12:00:00Z`));
const amount=(value:number,currency:string)=>{try{return new Intl.NumberFormat('es-AR',{style:'currency',currency:currency||'ARS',maximumFractionDigits:0}).format(value);}catch{return Math.round(value).toLocaleString('es-AR');}};
const rateHelp:Record<UsdRateKind,string>={tarjeta:'El dólar oficial de ese día más la percepción del 30 % que se cobra al pagar con tarjeta en el exterior.',oficial:'El dólar oficial de venta de ese día.',mep:'El dólar MEP (bolsa) de ese día.'};

function spendText(account:MetaAccountRow,today:string) {
  const recency=spendRecency(account.firstSpend,account.lastSpend,today),on=account.selected||account.included;
  if(recency.kind==='active')return `con gasto desde ${monthName(recency.since)}`;
  if(recency.kind==='recent')return `último gasto hace ${recency.days} días`;
  if(recency.kind!=='none')return `con gasto hasta ${monthName(recency.until)}`;
  if(account.hasSpend)return on?'estamos trayendo su gasto':'tuvo gasto y no la estás sumando';
  return account.hasSpend===false?'sin gasto':'gasto sin consultar';
}

export default function MetaAccounts({canManage,onChanged}:{canManage:boolean;onChanged:()=>void}) {
  const [data,setData]=useState<SpendData|null>(null),[busy,setBusy]=useState<string|null>(null),[message,setMessage]=useState(''),[more,setMore]=useState(false),[open,setOpen]=useState(false);
  const load=useCallback(()=>fetch('/api/ads/spend',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<SpendData>:null).then(result=>{if(result)setData(result);}).catch(()=>undefined),[]);
  useEffect(()=>{void load();},[load]);
  async function save(url:string,body:Record<string,unknown>,key:string,done:string) {
    setBusy(key);setMessage('');
    try {
      const response=await fetch(url,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      const result=await response.json().catch(()=>({})) as {error?:string;syncError?:string};
      if(!response.ok)setMessage(result.error==='too_many_accounts'?'Podés sumar hasta 5 cuentas además de la principal.':response.status===429?'Ya actualizamos hace un momento. Probá de nuevo en unos minutos.':response.status===403?'No tenés permiso para cambiar esto.':response.status===502&&result.error?result.error:'No pudimos guardar el cambio. Probá de nuevo.');
      else setMessage(result.syncError?'Guardado. Meta no contestó recién: traemos el gasto de esa cuenta en la próxima actualización.':done);
      await load();onChanged();
    } catch {setMessage('No pudimos guardar el cambio. Probá de nuevo.');}
    finally {setBusy(null);}
  }
  if(!data||!data.accounts.length)return null;
  const today=argentinaDay(new Date().toISOString()),store=data.storeCurrency.toUpperCase(),{main,rest}=metaAccountGroups(data.accounts);
  const lead=main.find(account=>account.selected),others=main.filter(account=>account!==lead),hiddenCount=others.length+rest.length,adding=others.filter(account=>account.included).length,shown=open||!lead;
  const isForeign=(account:MetaAccountRow)=>(account.selected||account.included)&&account.currency.toUpperCase()!==store,foreign=lead&&isForeign(lead)||shown&&others.some(isForeign),blocked=!canManage||busy!==null;
  const row=(account:MetaAccountRow)=>{const on=account.selected||account.included,id=account.external_account_id;return <li key={id} className={on?'is-on':undefined}>
    <button type="button" role="checkbox" aria-checked={on} className={`p-pg-acc ${on?'p-pg-on':''}`} disabled={account.selected||blocked} onClick={()=>void save('/api/ads/spend',{action:'include',accountId:id,included:!account.included},id,account.included?'Listo: Rentia ya no suma esa cuenta.':'Listo: Rentia ya suma esa cuenta.')}>
      <span className="p-pg-check">{on&&<Check aria-hidden="true"/>}</span>
      <span className="p-in-acc"><b>{account.name}{account.selected&&data.accounts.length>1&&<em>Principal</em>}</b><small><span>{currencyName(account.currency)}</span><span>{spendText(account,today)}</span></small></span>
      <span className="p-pg-accRight">{busy===id?<small>Guardando…</small>:account.recentSpend>0?<><b className="p-mono">{amount(account.recentSpend,account.currency)}</b><small>últimos 30 días</small></>:null}</span>
    </button>
    {account.included&&!account.selected&&canManage&&<button type="button" className="p-in-main" disabled={blocked} onClick={()=>void save('/api/integrations/meta/accounts',{accountId:id,keepPrevious:true},id,`Listo: en Publicidad vas a ver «${account.name}».`)}>Usar como principal</button>}
  </li>;};
  return <div className="p-in-accounts">
    {lead&&<div className="p-pg-acc p-pg-on p-in-lead"><span className="p-in-acc"><b>{lead.name}{data.accounts.length>1&&<em>Principal</em>}</b><small><span>{currencyName(lead.currency)}</span><span>{spendText(lead,today)}</span></small></span>
      <span className="p-pg-accRight">{lead.recentSpend>0&&<><b className="p-mono">{amount(lead.recentSpend,lead.currency)}</b><small>últimos 30 días</small></>}</span></div>}
    {lead&&hiddenCount>0&&<div className="p-in-unfold"><button type="button" className="p-in-rest" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{open?'Ocultar las otras cuentas':hiddenCount===1?'Ver la otra cuenta':`Ver las otras ${hiddenCount} cuentas`}<ChevronDown className="p-i" aria-hidden="true"/></button>{!open&&adding>0&&<span>{adding===1?'1 más también suma su gasto':`${adding} más también suman su gasto`}</span>}</div>}
    {shown&&data.accounts.length>1&&<p>Tildá las cuentas con las que pagás los anuncios de esta tienda: Rentia suma el gasto de todas. La principal es la que ves en Publicidad.</p>}
    {shown&&<ul>{others.map(row)}{more&&rest.map(row)}</ul>}
    {shown&&rest.length>0&&<button type="button" className="p-in-rest" aria-expanded={more} onClick={()=>setMore(value=>!value)}>{more?'Ver menos':rest.every(account=>account.hasSpend===false)?rest.length===1?'Ver 1 cuenta sin gasto':`Ver ${rest.length} cuentas sin gasto`:rest.length===1?'Ver 1 cuenta más':`Ver ${rest.length} cuentas más`}<ChevronDown className="p-i" aria-hidden="true"/></button>}
    {foreign&&<div className="p-pg-rate"><span className="p-pg-sub">¿Con qué dólar te cobra Meta?</span>
      <div className="p-seg">{USD_RATE_KINDS.map(kind=><button key={kind} type="button" className={data.usdRate===kind?'p-on':''} disabled={blocked} onClick={()=>void save('/api/ads/spend',{action:'usd-rate',usdRate:kind},kind,'Listo: recalculamos la publicidad con ese dólar.')}>{usdRateLabels[kind]}</button>)}</div>
      <PgTip label={<span className="p-pg-sub">De dónde sale</span>} title={usdRateLabels[data.usdRate]}>{rateHelp[data.usdRate]} Pasamos cada día a pesos con el dólar de ese mismo día, no con el de hoy.</PgTip>
    </div>}
    {message&&<p className="p-in-msg" aria-live="polite">{message}</p>}
  </div>;
}
