'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Trash2, X } from 'lucide-react';
import { bestChannel, finalPrice, launchPlan, meliPriceForMargin, MIN_ORDERS, payOptions, priceForMargin, simulateLaunch, simulateMeliLaunch, usualUnits, type SimulationInput, type SimulationResult } from '../../lib/launch-simulator';
import { listingTypeShort, otherListingType } from '../../lib/meli-listing-fees';
import { priceInputText } from '../../lib/plain-labels';
import { roundAccount } from '../../lib/rounding';
import { MAX_SCENARIOS, oldScenarios, type SavedScenario, type ScenarioData } from '../../lib/simulator-scenarios';
import { useMoneyUnit } from '../../app/panel/shared';
import CardTable from './card-table';
import RpSelect from './rp-select';
import { AmountField, adsOf, meliQuote, meliReferences, parseAmount, PayField, pct, plain, ratesOf, taxStateOf, useSimulatorData, type CatalogRow, type MeliQuote, type SimulatorData } from './simulator-shared';
import { pctShort, TaxActions, TaxConfirmedLine, TaxToggle, useTaxChange, useTaxExample } from './tax-notice';

type Item={id:string;name:string;quantity:number;cost:string;price:number};
const MELI='mercadolibre';
const ratio=(value:number|null)=>value===null?'—':`${value.toFixed(2).replace('.',',')}x`;
const STORAGE='rentia-simulador';
const shortDate=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(value));

// Simulador de lanzamiento: cuánto deja un producto nuevo o un combo antes de subirlo.
export default function LaunchSimulator({money,canManage}:{money:(value:number)=>string;canManage:boolean}) {
  const [reload,setReload]=useState(0);
  useTaxChange(()=>setReload(value=>value+1));
  const {data,error}=useSimulatorData(reload);
  const head=<div className="p-head"><div><div className="p-eyebrow">ANTES DE LANZAR</div><h1 data-i18n-group="">Simulador de <em>lanzamiento</em></h1><p>Cargá el precio y el costo de un producto nuevo o de un combo y mirá cuánto te deja de verdad, con las comisiones, impuestos y envíos reales de tu tienda.</p></div></div>;
  if(error&&!data)return <>{head}<div className="p-card p-empty">No pudimos cargar tus costos de los últimos 60 días. Probá de nuevo en unos minutos.</div></>;
  if(!data)return <>{head}<div className="p-card p-empty">Buscando tus costos reales…</div></>;
  if(!data.channels.length&&!meliReferences(data.catalog).length)return <>{head}<div className="p-card p-empty">Necesitamos ventas de los últimos 60 días para conocer tus comisiones, impuestos y envíos.</div></>;
  return <>{head}<Simulator data={data} money={money} canManage={canManage}/></>;
}

function Simulator({data,money,canManage}:{data:SimulatorData;money:(value:number)=>string;canManage:boolean}) {
  const unit=useMoneyUnit()();
  const references=useMemo(()=>meliReferences(data.catalog),[data.catalog]);
  // Mercado Libre está siempre que haya publicaciones, aunque no se haya vendido en 60 días: usa su tarifa oficial.
  const channels=useMemo(()=>{
    const list=data.channels.map(row=>({provider:row.provider,label:row.label,orders:row.orders}));
    return references.length&&!list.some(row=>row.provider===MELI)?[...list,{provider:MELI,label:'Mercado Libre',orders:0}]:list;
  },[data.channels,references]);
  const [name,setName]=useState('Producto nuevo');
  const [channel,setChannel]=useState(channels[0].provider);
  const [price,setPrice]=useState('');
  const [priceTouched,setPriceTouched]=useState(false);
  const [cost,setCost]=useState('');
  const [items,setItems]=useState<Item[]>([]);
  const [discount,setDiscount]=useState('0');
  const [freeShipping,setFreeShipping]=useState(true);
  const [pay,setPay]=useState('average');
  const [surcharge,setSurcharge]=useState('0');
  const [adsOn,setAdsOn]=useState(true);
  const [adsText,setAdsText]=useState<string|null>(null);
  const [reference,setReference]=useState<string|null>(null);
  const [meliType,setMeliType]=useState<string|null>(null);
  const [units,setUnits]=useState('');
  const [extra,setExtra]=useState('');
  const [target,setTarget]=useState('20');
  const [query,setQuery]=useState('');
  const [addTax,setAddTax]=useState(true);
  const [example]=useTaxExample();

  const known=channels.some(row=>row.provider===channel)?channel:channels[0].provider;
  const isMeli=known===MELI,meliItem=references.some(row=>row.item===reference)?reference:references[0]?.item??null;
  const unitCost=items.length?items.reduce((sum,item)=>sum+parseAmount(item.cost)*item.quantity,0):parseAmount(cost);
  const separate=items.reduce((sum,item)=>sum+item.price*item.quantity,0);
  const adsAverage=(provider:string)=>adsOf(data,provider);
  const adsFor=(provider:string)=>!adsOn?0:adsText!==null&&provider===known?parseAmount(adsText):adsAverage(provider);
  const input=(provider:string):SimulationInput=>({price:parseAmount(price),unitCost,discount:Math.min(95,parseAmount(discount)),freeShipping,installmentSurcharge:pay==='custom'&&provider===known?parseAmount(surcharge):0,adCost:adsFor(provider)});
  const base=input(known),listPrice=finalPrice(base),ready=base.price>0;

  // Tarifa de Mercado Libre para este precio (también para comparar canales).
  const [meli,setMeli]=useState<{key:string;quote:MeliQuote|null;error:string}|null>(null);
  const meliPrice=Math.round(listPrice*100)/100,meliKey=meliItem&&meliPrice>0?`${meliItem}|${meliPrice}|${freeShipping}|${meliType||''}`:'';
  useEffect(()=>{
    if(!meliKey||!meliItem)return;
    let cancelled=false;
    const timer=window.setTimeout(()=>{meliQuote(meliItem,meliPrice,freeShipping,meliType).then(quote=>{if(!cancelled)setMeli({key:meliKey,quote,error:''});}).catch((reason:Error)=>{if(!cancelled)setMeli({key:meliKey,quote:null,error:reason.message});});},450);
    return ()=>{cancelled=true;window.clearTimeout(timer);};
  },[meliKey,meliItem,meliPrice,freeShipping,meliType]);
  const quote=meli&&meli.key===meliKey?meli.quote:null,meliError=meli&&meli.key===meliKey?meli.error:'';

  const simulate=(provider:string,tax=addTax):SimulationResult|null=>{
    const rates=ratesOf(data,provider,{example,addTax:tax,pay:provider===known?pay:undefined});
    if(provider===MELI&&references.length)return quote?simulateMeliLaunch(input(provider),quote.side,rates):null;
    return simulateLaunch(input(provider),rates);
  };
  const rates=ratesOf(data,known,{example,addTax,pay}),average=ratesOf(data,known,{example,addTax}).commissionRate;
  const taxState=taxStateOf(data,known),taxSetup=data.taxSetup;
  const result=ready?simulate(known):null;
  const shownCosts=result?roundAccount(result.price,result.lines.map(line=>-line.amount),result.profit,unit).costs:[];
  const options=isMeli?[]:payOptions(data.lines,known);

  // Precio para el margen buscado. En Mercado Libre hay que pedirle la tarifa de cada precio que se prueba.
  const goal=parseAmount(target)/100;
  const [meliTarget,setMeliTarget]=useState<{key:string;price:number|null}|null>(null);
  const targetKey=isMeli&&quote&&meliItem?[meliKey,goal,unitCost,base.discount,base.adCost,rates.taxRate].join('|'):'';
  useEffect(()=>{
    if(!targetKey||!quote||!meliItem)return;
    let cancelled=false;
    const timer=window.setTimeout(()=>{meliPriceForMargin(goal,{price:0,unitCost,discount:base.discount,freeShipping,installmentSurcharge:0,adCost:base.adCost},rates,quote.side,value=>meliQuote(meliItem,value,freeShipping,meliType).then(row=>row.side)).catch(()=>null).then(value=>{if(!cancelled)setMeliTarget({key:targetKey,price:value});});},600);
    return ()=>{cancelled=true;window.clearTimeout(timer);};
    // eslint-disable-next-line react-hooks/exhaustive-deps -- targetKey junta todo lo que cambia el resultado
  },[targetKey]);
  const targetPrice=isMeli?(meliTarget?.key===targetKey?meliTarget.price:undefined):ready?priceForMargin(goal,base,rates):null;

  // El mismo producto en cada canal, para ver dónde deja más. Con pocas ventas no compite.
  const comparison=ready&&channels.length>1?channels.map(row=>({...row,sim:simulate(row.provider),reliable:row.provider===MELI?references.length>0||row.orders>=MIN_ORDERS:row.orders>=MIN_ORDERS})).sort((a,b)=>(b.sim?.profit??-Infinity)-(a.sim?.profit??-Infinity)):[];
  const winner=bestChannel(comparison.flatMap(row=>row.sim?[{provider:row.provider,profit:row.sim.profit,reliable:row.reliable}]:[]));

  const plan={units:Math.floor(parseAmount(units)),extra:parseAmount(extra)};

  // Buscador de productos: cada uno que se suma va al combo.
  const words=plain(query.trim());
  const matches=words.length<2?[]:data.catalog.filter(row=>plain(`${row.product_name} ${row.sku||''}`).includes(words)).sort((a,b)=>b.units_sold-a.units_sold).slice(0,6);
  const channelName=(provider:string)=>channels.find(row=>row.provider===provider)?.label||(provider===MELI?'Mercado Libre':provider==='tiendanube'?'Tiendanube':provider==='shopify'?'Shopify':provider);
  const updateItems=(next:Item[],retitle=true)=>{
    setItems(next);
    if(retitle&&next.length)setName((next.length===1&&next[0].quantity===1?next[0].name:`Combo: ${next.map(item=>`${item.quantity>1?`${item.quantity} × `:''}${item.name}`).join(' + ')}`).slice(0,60));
    if(!priceTouched)setPrice(next.length?priceInputText(next.reduce((sum,item)=>sum+item.price*item.quantity,0)):'');
  };
  const pick=(row:CatalogRow)=>{
    const id=`${row.provider}:${row.external_variant_id}`,exists=items.some(item=>item.id===id);
    updateItems(exists?items.map(item=>item.id===id?{...item,quantity:item.quantity+1}:item):[...items,{id,name:row.product_name,quantity:1,cost:row.cost_source==='sin_costo'?'':priceInputText(row.effective_cost),price:row.price}].slice(0,20));
    // El primer producto define el canal; en Mercado Libre, su propia publicación es la referencia.
    if(!items.length&&channels.some(item=>item.provider===row.provider)){setChannel(row.provider);setPay('average');setAdsText(null);}
    const twin=row.provider===MELI?row.external_variant_id.split(':')[0]:row.sku?references.find(item=>item.sku===row.sku)?.item:undefined;
    if(!items.length&&twin){setReference(twin);setMeliType(null);}
    setQuery('');
  };

  // Escenarios guardados en la cuenta. Los que estaban en este navegador se pasan una vez.
  const [saved,setSaved]=useState<SavedScenario[]>([]);
  const [saveState,setSaveState]=useState<'idle'|'saving'|'saved'|'error'|'full'>('idle');
  const send=(method:'POST'|'DELETE',body:unknown)=>fetch('/api/simulations',{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  useEffect(()=>{
    let cancelled=false;
    void (async()=>{
      const old=canManage?(()=>{try{return oldScenarios(window.localStorage.getItem(STORAGE));}catch{return [];}})():[];
      let response=old.length?await send('POST',{scenarios:[...old].reverse()}):null;
      if(response?.ok)try{window.localStorage.removeItem(STORAGE);}catch{/* sin almacenamiento */}
      else response=await fetch('/api/simulations',{cache:'no-store'});
      if(response.ok){const body=await response.json() as {scenarios:SavedScenario[]};if(!cancelled)setSaved(body.scenarios);}
    })().catch(()=>undefined);
    return ()=>{cancelled=true;};
  },[canManage]);
  const save=async()=>{
    if(!result)return;
    setSaveState('saving');
    const scenario:ScenarioData={name:name.trim().slice(0,60)||'Escenario',channel:known,input:{price:base.price,unitCost,discount:base.discount,freeShipping,installmentSurcharge:base.installmentSurcharge},pay,ads:{on:adsOn,cost:adsText===null?null:parseAmount(adsText)},
      items:items.map(item=>({id:item.id.slice(0,120),name:item.name.slice(0,200),quantity:item.quantity,cost:parseAmount(item.cost),price:item.price})),meli:isMeli&&meliItem?{item:meliItem,type:meliType}:null,plan,result:{price:result.price,profit:result.profit,profitAfterAds:result.profitAfterAds}};
    try{const response=await send('POST',{scenarios:[scenario]});if(response.ok){setSaved((await response.json()).scenarios);setSaveState('saved');window.setTimeout(()=>setSaveState('idle'),2500);}else setSaveState(response.status===409?'full':'error');}catch{setSaveState('error');}
  };
  const remove=async(id:number)=>{try{const response=await send('DELETE',{id});if(response.ok){setSaved((await response.json()).scenarios);setSaveState('idle');}else setSaveState('error');}catch{setSaveState('error');}};
  const load=(row:SavedScenario)=>{
    setName(row.name);setChannel(row.channel);setPrice(priceInputText(row.input.price));setPriceTouched(true);setCost(priceInputText(row.input.unitCost));setDiscount(priceInputText(row.input.discount));setFreeShipping(row.input.freeShipping);
    setPay(row.pay);setSurcharge(priceInputText(row.input.installmentSurcharge));setAdsOn(row.ads.on);setAdsText(row.ads.cost===null?null:priceInputText(row.ads.cost));setItems(row.items.map(item=>({...item,cost:priceInputText(item.cost)})));
    if(row.meli){setReference(row.meli.item);setMeliType(row.meli.type);}
    setUnits(row.plan.units?priceInputText(row.plan.units):'');setExtra(row.plan.extra?priceInputText(row.plan.extra):'');
    document.querySelector('.p-simGrid')?.scrollIntoView({behavior:'smooth',block:'start'});
  };
  // Con las tasas de hoy; los de Mercado Libre, con la tarifa del día en que se guardaron.
  const savedResult=(row:SavedScenario):{price:number;profit:number;profitAfterAds:number;date:string|null}|null=>{
    if(row.channel===MELI||!data.channels.some(item=>item.provider===row.channel))return row.result?{...row.result,date:row.savedAt}:null;
    return {...simulateLaunch({...row.input,adCost:row.ads.on?row.ads.cost??adsAverage(row.channel):0},ratesOf(data,row.channel,{example,addTax,pay:row.pay})),date:null};
  };

  const verdict=result&&(result.ads>0?{good:result.profitAfterAds>0,amount:Math.abs(result.profitAfterAds)}:{good:result.profit>0,amount:Math.abs(result.profit)});
  // Varias unidades en la misma compra: un solo envío y una sola publicidad.
  const storeRow=data.channels.find(row=>row.provider===known),several=result&&!isMeli&&items.length<=1&&(items[0]?.quantity??1)===1?usualUnits(storeRow,result.price):null;
  const together=several?simulateLaunch({...base,price:base.price*several,unitCost:unitCost*several},rates):null;
  // Con la compra promedio de la tienda: cada unidad carga solo su parte del envío y de la publicidad.
  const launch=result&&plan.units>0?launchPlan(plan,unitCost,together&&several?together.profitAfterAds/several:result.profitAfterAds):null;
  const swapType=otherListingType(quote?.listing.listingType??null);
  return <>
    <div className="p-simGrid">
      <div className="p-card p-reveal">
        <span className="p-eyebrowS">PRODUCTO NUEVO O COMBO</span>
        {data.catalog.length>0&&<div className="p-simPick">
          <label className="p-field" style={{marginTop:10}}><span className="p-fieldLabel">{items.length?'Sumar otro producto al combo':'Partir de productos de tu tienda'} <small className="p-sub">(opcional)</small></span><span className="p-input"><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscá por nombre o SKU" aria-label="Buscar producto"/></span></label>
          {matches.length>0&&<ul className="p-simMatches">{matches.map(row=><li key={`${row.provider}:${row.external_variant_id}`}><button type="button" onClick={()=>pick(row)}><span><span translate="no">{row.product_name}</span><small className="p-sub"> · {channelName(row.provider)}</small></span><b className="p-mono">{money(row.price)}</b></button></li>)}</ul>}
          {words.length>=2&&!matches.length&&<small className="p-sub">No encontramos productos con esa búsqueda.</small>}
        </div>}
        {items.length>0&&<ul className="p-simu-items">{items.map(item=><li key={item.id}>
          <span className="p-simu-itemName" translate="no" title={item.name}>{item.name}</span>
          <span className="p-simu-qty"><button type="button" onClick={()=>updateItems(items.map(row=>row.id===item.id?{...row,quantity:Math.max(1,row.quantity-1)}:row))} aria-label="Una unidad menos" disabled={item.quantity<=1}>−</button><b className="p-mono">{item.quantity}</b><button type="button" onClick={()=>updateItems(items.map(row=>row.id===item.id?{...row,quantity:Math.min(999,row.quantity+1)}:row))} aria-label="Una unidad más">+</button></span>
          <label className="p-input p-simu-itemCost"><b className="p-simAffix">$</b><input inputMode="decimal" value={item.cost} placeholder="Costo" aria-label="Costo por unidad" onChange={event=>updateItems(items.map(row=>row.id===item.id?{...row,cost:event.target.value.replace(/[^\d.,]/g,'')}:row),false)}/></label>
          <button type="button" className="p-iconBtn" onClick={()=>updateItems(items.filter(row=>row.id!==item.id))} aria-label="Sacar del combo"><X className="p-i" aria-hidden="true"/></button>
        </li>)}</ul>}
        {items.some(item=>!parseAmount(item.cost))&&<p className="p-simu-warn">Falta el costo de un producto: sin eso, la ganancia sale más alta de lo que es.</p>}
        <label className="p-field" style={{marginTop:10}}><span className="p-fieldLabel">Nombre</span><span className="p-input"><input value={name} maxLength={60} onChange={event=>setName(event.target.value)}/></span></label>
        <div className="p-simTwo">
          <AmountField label="Precio de venta" value={price} onChange={value=>{setPrice(value);setPriceTouched(true);}} prefix="$" hint={items.length>1||items.some(item=>item.quantity>1)?`Por separado valen ${money(separate)}.`:null}/>
          {items.length?<div className="p-field"><span className="p-fieldLabel">Costo por unidad</span><span className="p-simu-sum p-mono">{money(unitCost)}</span><small className="p-sub">{items.length===1&&items[0].quantity===1?'Es el costo que figura arriba.':'Es la suma de los productos de arriba.'}</small></div>:<AmountField label="Costo por unidad" value={cost} onChange={setCost} prefix="$"/>}
        </div>
        <div className="p-simTwo">
          <label className="p-field"><span className="p-fieldLabel">Canal</span><span className="p-input"><RpSelect value={known} onChange={event=>{setChannel(event.target.value);setPay('average');setAdsText(null);}} aria-label="Canal">{channels.map(row=><option key={row.provider} value={row.provider}>{row.label}</option>)}</RpSelect></span></label>
          <AmountField label="Descuento de lanzamiento" value={discount} onChange={setDiscount} suffix="%"/>
        </div>
        {isMeli&&references.length>0?<>
          <label className="p-field"><span className="p-fieldLabel">Publicación parecida</span><span className="p-input"><RpSelect value={meliItem||''} onChange={event=>{setReference(event.target.value);setMeliType(null);}} aria-label="Publicación parecida">{references.map(row=><option key={row.item} value={row.item}>{row.name}</option>)}</RpSelect></span><small className="p-sub">Con su categoría y su peso le pedimos a Mercado Libre la comisión y el envío de este precio.</small></label>
          <div className="p-simTwo">
            {swapType&&<div className="p-field"><span className="p-fieldLabel">Tipo de publicación</span><span className="p-simToggle">{['gold_special','gold_pro'].map(code=><button type="button" key={code} className={(meliType||quote?.listing.listingType)===code?'p-on':''} onClick={()=>setMeliType(code===quote?.listing.listingType?null:code)}>{listingTypeShort(code)}</button>)}</span><small className="p-sub">Premium cobra más, pero ofrece cuotas sin interés.</small></div>}
            <div className="p-field"><span className="p-fieldLabel">Envío gratis</span>{quote?.side.mandatoryFree?<><span className="p-simu-sum">Sí, es obligatorio</span><small className="p-sub">{`Mercado Libre lo exige desde ${money(quote.threshold)}.`}</small></>:<span className="p-simToggle"><button type="button" className={freeShipping?'p-on':''} onClick={()=>setFreeShipping(true)}>Sí</button><button type="button" className={freeShipping?'':'p-on'} onClick={()=>setFreeShipping(false)}>No</button></span>}</div>
          </div>
        </>:<>
          <div className="p-simTwo">
            <PayField options={options} average={average} value={pay} onChange={setPay} custom/>
            <div className="p-field"><span className="p-fieldLabel">Envío gratis</span><span className="p-simToggle"><button type="button" className={freeShipping?'p-on':''} onClick={()=>setFreeShipping(true)}>Sí</button><button type="button" className={freeShipping?'':'p-on'} onClick={()=>setFreeShipping(false)}>No</button></span><small className="p-sub">{freeShipping?`Envío promedio: ${money(rates.shippingPerOrder)}`:'Lo paga el cliente'}</small></div>
          </div>
          {pay==='custom'&&<AmountField label="Recargo por esas cuotas" value={surcharge} onChange={setSurcharge} suffix="%" hint="Se suma a tu comisión promedio."/>}
        </>}
        <div className="p-simu-ads">
          <TaxToggle on={adsOn} onChange={setAdsOn} label="Restar la publicidad"/>
          {adsOn&&<AmountField label="Publicidad por venta" value={adsText??priceInputText(adsAverage(known))} onChange={setAdsText} prefix="$" hint={adsAverage(known)?`En los últimos 60 días gastaste ${money(adsAverage(known))} por cada venta.`:'No tuviste publicidad en este canal en los últimos 60 días.'}/>}
        </div>
        {isMeli?(channels.find(row=>row.provider===MELI)?.orders===0&&<p className="p-sub p-simu-foot">No vendiste en Mercado Libre en los últimos 60 días: usamos su tarifa oficial de hoy.</p>):<p className="p-sub p-simu-foot">Tasas reales de {channels.find(row=>row.provider===known)!.label} en los últimos 60 días ({rates.orders.toLocaleString('es-AR')} órdenes): comisiones {pct(average)}{taxState?'':`, impuestos ${pct(rates.taxRate)}`}{rates.otherRate?`, otros costos ${pct(rates.otherRate)}`:''}.</p>}
      </div>
      <div className="p-card p-reveal" style={{'--i':1} as CSSProperties}>
        <span className="p-eyebrowS">RESULTADO</span>
        {!ready?<div className="p-simEmpty">
          <img src="/mascota/canguro-busca-lupa-oscuro.svg" alt="Renti" width={96} height={120}/>
          <div><b>Cargá el precio y el costo</b><p className="p-sub">O elegí productos de tu tienda para partir de sus números. Vas a ver:</p>
            <ul><li>Cuánto te queda por venta, con y sin publicidad</li><li>Lo máximo que podés gastar en publicidad por venta</li><li>Cuántas unidades tenés que vender para recuperar lo que invertís</li>{channels.length>1&&<li>En qué canal te deja más</li>}</ul></div>
        </div>:!result?<p className="p-empty">{meliError||'Consultando las tarifas de Mercado Libre…'}</p>:<>
          <div className={`p-simu-verdict ${verdict!.good?'p-simu-good':'p-simu-bad'}`}>
            <h3>{several?(verdict!.good?`Ganás ${money(verdict!.amount)} si te compran 1 unidad`:`Perdés ${money(verdict!.amount)} si te compran 1 unidad`):verdict!.good?`Ganás ${money(verdict!.amount)} por venta`:`Perdés ${money(verdict!.amount)} por venta`}</h3>
            {together&&several&&<p className="p-simu-together">{together.profitAfterAds>0?`Tu venta promedio es de ${money(storeRow!.revenue/storeRow!.orders)}: si te compran ${several} unidades juntas, ganás ${money(together.profitAfterAds)}.`:`Tu venta promedio es de ${money(storeRow!.revenue/storeRow!.orders)}: aunque te compren ${several} unidades juntas, perdés ${money(-together.profitAfterAds)}.`}</p>}
            {result.ads>0?<p>{result.profitAfterAds>0?`Ya restamos ${money(result.ads)} de publicidad.`:result.profit>0?`Sin publicidad te quedan ${money(result.profit)}: para no perder, no gastes más que eso en publicidad por venta.`:'Pierde plata aunque no hagas publicidad: subí el precio o bajá el costo.'}</p>:<p>{result.profit>0?'Es sin contar la publicidad.':'Pierde plata aunque no hagas publicidad: subí el precio o bajá el costo.'}</p>}
          </div>
          <div className="p-simResults">
            <div><small>Antes de la publicidad</small><b className={`p-mono ${result.profit<0?'p-neg':'p-pos'}`}>{money(result.profit)}</b><small className="p-sub">{`${pct(result.margin)} del precio`}</small></div>
            <div><small>Máximo a gastar en publicidad por venta</small><b className="p-mono">{money(result.maxCpa)}</b><small className="p-sub">{result.profit>0?`ROAS de equilibrio: ${ratio(result.breakEvenRoas)}`:'No deja margen'}</small></div>
          </div>
          <ul className="p-simLines"><li><span>Precio{base.discount?` con ${pctShort(base.discount)} de descuento`:''}</span><span className="p-mono">{money(result.price)}</span></li>{result.lines.map((line,index)=>line.key==='taxes'&&taxState?<li key={line.key} className={taxState==='pending'?'p-tax-line':undefined}><span>{taxState==='pending'?<>Impuestos {addTax?`(${pctShort(example)} de ejemplo)`:<span className="p-chip p-a" style={{marginLeft:6}}>Sin cargar</span>}</>:taxState==='zero'?'Impuestos (no pagás por venta)':`Impuestos (${pctShort(taxSetup!.percent)})`}</span><span className="p-mono">{money(-shownCosts[index]+0)}</span></li>:<li key={line.key}><span>{line.label}</span><span className="p-mono">{money(-shownCosts[index]+0)}</span></li>)}<li className="p-simTotal"><span>Te queda</span><span className="p-mono">{money(result.profit)}</span></li>{result.ads>0&&<><li><span>Publicidad</span><span className="p-mono">{money(-result.ads)}</span></li><li className="p-simTotal"><span>Después de la publicidad</span><span className={`p-mono ${result.profitAfterAds<0?'p-neg':''}`}>{money(result.profitAfterAds)}</span></li></>}</ul>
          {isMeli&&quote&&!quote.side.shippingKnown&&<p className="p-sub">No pudimos cotizar el envío con Mercado Libre: lo contamos en cero.</p>}
          {taxState==='pending'?<div className="p-tax-note">
            <div className="p-note p-warn">No cargaste Ingresos Brutos ni otros impuestos: tu ganancia real es menor. Con {pctShort(example)} te quedan <b>{money(simulate(known,true)!.profit)}</b> en vez de {money(simulate(known,false)!.profit)} por venta.</div>
            <TaxToggle on={addTax} onChange={setAddTax} label={`Sumar ${pctShort(example)} de ejemplo a esta simulación`}/>
            <div style={{marginTop:12}}><TaxActions money={money}/></div>
          </div>:taxState?<div className="p-tax-note"><TaxConfirmedLine setup={taxSetup!} money={money}/></div>:null}
          <div className="p-simTarget"><span>¿Qué precio necesito para ganar</span><span className="p-input p-simPct"><input inputMode="decimal" value={target} onChange={event=>setTarget(event.target.value.replace(/[^\d.,]/g,''))} aria-label="Margen buscado"/><b className="p-simAffix">%</b></span><span>?</span><b className="p-mono">{targetPrice===undefined?'Calculando…':targetPrice?money(targetPrice):'No se puede con estos costos'}</b></div>
          <p className="p-sub p-simu-small">{result.ads>0?'Ya cuenta la publicidad por venta.':'Es sin contar la publicidad.'}</p>
          {comparison.length>1&&<div className="p-simCompare"><span className="p-eyebrowS">SI LO VENDÉS EN…</span><ul>{comparison.map(row=><li key={row.provider} className={row.provider===winner?'p-on':undefined}><span>{row.label}{row.provider===winner?<small className="p-chip p-g">Te deja más</small>:!row.reliable?<small className="p-chip">{row.orders===1?'1 sola venta':`Solo ${row.orders} ventas`}</small>:null}</span><span className={`p-mono ${row.sim&&row.sim.profit<0?'p-neg':''}`}>{row.sim?money(row.sim.profit):meliError?'—':'…'}</span><span className="p-mono p-sub">{row.sim?pct(row.sim.margin):''}</span></li>)}</ul><p className="p-sub p-simu-small">Es lo que te queda por venta antes de la publicidad.</p></div>}
          {channels.length===1&&<p className="p-sub p-simu-foot">Cuando tengas ventas en otro canal (por ejemplo, Mercado Libre), te mostramos en cuál te deja más.</p>}
          {canManage&&<button type="button" className="p-btn p-primary p-small" style={{marginTop:14}} disabled={saveState==='saving'} onClick={()=>void save()}>{saveState==='saving'?'Guardando…':saveState==='saved'?'Guardado':'Guardar escenario'}</button>}
          {saveState==='full'&&<p className="p-simu-warn" role="alert">{`Ya tenés ${MAX_SCENARIOS} escenarios guardados: borrá alguno para guardar otro.`}</p>}
          {saveState==='error'&&<p className="p-simu-warn" role="alert">No pudimos guardar el cambio. Probá de nuevo en unos minutos.</p>}
        </>}
      </div>
    </div>
    {result&&<div className="p-card p-reveal p-simu-plan">
      <div><span className="p-eyebrowS">LO QUE VAS A INVERTIR</span><h3>¿Cuánto tenés que vender para recuperarlo?</h3>
        <div className="p-simTwo"><AmountField label="Unidades que vas a comprar" value={units} onChange={setUnits} placeholder="Por ejemplo, 100"/><AmountField label="Otros gastos del lanzamiento" value={extra} onChange={setExtra} prefix="$" hint="Fotos, muestras, envases, diseño."/></div></div>
      {launch?<div className="p-simResults">
        <div><small>Invertís</small><b className="p-mono">{money(launch.investment)}</b><small className="p-sub">{`${plan.units.toLocaleString('es-AR')} unidades${plan.extra?' y los otros gastos':''}`}</small></div>
        <div><small>Lo recuperás vendiendo</small><b className={`p-mono ${launch.recover===null?'p-neg':'p-pos'}`}>{launch.recover===null?'No alcanza':launch.recover===1?'1 unidad':`${launch.recover.toLocaleString('es-AR')} unidades`}</b><small className="p-sub">{launch.recover===null?'Ni vendiendo todo recuperás la plata.':`Es el ${pct(launch.recover/plan.units)} de lo que comprás.`}</small></div>
        <div><small>Si vendés todo</small><b className={`p-mono ${launch.total<0?'p-neg':'p-pos'}`}>{money(launch.total)}</b><small className="p-sub">{launch.total<0?'es lo que perdés':'es lo que ganás'}</small></div>
      </div>:<p className="p-sub">Cargá cuántas unidades vas a comprar.</p>}
      {launch&&several&&<p className="p-sub p-simu-planNote">{`Contamos ${several} unidades por compra, como en tu venta promedio.`}</p>}
    </div>}
    {saved.length>0&&<div className="p-card p-reveal" style={{marginTop:16}}>
      <div className="p-cardHead"><div><span className="p-eyebrowS">ESCENARIOS GUARDADOS</span><h3>Para comparar antes de decidir</h3></div><span className="p-sub">Los ve todo tu equipo</span></div>
      <CardTable><table><thead><tr><th>Escenario</th><th>Canal</th><th className="p-r">Precio</th><th className="p-r">Antes de publicidad</th><th className="p-r">Después de publicidad</th><th className="p-r">Margen</th>{canManage&&<th/>}</tr></thead><tbody>
        {saved.map(row=>{const sim=savedResult(row);return <tr key={row.id}>
          <td><button type="button" className="p-linkBtn" onClick={()=>load(row)} translate="no">{row.name}</button></td><td>{channelName(row.channel)}{sim?.date?<small className="p-sub"> {`(tarifa del ${shortDate(sim.date)})`}</small>:null}</td>
          <td className="p-r p-mono">{sim?money(sim.price):'—'}</td><td className={`p-r p-mono ${sim&&sim.profit<0?'p-neg':''}`}>{sim?money(sim.profit):'—'}</td><td className={`p-r p-mono ${sim&&sim.profitAfterAds<0?'p-neg':''}`}>{sim&&row.ads.on?money(sim.profitAfterAds):'—'}</td><td className="p-r p-mono">{sim&&sim.price>0?pct(sim.profit/sim.price):'—'}</td>
          {canManage&&<td className="p-r"><button type="button" className="p-iconBtn" onClick={()=>void remove(row.id)} aria-label="Borrar escenario"><Trash2 className="p-i" aria-hidden="true"/></button></td>}
        </tr>;})}
      </tbody></table></CardTable>
    </div>}
  </>;
}
