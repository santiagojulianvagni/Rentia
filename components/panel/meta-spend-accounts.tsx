'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { USD_RATE_KINDS, usdRateLabels, type UsdRateKind } from '../../lib/ad-currency';
import { spendRecency } from '../../lib/counted-ads';
import { argentinaDay } from '../../lib/local-date';
import { PgTip } from './ad-breakeven';
import '../../app/panel/area-publicidad.css';

type Account={external_account_id:string;name:string;currency:string;selected:boolean;included:boolean;recentSpend:number;firstSpend:string|null;lastSpend:string|null;lastMonthSpend?:number};
type SpendData={storeCurrency:string;usdRate:UsdRateKind;accounts:Account[]};

const currencyName=(currency:string)=>({ARS:'Pesos',USD:'Dólares'} as Record<string,string>)[currency.toUpperCase()]||currency||'Moneda no informada';
const monthName=(day:string)=>new Intl.DateTimeFormat('es-AR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${day.slice(0,7)}-01T12:00:00Z`));
const amount=(value:number,currency:string)=>{try{return new Intl.NumberFormat('es-AR',{style:'currency',currency:currency||'ARS',maximumFractionDigits:0}).format(value);}catch{return Math.round(value).toLocaleString('es-AR');}};
const rateHelp:Record<UsdRateKind,string>={tarjeta:'El dólar oficial de ese día más la percepción del 30 % que se cobra al pagar con tarjeta en el exterior.',oficial:'El dólar oficial de venta de ese día.',mep:'El dólar MEP (bolsa) de ese día.'};

function spendRange(account:Account,today:string) {
  const recency=spendRecency(account.firstSpend,account.lastSpend,today);
  if(recency.kind==='none')return 'sin gasto importado';
  if(recency.kind==='active')return `con gasto desde ${monthName(recency.since)}`;
  if(recency.kind==='recent')return `último gasto hace ${recency.days} días`;
  return `con gasto hasta ${monthName(recency.until)}`;
}
const OPEN_KEY='rentia-meta-accounts-open';
const monthOnly=(day:string)=>new Intl.DateTimeFormat('es-AR',{month:'long',timeZone:'UTC'}).format(new Date(`${day.slice(0,7)}-01T12:00:00Z`));

// Integraciones · Meta: qué cuentas suma Rentia (la elegida y las que marques) y con qué dólar se pasan a
// pesos las cuentas en dólares, día por día.
export default function MetaSpendAccounts({canManage,onChanged}:{canManage:boolean;onChanged:()=>void}) {
  const [data,setData]=useState<SpendData|null>(null);
  const [busy,setBusy]=useState<string|null>(null);
  const [message,setMessage]=useState('');
  // La lista se muestra plegada: arriba queda solo el resumen. Recordamos si la abriste (en este navegador).
  // Hasta que llegan los datos no se dibuja nada, así que leerlo acá no cambia lo que mandó el servidor.
  const [open,setOpen]=useState(()=>{try{return typeof window!=='undefined'&&localStorage.getItem(OPEN_KEY)==='1';}catch{return false;}});
  // Un aviso de «Listo» también la deja abierta: al ocultarla se borra el aviso, si no el botón no haría nada.
  const toggle=()=>{const next=!(open||!!message);setOpen(next);if(!next)setMessage('');try{localStorage.setItem(OPEN_KEY,next?'1':'0');}catch{}};
  const load=useCallback(()=>fetch('/api/ads/spend',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<SpendData>:null).then(result=>{if(result)setData(result);}).catch(()=>undefined),[]);
  useEffect(()=>{void load();},[load]);
  async function save(body:Record<string,unknown>,key:string,done:string) {
    setBusy(key);setMessage('');
    try {
      const response=await fetch('/api/ads/spend',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      const result=await response.json().catch(()=>({})) as {error?:string;syncError?:string};
      if(!response.ok){setMessage(result.error==='too_many_accounts'?'Podés sumar hasta 5 cuentas además de la elegida.':response.status===429?'Ya actualizamos hace un momento. Probá de nuevo en unos minutos.':response.status===403?'No tenés permiso para cambiar esto.':'No pudimos guardar el cambio. Probá de nuevo.');return;}
      setMessage(result.syncError?'Guardado. No pudimos traer el gasto de esa cuenta ahora: lo traemos en la próxima actualización de Meta.':done);
      await load();onChanged();
    } catch {setMessage('No pudimos guardar el cambio. Probá de nuevo.');}
    finally {setBusy(null);}
  }
  if(!data||!data.accounts.length)return null;
  const store=data.storeCurrency.toUpperCase();
  const foreign=data.accounts.some(account=>(account.selected||account.included)&&account.currency.toUpperCase()!==store);
  if(data.accounts.length<2&&!foreign)return null;
  const today=argentinaDay(new Date().toISOString());
  const counted=data.accounts.filter(account=>account.selected||account.included);
  const sameCurrency=counted.every(account=>account.currency.toUpperCase()===(counted[0]?.currency||store).toUpperCase());
  const countedSpend=counted.reduce((sum,account)=>sum+(account.recentSpend||0),0);
  // Cada dato va en su propio texto, para que se traduzca entero.
  const summary=[`Suma ${counted.length} de ${data.accounts.length} cuentas`,...(sameCurrency&&countedSpend>0?[`${amount(countedSpend,counted[0]?.currency||store)} en 30 días`]:[]),...(foreign?[usdRateLabels[data.usdRate]]:[])];
  const shown=open||!!message;
  return <div className="p-metaPick" style={{display:'block'}}>
    <button type="button" className="p-pg-fold" aria-expanded={shown} onClick={toggle}>
      <b style={{color:'var(--text)'}}>{data.accounts.length>1?'Cuentas que suma Rentia':'Cuenta en dólares'}</b>
      <small className="p-pg-foldInfo">{summary.map(text=><span key={text}>{text}</span>)}</small>
      <span className="p-pg-foldBtn">{shown?'Ocultar':'Ver cuentas'}<ChevronDown aria-hidden="true" style={{transform:shown?'rotate(180deg)':undefined}}/></span>
    </button>
    {shown&&<>
    {data.accounts.length>1&&<>
      <p className="p-pg-sub" style={{margin:'8px 0 0'}}>Marcá todas las cuentas con las que pagás publicidad de esta tienda. Rentia suma el gasto de todas, mes por mes.</p>
      <div className="p-pg-accounts">{data.accounts.map(account=>{const on=account.selected||account.included;return <button key={account.external_account_id} type="button" role="checkbox" aria-checked={on} className={`p-pg-acc ${on?'p-pg-on':''}`} disabled={account.selected||!canManage||busy!==null} onClick={()=>void save({action:'include',accountId:account.external_account_id,included:!account.included},account.external_account_id,account.included?'Listo: Rentia ya no suma esa cuenta.':'Listo: Rentia ya suma esa cuenta.')}>
        <span className="p-pg-check">{on&&<Check aria-hidden="true"/>}</span><img src="/brands/meta.png" alt=""/>
        <span><b>{account.name}</b><small>{currencyName(account.currency)} · {account.selected?'la que mide Rentia · ':''}{spendRange(account,today)}</small></span>
        <span className="p-pg-accRight">{busy===account.external_account_id?<small>Trayendo el gasto…</small>:account.firstSpend&&(account.recentSpend>0||!account.lastMonthSpend)?<><b className="p-mono">{amount(account.recentSpend,account.currency)}</b><small>últimos 30 días</small></>:account.firstSpend&&account.lastSpend?<><b className="p-mono">{amount(account.lastMonthSpend||0,account.currency)}</b><small>gasto en {monthOnly(account.lastSpend)}</small></>:<small>{on?'Se trae en la próxima actualización':'Todavía sin datos'}</small>}</span>
      </button>;})}</div>
    </>}
    {foreign&&<div className="p-pg-rate">
      <span className="p-pg-sub">¿Con qué dólar te cobra Meta?</span>
      <div className="p-seg">{USD_RATE_KINDS.map(kind=><button key={kind} type="button" className={data.usdRate===kind?'p-on':''} disabled={!canManage||busy!==null} onClick={()=>void save({action:'usd-rate',usdRate:kind},kind,'Listo: recalculamos la publicidad con ese dólar.')}>{usdRateLabels[kind]}</button>)}</div>
      <PgTip label={<span className="p-pg-sub">De dónde sale</span>} title={usdRateLabels[data.usdRate]}>{rateHelp[data.usdRate]} Pasamos cada día a pesos con el dólar de ese mismo día, no con el de hoy.</PgTip>
    </div>}
    </>}
    {message&&<small aria-live="polite" style={{display:'block',marginTop:8}}>{message}</small>}
  </div>;
}
