'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Search } from 'lucide-react';
import { channelRates, type ChannelInput } from '../../lib/launch-simulator';
import { DEFAULT_FREE_SHIPPING_THRESHOLD, simulateMeliPrice, type MeliListing, type MeliPriceSide } from '../../lib/meli-price-calc';
import { argentinaDay } from '../../lib/local-date';
import { meliListingLabel, meliLogisticLabel, priceInputText } from '../../lib/plain-labels';
import { listingTypeShort, otherListingType, SIMULATE_EVENT } from '../../lib/meli-listing-fees';
import { roundAccount } from '../../lib/rounding';
import { useMoneyUnit } from '../../app/panel/shared';
import { simulatedTaxRate, type TaxSetupView } from '../../lib/tax-setup';
import { pctShort, TaxConfirmedLine, TaxTip, TaxToggle, TaxWarn, useTaxChange, useTaxExample } from './tax-notice';

// Simulador de precio de Mercado Libre: "si le subo (o bajo) el precio, ¿cuánto me queda?". Usa las
// tarifas oficiales de Mercado Libre para cada precio, así que si cambian, el cálculo cambia solo.
type CatalogRow={provider:string;external_variant_id:string;product_name:string;sku:string|null;price:number;effective_cost:number;rentia_archived:number;units_sold:number};
type Channel=ChannelInput&{provider:string};
type Rule={threshold:number;status:'confirmado'|'dudoso';checkedAt:string|null;changedAt:string|null;previous:number|null;recent:boolean};
type Quote={connected:boolean;threshold:number;rule?:Rule;listing:MeliListing;current:MeliPriceSide;proposed:MeliPriceSide;proposedType?:string};
type Product={item:string;name:string;sku:string|null;price:number;cost:number;units:number};

const DAY=24*60*60*1000;
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
const plain=(text:string)=>text.toLocaleLowerCase('es-AR').normalize('NFD').replace(/[̀-ͯ]/g,'');
const number=(text:string)=>Number(text.replace(/[^\d,]/g,'').replace(',','.'))||0;
const ERRORS:Record<string,string>={mercadolibre_rate_limit:'Mercado Libre nos pidió esperar un momento. Probá de nuevo en unos segundos.',mercadolibre_resource_unavailable:'Mercado Libre no encontró esta publicación. Puede estar finalizada.',mercadolibre_resource_owner:'Esta publicación no es de tu cuenta conectada.',mercadolibre_permission_missing:'Mercado Libre no dio permiso para consultar estas tarifas. Volvé a autorizar la cuenta en Integraciones.'};

// El precio va en el campo con puntos de miles y coma decimal (51.802,4), como el resto de la pantalla.
// number() ignora los puntos, así que se lee igual.
const priceText=priceInputText;

export default function MeliPriceSimulator({money,onConnect}:{money:(value:number)=>string;onConnect:()=>void}) {
  const unit=useMoneyUnit()();
  const [catalog,setCatalog]=useState<Product[]|null>(null);
  const [rates,setRates]=useState<{taxRate:number;otherRate:number;known:boolean}|null>(null);
  const [query,setQuery]=useState('');
  const [item,setItem]=useState<Product|null>(null);
  const [price,setPrice]=useState('');
  const [cost,setCost]=useState('');
  const [freeBelow,setFreeBelow]=useState<boolean|null>(null);
  const [quote,setQuote]=useState<Quote|null>(null);
  const [state,setState]=useState<'idle'|'loading'|'error'|'disconnected'>('idle');
  const [error,setError]=useState('');
  // Impuestos: son los de la tienda (valen igual para todos los canales), no los de las ventas de Mercado Libre.
  const [taxSetup,setTaxSetup]=useState<TaxSetupView|null>(null);
  const [addTax,setAddTax]=useState(true);
  const [example]=useTaxExample();
  const [reload,setReload]=useState(0);
  useTaxChange(()=>setReload(value=>value+1));
  // Tipo de publicación para el precio nuevo (Clásica o Premium); null = el que tiene hoy.
  const [type,setType]=useState<string|null>(null);
  // "Probar otro precio" desde la lista de publicaciones: abre esta con ese precio.
  const [pending,setPending]=useState<{item:string;price:number|null}|null>(null);
  const card=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const open=(event:Event)=>{const detail=(event as CustomEvent<{item:string;price:number|null}>).detail;if(detail?.item)setPending({item:detail.item,price:detail.price??null});};
    window.addEventListener(SIMULATE_EVENT,open);
    return ()=>window.removeEventListener(SIMULATE_EVENT,open);
  },[]);

  useEffect(()=>{
    const today=argentinaDay(new Date().toISOString()),base=Date.parse(`${today}T00:00:00Z`),range=`start=${iso(base-60*DAY)}&end=${iso(base-DAY)}`;
    fetch(`/api/products/analytics?${range}`,{cache:'no-store'}).then(response=>response.ok?response.json():null).then((data:{products?:CatalogRow[]}|null)=>{
      // Una fila por publicación (las variantes comparten precio y tarifas); el costo, de la primera variante con costo.
      const byItem=new Map<string,Product>();
      for (const row of data?.products||[]) {
        if (row.provider!=='mercadolibre'||row.rentia_archived) continue;
        const id=row.external_variant_id.split(':')[0];
        if (!/^[A-Z]{3}\d+$/.test(id)) continue;
        const current=byItem.get(id);
        if (!current) byItem.set(id,{item:id,name:row.product_name,sku:row.sku,price:row.price,cost:row.effective_cost||0,units:row.units_sold||0});
        else {current.units+=row.units_sold||0;if(!current.cost&&row.effective_cost)current.cost=row.effective_cost;}
      }
      setCatalog([...byItem.values()].sort((a,b)=>b.units-a.units));
    }).catch(()=>setCatalog([]));
    // Otros costos variables: los de tus ventas reales de Mercado Libre de los últimos 60 días. Los impuestos,
    // el % que tiene cargado la tienda (taxSetup); la tasa de las ventas de Mercado Libre queda solo de respaldo.
    fetch(`/api/dashboard?${range}`,{cache:'no-store'}).then(response=>response.ok?response.json():null).then((data:{channels?:Channel[];taxSetup?:TaxSetupView}|null)=>{
      const row=channelRates((data?.channels||[]).find(channel=>channel.provider==='mercadolibre'));
      setRates({taxRate:row?.taxRate||0,otherRate:row?.otherRate||0,known:Boolean(row)});setTaxSetup(data?.taxSetup||null);
    }).catch(()=>setRates({taxRate:0,otherRate:0,known:false}));
  },[reload]);

  const proposedPrice=number(price);
  useEffect(()=>{
    if (!item) return;
    const controller=new AbortController();
    const timer=window.setTimeout(()=>{
      setState('loading');setError('');
      const params=new URLSearchParams({item:item.item});
      if (proposedPrice>0) params.set('price',String(proposedPrice));
      if (freeBelow!==null) params.set('free',freeBelow?'1':'0');
      if (type) params.set('type',type);
      fetch(`/api/mercadolibre/price?${params}`,{cache:'no-store',signal:controller.signal}).then(async response=>{
        const body=await response.json().catch(()=>null);
        if (!response.ok) {setState('error');setError(ERRORS[body?.error as string]||'No pudimos consultar las tarifas de Mercado Libre. Probá de nuevo en unos minutos.');return;}
        if (!body?.connected) {setState('disconnected');return;}
        setQuote(body as Quote);setState('idle');
      }).catch(()=>{if(!controller.signal.aborted){setState('error');setError('No pudimos consultar las tarifas de Mercado Libre. Probá de nuevo en unos minutos.');}});
    },450);
    return ()=>{controller.abort();window.clearTimeout(timer);};
  },[item,proposedPrice,freeBelow,type]);

  const matches=useMemo(()=>{const words=plain(query).split(/\s+/).filter(Boolean);return (catalog||[]).filter(row=>words.every(word=>plain(`${row.name} ${row.sku||''} ${row.item}`).includes(word))).slice(0,8);},[catalog,query]);
  function choose(product:Product,price?:number|null) {setItem(product);setQuery('');setPrice(priceText(price&&price>0?price:product.price));setCost(product.cost?priceText(Math.round(product.cost)):'');setFreeBelow(null);setType(null);setQuote(null);}
  useEffect(()=>{
    if(!pending||catalog===null)return;
    const product=catalog.find(row=>row.item===pending.item);
    queueMicrotask(()=>{
      setPending(null);
      if(!product)return;
      choose(product,pending.price);
      card.current?.scrollIntoView({behavior:'smooth',block:'start'});
      card.current?.classList.add('is-flash');window.setTimeout(()=>card.current?.classList.remove('is-flash'),1600);
    });
  },[pending,catalog]);

  // Monto de envío gratis obligatorio: regla de Mercado Libre que Rentia revisa todos los días; no se edita.
  const limit=quote?.rule?.threshold??quote?.threshold??DEFAULT_FREE_SHIPPING_THRESHOLD,rule=quote?.rule;
  const shortDate=(value:string)=>new Date(value).toLocaleDateString('es-AR',{day:'numeric',month:'short'});
  const recentChange=rule?.recent&&rule.changedAt&&rule.previous?rule:null;
  const taxState=taxSetup?.status??null;
  const costs={unitCost:number(cost),taxRate:taxSetup?simulatedTaxRate(taxSetup.percent/100,taxState,example,addTax):rates?.taxRate||0,otherRate:rates?.otherRate||0};
  const fresh=quote&&item&&quote.listing.id===item.item?quote:null;
  const now=fresh?simulateMeliPrice(fresh.current,costs):null,next=fresh?simulateMeliPrice(fresh.proposed,costs):null;
  // La cuenta de cada precio, redondeada para que cierre; "te quedan $ X más" sale de esos mismos números.
  const shownSide=(result:NonNullable<typeof now>)=>{
    const account=roundAccount(result.price,result.lines.map(line=>-line.amount),result.profit,unit,result.lines.map(line=>['fixed','shipping','product'].includes(line.key)));
    const costOf=(key:string)=>account.costs[result.lines.findIndex(line=>line.key===key)]||0;
    return {...account,costOf,beforeCost:account.result+costOf('product')};
  };
  const nowShown=now&&shownSide(now),nextShown=next&&shownSide(next);
  const delta=nowShown&&nextShown?nextShown.result-nowShown.result:0,priceDelta=fresh?fresh.proposed.price-fresh.current.price:0;
  // Clásica ↔ Premium: solo entre esos dos tipos. typeChanged: el precio nuevo va con el otro tipo.
  const currentType=fresh?.listing.listingType??null,swapType=otherListingType(currentType);
  const proposedType=fresh?.proposedType??currentType,typeChanged=Boolean(fresh&&proposedType!==currentType);
  const typeName=(code:string|null)=>listingTypeShort(code);
  const crossesUp=fresh&&!fresh.current.mandatoryFree&&fresh.proposed.mandatoryFree,crossesDown=fresh&&fresh.current.mandatoryFree&&!fresh.proposed.mandatoryFree;
  const signed=(value:number)=>`${value>0?'+':value<0?'−':''}${money(Math.abs(value))}`;
  const chips=fresh?[[-10,'−10 %'],[-5,'−5 %'],[5,'+5 %'],[10,'+10 %']].map(([pct,label])=>[label as string,Math.round(fresh.current.price*(1+(pct as number)/100))] as const).concat(fresh.current.price>=limit?[[`Justo debajo de ${money(limit)}`,limit-1] as const]:[[`Desde ${money(limit)}`,limit] as const]):[];

  const head=<div className="p-head"><div><div className="p-eyebrow">MERCADO LIBRE · TARIFAS OFICIALES</div><h1 data-i18n-group="">Simulador de <em>precio</em></h1><p>Elegí una publicación, probá otro precio y mirá cuánto te queda de verdad: Rentia le pide a Mercado Libre la comisión, el costo fijo y el envío para cada precio. No cambia nada en tu publicación.</p></div></div>;
  if (state==='disconnected') return <>{head}<div className="p-card p-empty"><p>Conectá Mercado Libre para simular precios con sus tarifas.</p><button type="button" className="p-btn p-primary p-small" onClick={onConnect}>Conectar Mercado Libre</button></div></>;
  return <>
    {head}
    <div className="p-card p-reveal p-mps" style={{marginBottom:16}} ref={card}>
      <div className="p-mpsPick">
        <label className="p-search" style={{flex:1}}><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder={item?`${item.name} · cambiar de publicación`:'Buscá una publicación de Mercado Libre por nombre, SKU o MLA'} aria-label="Buscar publicación de Mercado Libre"/></label>
      </div>
      {query&&<ul className="p-mpsList">{matches.map(row=><li key={row.item}><button type="button" onClick={()=>choose(row)}><b>{row.name}</b><small className="p-sub">{row.item}{row.sku?` · ${row.sku}`:''} · {money(row.price)} · {row.units} vendidas en 60 días</small></button></li>)}{!matches.length&&<li className="p-sub" style={{padding:10}}>{catalog===null?'Cargando publicaciones…':'No encontramos publicaciones de Mercado Libre con ese nombre.'}</li>}</ul>}
      {!item&&!query&&<div className="p-empty" style={{padding:'18px 0 4px'}}>{catalog===null?'Cargando tus publicaciones…':catalog.length?<>Elegí una publicación para empezar. {catalog.some(row=>row.units>0)?'Las más vendidas':'Tus publicaciones'}: {catalog.slice(0,3).map((row,index)=><button key={row.item} type="button" className="p-linkBtn" style={{display:'inline',marginLeft:index?8:4}} onClick={()=>choose(row)}>{row.name}</button>)}</>:'Todavía no hay publicaciones de Mercado Libre importadas.'}</div>}
      {item&&<div className="p-mpsInputs">
        <label><span className="p-sub">Precio nuevo</span><span className="p-input"><input inputMode="decimal" value={price} onChange={event=>setPrice(event.target.value)} aria-label="Precio nuevo"/></span></label>
        <label><span className="p-sub">Costo del producto</span><span className="p-input"><input inputMode="decimal" value={cost} onChange={event=>setCost(event.target.value)} placeholder="Sin costo cargado" aria-label="Costo del producto"/></span></label>
        <div className="p-mpsRule"><span className="p-sub">Envío gratis obligatorio</span><b className="p-mono">Desde {money(limit)}</b><small className="p-sub">{rule?.status==='dudoso'?'Regla de Mercado Libre · revisando un posible cambio':rule?.checkedAt?`Regla de Mercado Libre · revisada el ${shortDate(rule.checkedAt)}`:'Regla de Mercado Libre'}</small></div>
        {fresh&&!fresh.proposed.mandatoryFree&&<label className="p-check" style={{alignSelf:'end',paddingBottom:8}}><input type="checkbox" checked={fresh.proposed.freeShipping} onChange={event=>setFreeBelow(event.target.checked)}/><span>Ofrecer envío gratis igual</span></label>}
      </div>}
      {item&&fresh&&swapType&&<div className="p-mpsType" role="group" aria-label="Tipo de publicación"><span className="p-sub">Tipo de publicación para el precio nuevo:</span>
        <div className="p-simChips">{[currentType!,swapType].map(code=><button type="button" key={code} className={proposedType===code?'p-on':undefined} onClick={()=>setType(code===currentType?null:code)}>{typeName(code)}{code===currentType?' (la de hoy)':''}</button>)}</div>
        <span className="p-sub">{proposedType==='gold_special'?'Clásica cobra menos comisión, pero no ofrece cuotas sin interés.':'Premium cobra más comisión, pero ofrece cuotas sin interés.'}</span></div>}
      {item&&!!chips.length&&<div className="p-simChips" role="group" aria-label="Probar precios" style={{marginTop:10}}>{chips.map(([label,value])=><button type="button" key={label} className={proposedPrice===value?'p-on':undefined} onClick={()=>setPrice(priceText(value))}>{label}</button>)}</div>}
    </div>

    {recentChange&&<div className="p-note">Mercado Libre cambió el envío gratis obligatorio el {shortDate(recentChange.changedAt!)}: antes era desde {money(recentChange.previous!)} y ahora es desde {money(recentChange.threshold)}. El simulador ya usa el monto nuevo.</div>}
    {rule?.status==='dudoso'&&<div className="p-note p-warn">Puede que Mercado Libre haya cambiado el monto del envío gratis obligatorio. Mientras lo confirmamos, seguimos usando {money(limit)}.</div>}
    {item&&state==='error'&&<div className="p-note p-warn">{error}</div>}
    {item&&!fresh&&state==='loading'&&<div className="p-card p-empty">Consultando las tarifas de Mercado Libre…</div>}
    {fresh&&now&&next&&nowShown&&nextShown&&<>
      <div className={`p-card p-reveal p-mpsVerdict ${delta<0?'p-neg':delta>0?'p-pos':''}`} style={{marginBottom:16}} aria-live="polite">
        {priceDelta===0&&typeChanged?<h2>Como {typeName(proposedType)} y al mismo precio, {delta===0?<>te queda <b className="p-mono">lo mismo</b> por venta</>:<>te {Math.abs(delta)>=2?'quedan':'queda'} <b className="p-mono">{money(Math.abs(delta))} {delta<0?'menos':'más'}</b> por venta</>}</h2>
        :priceDelta===0?<h2>Con el precio de hoy te quedan <b className="p-mono">{money(nowShown.result)}</b> por venta</h2>
          :<h2>{priceDelta>0?'Le subís':'Le bajás'} {money(Math.abs(priceDelta))} al precio y {delta===0?<>te queda <b className="p-mono">lo mismo</b> por venta</>:<>te {Math.abs(delta)>=2?'quedan':'queda'} <b className="p-mono">{money(Math.abs(delta))} {delta<0?'menos':'más'}</b> por venta</>}</h2>}
        {typeChanged&&<p className="p-sub" style={{margin:'6px 0 0'}}>El precio nuevo está calculado como {typeName(proposedType)}: {proposedType==='gold_special'?'sin cuotas sin interés para el comprador.':'con cuotas sin interés para el comprador.'} Simular no cambia tu publicación.</p>}
        {priceDelta!==0&&<p className="p-sub" style={{margin:'6px 0 0'}}>{priceDelta>0&&delta<0?`Cobrás más, pero te queda menos: Mercado Libre se lleva más de lo que subiste.`:priceDelta<0&&delta>0?'Cobrás menos, pero te queda más: bajás de un tramo de tarifas.':delta>=0?`De cada venta te queda ${money(nextShown.result)} en vez de ${money(nowShown.result)}.`:`De cada venta te queda ${money(nextShown.result)} en vez de ${money(nowShown.result)}.`}{state==='loading'?' · Actualizando…':''}</p>}
        {crossesUp&&<p className="p-mpsAlert"><AlertTriangle className="p-i" aria-hidden="true"/>Pasás los {money(limit)}: el envío gratis pasa a ser obligatorio y lo pagás vos ({money(fresh.proposed.shipping)}{fresh.proposed.shippingKnown?'':', estimado'}).{fresh.current.fixedFee>fresh.proposed.fixedFee?` A cambio, deja de cobrarse el costo fijo de ${money(fresh.current.fixedFee)}.`:''}</p>}
        {crossesDown&&<p className="p-mpsAlert"><AlertTriangle className="p-i" aria-hidden="true"/>Bajás de {money(limit)}: el envío gratis deja de ser obligatorio{fresh.proposed.fixedFee?` y Mercado Libre cobra un costo fijo de ${money(fresh.proposed.fixedFee)} por unidad`:''}. {fresh.proposed.freeShipping?'Lo estás calculando con envío gratis igual: destildalo para ver cuánto te queda si lo paga el comprador.':'Lo estás calculando sin envío gratis: lo paga el comprador.'}</p>}
      </div>
      <div className="p-grid p-g2 p-mpsCompare" style={{marginBottom:16}}>
        {([[`Hoy${typeName(currentType)?` · ${typeName(currentType)}`:''}`,fresh.current,now,nowShown],[`${priceDelta===0?'Mismo precio':'Con el precio nuevo'}${typeChanged&&typeName(proposedType)?` · ${typeName(proposedType)}`:''}`,fresh.proposed,next,nextShown]] as const).map(([label,side,result,shown],index)=><div className={`p-card p-reveal ${index===1&&(priceDelta!==0||typeChanged)?'p-mpsNew':''}`} key={label} style={{'--i':index} as React.CSSProperties}>
          <span className="p-eyebrowS">{label.toUpperCase()}</span>
          <div className="p-mpsPrice"><b className="p-mono">{money(side.price)}</b>{index===1&&priceDelta!==0&&<small className="p-sub">{signed(priceDelta)} de precio</small>}</div>
          <div className="p-mpsLines">
            <div><span>Precio de venta</span><b className="p-mono">{money(side.price)}</b></div>
            {result.lines.filter(line=>line.key!=='product'&&!(taxState&&line.key==='taxes')).map(line=><div key={line.key}><span>{line.label}</span><b className="p-mono p-neg">{signed(-shown.costOf(line.key)+0)}</b></div>)}
            {taxState&&<div className={taxState==='pending'?'p-tax-line':undefined}>{taxState==='pending'?<TaxTip text="Son los impuestos de tu tienda sobre cada venta (por ejemplo, Ingresos Brutos). Valen igual para Mercado Libre, Tiendanube y el resto de los canales."><span>Tus impuestos {addTax?`(${pctShort(example)} de ejemplo)`:'(sin cargar)'}<span className="p-tax-q" aria-hidden="true">?</span></span></TaxTip>:<span>{taxState==='zero'?'Tus impuestos (no pagás por venta)':`Tus impuestos (${pctShort(taxSetup!.percent)})`}</span>}<b className={`p-mono${costs.taxRate?' p-neg':''}`}>{signed(-shown.costOf('taxes')+0)}</b></div>}
            <div className="p-mpsSub"><span>Te queda (antes del costo)</span><b className="p-mono">{money(shown.beforeCost)}</b></div>
            <div><span>Costo del producto</span><b className="p-mono p-neg">{costs.unitCost?signed(-shown.costOf('product')+0):'Sin cargar'}</b></div>
            <div className="p-mpsTotal"><span>Tu ganancia real</span><b className={`p-mono ${shown.result>=0?'p-pos':'p-neg'}`}>{money(shown.result)}{result.margin!==null?<small className="p-sub"> · {(result.margin*100).toFixed(1).replace('.',',')} %</small>:null}</b></div>
          </div>
          {!side.shippingKnown&&<p className="p-sub" style={{fontSize:12,margin:'8px 0 0'}}>No pudimos cotizar el envío con Mercado Libre: lo contamos en cero.</p>}
        </div>)}
      </div>
      {taxState==='pending'?<TaxWarn title="Tus impuestos están en 0 %" money={money}>
        <p>{addTax?`Arriba lo calculamos con ${pctShort(example)} de Ingresos Brutos de ejemplo: con el precio de hoy, por cada venta te quedan `:`Por eso no los restamos. Si pagás ${pctShort(example)} de Ingresos Brutos, con el precio de hoy por cada venta te quedan `}<strong>{money(simulateMeliPrice(fresh.current,{...costs,taxRate:example/100}).profit)}</strong> en vez de {money(simulateMeliPrice(fresh.current,{...costs,taxRate:0}).profit)}.</p>
        <TaxToggle on={addTax} onChange={setAddTax} label={`Ver con ${pctShort(example)} de Ingresos Brutos`}/>
      </TaxWarn>:taxSetup?<TaxConfirmedLine setup={taxSetup} money={money}/>:null}
      <div className="p-note p-reveal">Tarifas consultadas a Mercado Libre recién, para una unidad de “{fresh.listing.title}” ({[meliListingLabel(fresh.listing.listingType),meliLogisticLabel(fresh.listing.logisticType)].filter(Boolean).join(' · ')}). {!taxSetup?<>No pudimos leer tus impuestos ni tus otros costos, así que no los sumamos: si pagás Ingresos Brutos u otro impuesto sobre la venta, la ganancia real es menor.</>:<>{rates?.known?(costs.otherRate?`Otros costos variables: los de tus ventas de Mercado Libre de los últimos 60 días (${(costs.otherRate*100).toFixed(1).replace('.',',')} % del precio). `:''):'No tuviste ventas de Mercado Libre en los últimos 60 días, así que no sumamos otros costos variables. '}{taxState==='pending'?(addTax?`Tus impuestos están sin cargar: los de arriba son de ejemplo (${pctShort(example)}).`:'Tus impuestos están sin cargar, así que no se restan.'):taxState==='zero'?'Confirmaste que no pagás impuestos por venta.':`Restamos tus impuestos (${pctShort(taxSetup.percent)}).`}</>} Simular no cambia nada en tu publicación.</div>
    </>}
    {item&&!fresh&&state==='idle'&&<div className="p-card p-empty"><ArrowRight className="p-i" aria-hidden="true"/> Cargá un precio para comparar.</div>}
  </>;
}
