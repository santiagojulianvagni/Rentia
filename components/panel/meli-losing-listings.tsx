'use client';

import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Bell, ChevronDown, ExternalLink, Info } from 'lucide-react';
import { breakEvenPrice, lowerTry, meliListings, netWithQuote, nextTry, LIMIT_MARGIN, type ListingSource, type ListingState, type PerSale } from '../../lib/meli-listing-profit';
import { feePct, listingTypeShort, otherListingType, SIMULATE_EVENT } from '../../lib/meli-listing-fees';
import { DEFAULT_FREE_SHIPPING_THRESHOLD } from '../../lib/meli-price-calc';
import { argentinaDay } from '../../lib/local-date';
import { openTaxGuide, pctShort, useTaxChange, type TaxSetupView } from './tax-notice';
import '../../app/panel/area-operacion.css';

// Publicaciones de Mercado Libre que te hacen perder plata: una fila por publicación con lo que
// Mercado Libre te cobró de verdad en sus ventas de los últimos 60 días. Al abrir una fila, Rentia
// le pide a Mercado Libre la tarifa de hoy para calcular el precio mínimo sin perder y cuánto
// quedaría como Clásica o Premium. Rentia también consulta las tarifas sola todos los días: si
// Mercado Libre cambia una, se avisa arriba (y por mail a quien prendió "Avisame").
type Channel={provider:string;adSpend?:number};
type Side={price:number;saleFee:number;shipping:number;shippingKnown:boolean;mandatoryFree:boolean};
type Quote={connected:boolean;threshold:number;listing?:{listingType:string};current:Side;proposed:Side};
type Options={state:'loading'|'ready'|'error';message?:string;threshold?:number;today?:number;min?:{price:number;net:number}|null;under?:{price:number;net:number}|null;alt?:{type:string;net:number}|null};
type FeeItem={item:string;type:string|null;typeLabel:string|null;feeRate:number|null;checkedAt:string|null;price:number|null;notify:boolean;change:{from:number;to:number;at:string;perSale:number}|null};
type Fees={all:boolean;checkedAt:string|null;items:FeeItem[]};

const DAY=24*60*60*1000;
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
const pct=(value:number)=>`${(value*100).toFixed(1).replace('.',',')} %`;
const listingUrl=(id:string)=>`https://articulo.mercadolibre.com.ar/${id.slice(0,3)}-${id.slice(3)}`;
const shortDate=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(value));
// "hoy 06:10", "ayer 06:10" o "18 dic 06:10" (hora de Argentina).
function checkedLabel(value:string) {
  const time=new Intl.DateTimeFormat('es-AR',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(value));
  const day=argentinaDay(value),today=argentinaDay(new Date().toISOString()),yesterday=argentinaDay(new Date(Date.now()-DAY).toISOString());
  return `${day===today?'hoy':day===yesterday?'ayer':shortDate(value)} ${time}`;
}
const ERRORS:Record<string,string>={mercadolibre_rate_limit:'Mercado Libre nos pidió esperar un momento. Probá de nuevo en unos segundos.',mercadolibre_resource_unavailable:'Mercado Libre no encontró esta publicación. Puede estar finalizada.',mercadolibre_permission_missing:'Mercado Libre no dio permiso para consultar estas tarifas. Volvé a autorizar la cuenta en Integraciones.'};
function Hint({children}:{children:ReactNode}) { return <span className="p-op-hint" tabIndex={0}><Info aria-hidden="true"/><span role="tooltip">{children}</span></span>; }
function Switch({on,set,disabled,children}:{on:boolean;set:(value:boolean)=>void;disabled?:boolean;children:ReactNode}) { return <label className="p-op-switch" style={disabled?{opacity:.6}:undefined}><input type="checkbox" checked={on} disabled={disabled} onChange={event=>set(event.target.checked)}/><i/>{children}</label>; }

async function quote(item:string,price:number,free:boolean|null,type?:string):Promise<Quote> {
  const params=new URLSearchParams({item,price:String(price)});
  if(free!==null)params.set('free',free?'1':'0');
  if(type)params.set('type',type);
  const response=await fetch(`/api/mercadolibre/price?${params}`,{cache:'no-store'});
  const body=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(ERRORS[body?.error as string]||'No pudimos consultar las tarifas de Mercado Libre. Probá de nuevo en unos minutos.');
  if(!body?.connected)throw new Error('Conectá Mercado Libre para ver la tarifa de hoy.');
  return body as Quote;
}

export default function MeliLosingListings({money}:{money:(value:number)=>string}) {
  const [rows,setRows]=useState<ListingSource[]|null>(null);
  const [adSpend,setAdSpend]=useState(0);
  const [withAds,setWithAds]=useState(true);
  const [withTax,setWithTax]=useState(true);
  const [filter,setFilter]=useState<'todas'|ListingState>('todas');
  const [open,setOpen]=useState<string|null>(null);
  const [options,setOptions]=useState<Record<string,Options>>({});
  const [failed,setFailed]=useState(false);
  const [reload,setReload]=useState(0);
  // Tipo de cada publicación, tarifa de hoy, cambios de tarifa y "Avisame" (guardados en tu cuenta).
  const [fees,setFees]=useState<Fees|null>(null);
  const [notice,setNotice]=useState('');
  // Impuestos de la tienda (los mismos que usa el simulador de abajo y el resto del panel).
  const [taxSetup,setTaxSetup]=useState<TaxSetupView|null>(null);
  useTaxChange(()=>setReload(value=>value+1));
  useEffect(()=>{
    let cancelled=false;
    // Los mismos 60 días que el simulador de precio: hasta ayer, que ya cerró.
    const today=argentinaDay(new Date().toISOString()),base=Date.parse(`${today}T00:00:00Z`),range=`start=${iso(base-60*DAY)}&end=${iso(base-DAY)}`;
    fetch(`/api/products/analytics?${range}`,{cache:'no-store'}).then(response=>response.ok?response.json():Promise.reject(new Error('analytics'))).then((data:{products?:ListingSource[]})=>{if(!cancelled){setRows(data?.products||[]);setFailed(false);}}).catch(()=>{if(!cancelled)setFailed(true);});
    // Publicidad de Mercado Ads del mismo período (solo si está en la moneda de la tienda).
    fetch(`/api/dashboard?${range}`,{cache:'no-store'}).then(response=>response.ok?response.json():null).then((data:{channels?:Channel[];taxSetup?:TaxSetupView}|null)=>{if(!cancelled){setAdSpend(Math.max(0,Number(data?.channels?.find(channel=>channel.provider==='mercadolibre')?.adSpend||0)));setTaxSetup(data?.taxSetup||null);}}).catch(()=>undefined);
    // Lo guardado primero; si no hay una consulta de las últimas 20 horas, Rentia consulta en Mercado Libre y vuelve a leer.
    const readFees=(refresh:boolean)=>fetch(`/api/mercadolibre/price/listings${refresh?'?refresh=1':''}`,{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<Fees>:null).catch(()=>null);
    void readFees(false).then(data=>{
      if(cancelled)return;
      if(data)setFees(data);
      if(!data||!data.checkedAt||Date.now()-Date.parse(data.checkedAt)>20*3600000)void readFees(true).then(fresh=>{if(!cancelled&&fresh)setFees(fresh);});
    });
    return ()=>{cancelled=true;};
  },[reload]);
  // Con el dato de la tienda: su % (0 si confirmó que no paga o si todavía no lo cargó). Sin ese dato,
  // de respaldo, la tasa de impuestos de las ventas de Mercado Libre de los 60 días.
  const storeTax=taxSetup?taxSetup.status==='loaded'?Math.max(0,taxSetup.percent)/100:0:null;
  const salesTax=useMemo(()=>{if(!rows)return 0;const ml=rows.filter(row=>row.provider==='mercadolibre');const revenue=ml.reduce((sum,row)=>sum+row.revenue,0);return revenue>0?ml.reduce((sum,row)=>sum+row.tax_cost,0)/revenue:0;},[rows]);
  const taxRate=storeTax??salesTax;
  const result=useMemo(()=>rows?meliListings(rows,{adSpend,withAds,withTax,taxRate:storeTax}):null,[rows,adSpend,withAds,withTax,storeTax]);
  const feeOf=useMemo(()=>new Map((fees?.items||[]).map(item=>[item.item,item])),[fees]);

  // Al abrir una fila: tarifa de hoy al precio actual, precio mínimo sin perder (hasta 3 cotizaciones),
  // cuánto quedaría como Clásica o Premium y, si está apenas arriba del envío gratis obligatorio, justo debajo.
  async function loadOptions(id:string,sale:PerSale) {
    if(options[id]?.state==='ready'||options[id]?.state==='loading')return;
    setOptions(current=>({...current,[id]:{state:'loading'}}));
    try {
      let price=breakEvenPrice(sale)??Math.round(sale.price);
      let first=await quote(id,price,null);
      const today=netWithQuote(first.current.price,first.current,sale);
      const type=first.listing?.listingType||null;
      let net=netWithQuote(price,first.proposed,sale);
      // Hasta 2 cotizaciones más: si todavía pierde, sube; si sobra más del 2 %, prueba un precio más bajo
      // y se queda con él solo si sigue sin perder.
      for(let step=0;step<2;step++) {
        const candidate=net<0?nextTry(price,net,first.proposed,sale):net>price*0.02?lowerTry(price,net,first.proposed,sale):null;
        if(candidate===null||candidate===price)break;
        const next=await quote(id,candidate,null),nextNet=netWithQuote(candidate,next.proposed,sale);
        if(net>=0&&nextNet<0)break;
        price=candidate;first=next;net=nextNet;
      }
      const threshold=first.threshold||DEFAULT_FREE_SHIPPING_THRESHOLD;
      let under:Options['under']=null;
      if(first.current.price>=threshold&&first.current.price<=threshold*1.3) {
        const below=await quote(id,threshold-1,false);
        under={price:threshold-1,net:netWithQuote(threshold-1,below.proposed,sale)};
      }
      // Mismo precio de hoy con el otro tipo de publicación (Clásica ↔ Premium), con su tarifa real.
      const other=otherListingType(type);
      let alt:Options['alt']=null;
      if(other) {
        const swap=await quote(id,first.current.price,null,other).catch(()=>null);
        if(swap)alt={type:other,net:netWithQuote(first.current.price,swap.proposed,sale)};
      }
      // Si la tabla todavía no sabía el tipo, ya lo sabe.
      if(type)setFees(current=>{const base=current||{all:false,checkedAt:null,items:[]};return base.items.some(item=>item.item===id&&item.type)?base:{...base,items:[...base.items.filter(item=>item.item!==id),{item:id,type,typeLabel:listingTypeShort(type),feeRate:null,checkedAt:null,price:first.current.price,notify:base.items.find(item=>item.item===id)?.notify||false,change:null}]};});
      setOptions(current=>({...current,[id]:{state:'ready',threshold,today,min:net>=0?{price,net}:null,under,alt}}));
    }catch(error){setOptions(current=>({...current,[id]:{state:'error',message:error instanceof Error?error.message:'No pudimos consultar las tarifas de Mercado Libre.'}}));}
  }

  // "Avisame": se ve al instante; si no se guarda, vuelve atrás y se avisa.
  async function watch(item:string,on:boolean) {
    const previous=fees;
    setNotice('');
    setFees(current=>{const base=current||{all:false,checkedAt:null,items:[]};if(item==='*')return {...base,all:on};const found=base.items.find(row=>row.item===item);return {...base,items:found?base.items.map(row=>row.item===item?{...row,notify:on}:row):[...base.items,{item,type:null,typeLabel:null,feeRate:null,checkedAt:null,price:null,notify:on,change:null}]};});
    const response=await fetch('/api/mercadolibre/price/listings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({item,notify:on})}).catch(()=>null);
    if(!response?.ok){setFees(previous);setNotice(response?.status===403?'No tenés permiso para cambiar los avisos de esta tienda.':'No pudimos guardar el aviso. Probá de nuevo.');}
  }
  // "Probar otro precio": abre el simulador de abajo con esta publicación y el precio para probar.
  function simulate(item:string,price:number|null) {
    window.dispatchEvent(new CustomEvent(SIMULATE_EVENT,{detail:{item,price}}));
  }

  if(failed&&!result)return <div className="p-card p-empty" role="alert" style={{marginBottom:16}}>No pudimos traer tus publicaciones de Mercado Libre. <button type="button" className="p-btn p-small" onClick={()=>{setFailed(false);setReload(value=>value+1);}}>Reintentar</button></div>;
  if(!result)return <div className="p-card p-empty" style={{marginBottom:16}}>Buscando tus publicaciones de Mercado Libre…</div>;
  if(!result.listings.length)return null;
  const shown=result.listings.filter(item=>filter==='todas'||item.state===filter);
  const chip=(state:ListingState)=>state==='pierde'?<span className="p-chip p-r">Pierde plata</span>:state==='limite'?<span className="p-chip p-a">Al límite</span>:state==='gana'?<span className="p-chip p-g">Te deja plata</span>:<span className="p-chip p-n">Faltan datos</span>;
  // "Te queda" ya descuenta los impuestos: se muestran en su columna para que la fila cierre.
  const showTax=result.listings.some(item=>item.perSale.tax>0);
  const columns=showTax?10:9;
  // Cambios de tarifa de los últimos 30 días en publicaciones de la lista (el más nuevo primero).
  const changes=result.listings.map(item=>({item,fee:feeOf.get(item.id)})).filter(row=>row.fee?.change).sort((a,b)=>b.fee!.change!.at.localeCompare(a.fee!.change!.at));
  const all=Boolean(fees?.all);

  return <section className="p-op-meli" aria-label="Publicaciones de Mercado Libre que pierden plata">
    <div className="p-head"><div><div className="p-eyebrow">MERCADO LIBRE · ÚLTIMOS 60 DÍAS</div><h1>Publicaciones que te hacen <em>perder plata</em></h1><p>Cada publicación con lo que Mercado Libre te cobró de verdad en sus ventas: cargo por venta, envío gratis, tu costo y la publicidad. Abrí una para ver qué podés hacer, con la tarifa de hoy.</p></div></div>
    <div className="p-grid p-g4" style={{marginBottom:16}}>
      <div className={`p-card p-kpi p-reveal ${result.losing?'p-tone-r':''}`}><small>Publicaciones que pierden plata</small><b className="p-mono">{result.losing} de {result.listings.length}</b><span className="p-sub">Con lo que te cobró Mercado Libre</span></div>
      <div className={`p-card p-kpi p-reveal ${result.limit?'p-tone-a':''}`}><small>Al límite (menos de {Math.round(LIMIT_MARGIN*100)} %)</small><b className="p-mono">{result.limit}</b><span className="p-sub">Una suba de tarifa las pasa a pérdida</span></div>
      <div className="p-card p-kpi p-reveal"><small>Lo que perdiste con ellas</small><b className={`p-mono ${result.lost<0?'p-neg':''}`}>{money(result.lost)}</b><span className="p-sub">En los últimos 60 días</span></div>
      <div className="p-card p-kpi p-reveal"><small>Cargos de Mercado Libre</small><b className="p-mono">{result.revenue?pct(result.fees/result.revenue):'—'}</b><span className="p-sub">Se llevó {money(result.fees)} de lo que vendiste</span></div>
    </div>
    {changes.slice(0,3).map(({item,fee})=>{const change=fee!.change!,up=change.to>change.from;return <div className="p-op-alert" key={item.id} role="status"><Bell aria-hidden="true"/><span><b>Cambió una tarifa:</b> el {shortDate(change.at)} Mercado Libre {up?'subió':'bajó'} el cargo{fee!.typeLabel?` ${fee!.typeLabel}`:''} de «{item.name}» de {feePct(change.from)} a {feePct(change.to)}. Desde ese día, cada venta te deja {money(Math.abs(change.perSale))} {change.perSale<0?'menos':'más'}.</span></div>;})}
    <div className="p-toolbar">
      <div className="p-tabs">{([['todas','Todas'],['pierde','Pierden'],['limite','Al límite'],['gana','Te dejan plata']] as const).map(([id,label])=><button type="button" key={id} className={filter===id?'p-on':''} onClick={()=>setFilter(id)}>{label}</button>)}</div>
      <div className="p-op-toggles" style={{marginLeft:'auto'}}>
        {adSpend>0&&<Switch on={withAds} set={setWithAds}>Restar publicidad de Mercado Ads</Switch>}
        {taxSetup?.status==='zero'?<span className="p-op-small">Confirmaste que no pagás impuestos por venta.</span>
          :taxSetup?.status==='pending'?<span className="p-op-small">Tus impuestos están sin cargar, así que no se restan. <button type="button" className="p-linkBtn" onClick={()=>openTaxGuide(money)}>Cargar mis impuestos</button></span>
          :taxRate>0?<Switch on={withTax} set={setWithTax}>Restar impuestos ({taxSetup?pctShort(taxSetup.percent):pct(taxRate)})</Switch>:null}
      </div>
    </div>
    <div className="p-tableWrap p-reveal"><table>
      <thead><tr>
        <th>Publicación</th><th className="p-r p-op-hideS">Precio</th><th className="p-r p-op-hideS">Cargo ML</th><th className="p-r p-op-hideS">Envío gratis</th><th className="p-r p-op-hideS">Costo</th>
        <th className="p-r p-op-hideS">Publicidad {adSpend>0&&<Hint>Mercado Ads no informa el gasto por publicación: se reparte lo que gastaste en el período según lo que facturó cada una.</Hint>}</th>
        {showTax&&<th className="p-r p-op-hideS">Impuestos</th>}
        <th className="p-r">Te queda</th><th>Estado</th><th aria-label="Abrir"/>
      </tr></thead>
      <tbody>{shown.map(item=>{
        const isOpen=open===item.id,sale=item.perSale,extra=options[item.id],fee=feeOf.get(item.id);
        const typeLabel=fee?.typeLabel||null;
        const noAds=sale.ads>0?sale.net+sale.ads:null;
        const otherLabel=extra?.alt?listingTypeShort(extra.alt.type):null;
        const opts=[
          extra?.state==='ready'?{key:'min',title:'Precio mínimo sin perder',value:extra.min?money(extra.min.price):'—',detail:extra.min?(extra.min.price>sale.price?`Subirlo ${money(extra.min.price-sale.price)}`:`Hoy estás ${money(sale.price-extra.min.price)} arriba`):'No encontramos un precio que cubra los costos.',net:-Infinity}:null,
          extra?.state==='ready'&&extra.alt&&otherLabel?{key:'alt',title:`Pasarla a ${otherLabel}`,value:`${money(extra.alt.net)} por venta`,detail:extra.alt.type==='gold_special'?'Cobra menos comisión, pero sin cuotas sin interés.':'Más comisión, pero ofrece cuotas sin interés.',net:extra.alt.net}:null,
          extra?.state==='ready'&&extra.under?{key:'under',title:`Bajarla a ${money(extra.under.price)}`,value:`${money(extra.under.net)} por venta`,detail:`Debajo de ${money(extra.threshold||DEFAULT_FREE_SHIPPING_THRESHOLD)} no pagás el envío gratis obligatorio.`,net:extra.under.net}:null,
          noAds!==null?{key:'noads',title:'Sin publicidad',value:`${money(noAds)} por venta`,detail:'Si dejás de pautarla y se vende igual.',net:noAds}:null,
        ].filter(Boolean) as Array<{key:string;title:string;value:string;detail:string;net:number}>;
        const best=Math.max(...opts.map(option=>option.net));
        // Lo que queda hoy para comparar las opciones: con la tarifa de hoy si ya se consultó.
        const base=extra?.state==='ready'&&extra.today!==undefined?extra.today:sale.net;
        return <Fragment key={item.id}>
          <tr className={`p-click ${isOpen?'p-op-rowOpen':''}`} onClick={()=>{setOpen(isOpen?null:item.id);if(!isOpen&&item.state!=='incompleto')void loadOptions(item.id,sale);}}>
            <td><div className="p-op-pub">{item.image?<img className="p-op-thumb" src={item.image} alt=""/>:<span className="p-op-thumb">ML</span>}<div><b title={item.name}>{item.name}</b><small>{typeLabel&&<span className={`p-op-type ${typeLabel==='Premium'?'is-premium':''}`}>{typeLabel}</span>}{item.units} {item.units===1?'venta':'ventas'}<span className="p-op-hideS"> en 60 días</span></small></div></div></td>
            <td className="p-r p-mono p-op-hideS">{money(sale.price)}</td>
            <td className="p-r p-mono p-op-hideS">−{money(sale.fee)}</td>
            <td className="p-r p-mono p-op-hideS">{sale.ship?`−${money(sale.ship)}`:<span className="p-op-small">No aplica</span>}</td>
            <td className="p-r p-mono p-op-hideS">{item.missingCost?<span className="p-chip p-a">Sin costo</span>:`−${money(sale.cost)}`}</td>
            <td className="p-r p-mono p-op-hideS">{sale.ads?`−${money(sale.ads)}`:'—'}</td>
            {showTax&&<td className="p-r p-mono p-op-hideS">{sale.tax?`−${money(sale.tax)}`:'—'}</td>}
            {/* Sin costo cargado lo que "queda" no es real: no se muestra. Con un cargo pendiente, va en gris. */}
            <td className={`p-r p-mono ${sale.net<0&&item.state!=='incompleto'?'p-neg':''}`} style={{fontWeight:700,color:item.state==='incompleto'?'var(--dim)':undefined}}>{item.missingCost?'—':<>{money(sale.net)}<br/><small style={{fontWeight:500,color:'var(--dim)'}}>{pct(item.margin)}</small></>}</td>
            <td>{chip(item.state)}</td>
            <td><ChevronDown aria-hidden="true" style={{width:16,height:16,color:'var(--dim)',transform:isOpen?'rotate(180deg)':'none'}}/></td>
          </tr>
          {isOpen&&<tr className="p-op-detail"><td colSpan={columns}><div className="p-op-detailIn">
            <div className="p-op-fall">
              <div><span>Precio de venta (promedio cobrado)</span><span className="p-mono">{money(sale.price)}</span></div>
              <div><span>Cargo por venta de Mercado Libre{typeLabel?` ${typeLabel}`:''} ({sale.price?pct(sale.fee/sale.price):'—'})</span><span className="p-mono">−{money(sale.fee)}</span></div>
              {sale.ship>0&&<div><span>Envío gratis que pagás</span><span className="p-mono">−{money(sale.ship)}</span></div>}
              <div><span>Costo del producto</span><span className="p-mono">{item.missingCost?'Sin cargar':`−${money(sale.cost)}`}</span></div>
              {sale.ads>0&&<div><span>Publicidad de Mercado Ads por venta</span><span className="p-mono">−{money(sale.ads)}</span></div>}
              {sale.tax>0&&<div><span>Impuestos</span><span className="p-mono">−{money(sale.tax)}</span></div>}
              {sale.other>0&&<div><span>Otros costos variables</span><span className="p-mono">−{money(sale.other)}</span></div>}
              <div className="is-total"><span>Te queda por venta</span>{item.missingCost?<span className="p-mono" style={{color:'var(--dim)'}}>—</span>:<span className={`p-mono ${item.state==='incompleto'?'':sale.net<0?'p-neg':'p-pos'}`} style={item.state==='incompleto'?{color:'var(--dim)'}:undefined}>{money(sale.net)}</span>}</div>
              {extra?.state==='ready'&&extra.today!==undefined&&<div><span className="p-op-small">Con la tarifa de hoy al mismo precio</span><span className={`p-mono ${extra.today<0?'p-neg':''}`}>{money(extra.today)}</span></div>}
            </div>
            <div>
              {item.state==='incompleto'?<p className="p-op-small">{item.missingCost?'Cargá el costo de este producto para saber si te deja plata.':'Mercado Libre todavía no informó el cargo o el envío de alguna venta. Volvé a mirar cuando se complete.'}</p>
              :extra?.state==='error'?<p className="p-sub p-warnLine" role="alert">{extra.message}</p>
              :extra?.state!=='ready'?<p className="p-op-small">Consultando la tarifa de hoy en Mercado Libre…</p>
              :<>
                <div className="p-op-small" style={{marginBottom:8}}>Qué podés hacer (con la tarifa de hoy de Mercado Libre):</div>
                <div className="p-op-opts">{opts.map(option=><div key={option.key} className={`p-op-opt ${option.net===best&&best>base&&option.key!=='min'?'is-best':''}`}>
                  <small>{option.title}</small><b className={option.key!=='min'&&option.net<0?'p-neg':''}>{option.value}</b><span>{option.detail}</span>
                </div>)}</div>
              </>}
              <div className="p-op-actions">
                <button type="button" className="p-btn p-small" onClick={()=>simulate(item.id,extra?.state==='ready'&&extra.min?extra.min.price:null)}>Probar otro precio <ArrowRight className="p-i" aria-hidden="true" style={{width:14,height:14}}/></button>
                <a className="p-btn p-small p-ghost" href={listingUrl(item.id)} target="_blank" rel="noopener noreferrer">Ver en Mercado Libre <ExternalLink className="p-i" aria-hidden="true" style={{width:14,height:14}}/></a>
                <Switch on={all||Boolean(fee?.notify)} disabled={all} set={value=>void watch(item.id,value)}>{all?'Avisame: prendido para todas':'Avisame si pasa a perder plata o le cambian la tarifa'}</Switch>
              </div>
            </div>
          </div></td></tr>}
        </Fragment>;
      })}{!shown.length&&<tr><td colSpan={columns} className="p-empty">No hay publicaciones para este filtro.</td></tr>}</tbody>
    </table></div>
    {notice&&<p className="p-sub p-warnLine" role="alert">{notice}</p>}
    <div className="p-op-watch">
      <Switch on={all} set={value=>void watch('*',value)}>Avisame si una publicación pasa a perder plata o si Mercado Libre cambia una tarifa</Switch>
      <span className="p-op-small">{fees?.checkedAt?`Rentia consulta las tarifas de Mercado Libre sola todos los días. Última consulta: ${checkedLabel(fees.checkedAt)}.`:'Rentia consulta las tarifas de Mercado Libre sola todos los días.'} El aviso te llega por mail.</span>
    </div>
    <p className="p-op-why">Se calcula con las ventas de cada publicación de los últimos 60 días: el precio que cobraste, el cargo y el envío que informó Mercado Libre en cada venta, el costo que cargaste{taxRate>0?', tus impuestos':''} y, si está activo, la publicidad de Mercado Ads repartida según lo que facturó cada publicación.</p>
  </section>;
}
