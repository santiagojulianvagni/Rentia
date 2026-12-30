'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, Ship } from 'lucide-react';
import { fileNameIn, panelLanguage, sayIn } from '../../lib/download-language';
import { importBook } from '../../lib/import-book';
import { importExample } from '../../lib/import-example';
import { importLate, importTotals, paymentName, type ImportInput, type ImportRecord } from '../../lib/imports';
import { argentinaDay } from '../../lib/local-date';
import type { StockLink } from '../../lib/inventory-plan';
import { saleCostsByChannel } from '../../lib/stock-exit';
import { mergeLinkedStock, stockParts } from '../../lib/stock-packs';
import { paceByProduct, type StockPace } from '../../lib/stock-pace';
import { xlsxBook } from '../../lib/xlsx-file';
import type { ProductAnalyticsRow } from '../../app/panel/shared';
import ImportCard, { type ImportActions } from './import-card';
import type { CostChoice } from './import-cost';
import ImportForm from './import-form';
import { amountText, emptyDraft, IMPORT_ERRORS, isOverdue, longDay, shortDay, toDraft, today, type ImportDraft, type ImportProduct, type ImportSale, type Money } from './import-shared';
import { confirmDialog } from './rp-confirm';
import '../../app/panel/area-productos.css';
import '../../app/panel/area-importaciones.css';

// Importaciones: cada compra al exterior con sus productos y sus pagos, en dólares o en pesos. Rentia calcula cuánto
// sale cada unidad puesta acá, lo usa como costo del producto desde el día que elijas y avisa los pagos que vienen.
type CostRow={variant_id:number;product_name:string;sku:string|null;provider:string;price:number;effective_cost:number;stock:number|null;image_url:string|null;rentia_archived:number;cost_since?:string|null;cost_before?:number|null};
type Filter='todas'|'plan'|'camino'|'recibidas';
const PACE_DAYS=30,AVERAGE_FROM=3;
const FILTERS:[Filter,string][]=[['todas','Todas'],['plan','En evaluación'],['camino','En camino'],['recibidas','Recibidas']];
const stateOf=(item:ImportRecord):Filter=>item.planned?'plan':item.received?'recibidas':'camino';
// El ejemplo se puede ocultar; queda anotado en este navegador.
const EXAMPLE_KEY='rentia-importaciones-ejemplo';
const exampleHidden=()=>{try{return typeof window!=='undefined'&&window.localStorage.getItem(EXAMPLE_KEY)==='oculto';}catch{return false;}};
const getJson=<T,>(url:string)=>fetch(url,{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<T>:null).catch(()=>null);
const input=(item:ImportRecord):ImportInput=>({name:item.name,lines:item.lines,split:item.split,planned:item.planned,arrivalDate:item.arrivalDate,received:item.received,receivedOn:item.receivedOn,recoversIva:item.recoversIva,payments:item.payments});

type Props={money:Money;canManage:boolean;usdRate:number|null;adRate?:number;onCostApplied:()=>Promise<unknown>;onChanged?:()=>void;onNavigate?:(section:string)=>void};
export default function Imports({money,canManage,usdRate,adRate=0,onCostApplied,onChanged,onNavigate}:Props) {
  const [imports,setImports]=useState<ImportRecord[]|null>(null),[mono,setMono]=useState<boolean|null>(null);
  const [products,setProducts]=useState<ImportProduct[]>([]),[links,setLinks]=useState<StockLink[]>([]);
  const [rows,setRows]=useState<ProductAnalyticsRow[]>([]),[yearRows,setYearRows]=useState<ProductAnalyticsRow[]|null>(null),[pace,setPace]=useState<StockPace>({});
  const [failed,setFailed]=useState(false),[filter,setFilter]=useState<Filter>('todas');
  const [editing,setEditing]=useState<{id:number|'new';draft:ImportDraft}|null>(null);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[notice,setNotice]=useState('');

  const [hidden,setHidden]=useState(exampleHidden);
  const showExample=(show:boolean)=>{setHidden(!show);try{if(show)window.localStorage.removeItem(EXAMPLE_KEY);else window.localStorage.setItem(EXAMPLE_KEY,'oculto');}catch{/* sin guardado: vale por esta visita */}};

  const loadProducts=useCallback(()=>getJson<{products?:CostRow[]}>('/api/costs/products').then(data=>{
    if(data?.products)setProducts(data.products.filter(row=>!row.rentia_archived).map(row=>({variantId:Number(row.variant_id),name:row.product_name,sku:row.sku,provider:row.provider,price:Number(row.price)||0,cost:Number(row.effective_cost)||0,stock:row.stock===null?null:Number(row.stock),image:row.image_url,until:row.cost_since&&Number(row.cost_before)>0?{day:argentinaDay(row.cost_since),cost:Number(row.cost_before)}:null})));
  }),[]);
  useEffect(()=>{
    let cancelled=false;
    getJson<{imports:ImportRecord[];mono:boolean|null}>('/api/imports').then(data=>{if(cancelled)return;if(!data)return setFailed(true);setImports(data.imports);setMono(data.mono??null);});
    void loadProducts();
    getJson<{links?:StockLink[]}>('/api/products/stock-links').then(data=>{if(!cancelled&&data?.links)setLinks(data.links);});
    getJson<{products?:ProductAnalyticsRow[]}>(`/api/products/analytics?days=${PACE_DAYS}`).then(data=>{if(!cancelled&&data?.products)setRows(data.products.filter(row=>!row.rentia_archived));});
    getJson<{pace?:StockPace}>('/api/inventory').then(data=>{if(!cancelled&&data?.pace)setPace(data.pace);});
    return ()=>{cancelled=true;};
  },[loadProducts]);

  // Si en un canal no hubo ventas en 30 días, sus comisiones y su envío salen del último año.
  const wanted=useMemo(()=>new Set((imports||[]).filter(item=>!item.received).flatMap(item=>item.lines.map(line=>line.variantId!==null?products.find(row=>row.variantId===line.variantId)?.provider:rows[0]?.provider))),[imports,products,rows]);
  const monthCosts=useMemo(()=>saleCostsByChannel(rows),[rows]);
  const needYear=rows.length>0&&yearRows===null&&[...wanted].some(provider=>provider&&!monthCosts.has(provider));
  useEffect(()=>{
    if(!needYear)return;
    let cancelled=false;
    getJson<{products?:ProductAnalyticsRow[]}>('/api/products/analytics?days=365').then(data=>{if(!cancelled)setYearRows(data?.products||[]);});
    return ()=>{cancelled=true;};
  },[needYear]);

  const byId=useMemo(()=>new Map(products.map(item=>[item.variantId,item])),[products]);
  const sales=useMemo(()=>{
    const costs=new Map([...saleCostsByChannel(yearRows||[]),...monthCosts]),merged=new Map(mergeLinkedStock(rows,links).map(row=>[row.variant_id,row])),long=paceByProduct(rows,links,pace),parts=stockParts(rows,links);
    return new Map(rows.map(row=>{
      // El ritmo y el stock son los del producto del que sale: suman todas sus publicaciones.
      const own=parts.get(row.variant_id),root=own?.length===1?own[0]:{variantId:row.variant_id,units:1},source=merged.get(root.variantId),recent=(source?.units_sold||0)/PACE_DAYS;
      const average=row.units_sold>=AVERAGE_FROM,price=average?row.revenue/row.units_sold:Number(row.price)||null;
      return [row.variant_id,{price,average,perDay:(recent>0?recent:(long.get(root.variantId)?.units90||0)/90)/root.units,stock:Math.max(0,Number(source?.stock)||0)/root.units,costs:costs.get(row.provider)} satisfies ImportSale];
    }));
  },[rows,yearRows,monthCosts,links,pace]);

  const summary=useMemo(()=>{
    const list=(imports||[]).filter(item=>!item.planned),day=today();
    const all=list.map(item=>importTotals(item,usdRate)),onTheWay=list.filter(item=>!item.received);
    const next=list.flatMap(item=>item.payments.filter(payment=>!payment.paid&&payment.amount>0).map(payment=>({item,payment}))).sort((a,b)=>(a.payment.date||'9999').localeCompare(b.payment.date||'9999'))[0]||null;
    const arriving=onTheWay.filter(item=>item.arrivalDate&&item.arrivalDate>=day).map(item=>item.arrivalDate!).sort()[0]||null;
    return {onTheWay:onTheWay.length,late:onTheWay.filter(item=>importLate(item,day)).length,arriving,pending:all.reduce((sum,totals)=>sum+(totals.pendingArs||0),0),paid:all.reduce((sum,totals,index)=>sum+(list[index].received?0:totals.paidArs||0),0),next,missingRate:all.some(totals=>totals.totalArs===null)};
  },[imports,usdRate]);
  const counts=useMemo(()=>new Map(FILTERS.map(([value])=>[value,(imports||[]).filter(item=>value==='todas'||stateOf(item)===value).length])),[imports]);
  const shown=(imports||[]).filter(item=>filter==='todas'||stateOf(item)===filter),example=useMemo(()=>importExample(today(),usdRate),[usdRate]);

  const problem=(code:string|undefined,base:string)=>IMPORT_ERRORS[code||'']||base;
  async function send(method:string,url:string,body:unknown):Promise<{data?:{import:ImportRecord;cost?:number};error?:string;day?:string}> {
    const response=await fetch(url,{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)}).catch(()=>null),data=await response?.json().catch(()=>null);
    return response?.ok?{data}:{error:data?.error||'network',day:data?.day};
  }
  const replace=(item:ImportRecord)=>{setImports(list=>(list||[]).map(row=>row.id===item.id?item:row));onChanged?.();};
  const start=(id:number|'new',item?:ImportRecord)=>{setEditing({id,draft:item?toDraft(item,mono):emptyDraft(mono)});setMessage('');setNotice('');};

  const actions:ImportActions={
    edit:item=>start(item.id,item),
    save:async(item,patch,done)=>{
      setBusy(true);setNotice('');
      const {data,error}=await send('PATCH','/api/imports',{...input(item),...patch,id:item.id});
      setBusy(false);
      if(!data){setNotice(problem(error,'No pudimos guardar el cambio. Intentá de nuevo.'));return false;}
      replace(data.import);if(done)setNotice(done);
      return true;
    },
    apply:async(item,choice:CostChoice)=>{
      const name=byId.get(choice.variantId)?.name||item.name;
      if(choice.mode==='todas'&&!await confirmDialog({title:'¿Cambiar el costo en todas las ventas?',message:'También cambia la ganancia de las ventas que ya hiciste. Si querés que el pasado quede igual, elegí "Usar el costo nuevo" con una fecha.',confirmLabel:'Cambiarlo en todas',cancelLabel:'Volver'}))return null;
      setBusy(true);setNotice('');
      const {data,error,day}=await send('POST','/api/imports/apply',{id:item.id,...choice});
      if(!data){setBusy(false);return error==='cost_from_too_early'&&day?`Ese producto ya tiene otro costo desde el ${longDay(day)}. Elegí esa fecha o una posterior.`:problem(error,'No pudimos cambiar el costo. Intentá de nuevo.');}
      replace(data.import);
      await Promise.all([loadProducts(),onCostApplied().catch(()=>undefined)]);
      setBusy(false);
      setNotice(choice.from?`Listo: ${name} cuesta ${money(data.cost||0)} por unidad desde el ${longDay(choice.from)}. Las ventas anteriores no cambiaron.`:`Listo: ${name} cuesta ${money(data.cost||0)} por unidad en todas las ventas.`);
      return null;
    },
  };
  async function submit(body:ImportInput) {
    if(!editing||busy)return;
    setBusy(true);setMessage('');
    const isNew=editing.id==='new',{data,error}=await send(isNew?'POST':'PATCH','/api/imports',isNew?body:{...body,id:editing.id});
    setBusy(false);
    if(!data){setMessage(problem(error,'No pudimos guardar la importación. Intentá de nuevo.'));return;}
    if(isNew){setImports(list=>[data.import,...(list||[])]);onChanged?.();}else replace(data.import);
    setEditing(null);setFilter('todas');setNotice(isNew?'Importación guardada.':'Cambios guardados.');
  }
  async function remove(id:number,name:string) {
    if(!await confirmDialog({title:`¿Borrar ${name}?`,message:'Se borran la importación y sus pagos. El costo que ya usaste en tus productos no cambia.',confirmLabel:'Borrar importación',cancelLabel:'Cancelar',danger:true}))return;
    setBusy(true);
    const {error}=await send('DELETE','/api/imports',{id});
    setBusy(false);
    if(error){setMessage('No pudimos borrar la importación.');return;}
    setImports(list=>(list||[]).filter(row=>row.id!==id));setEditing(null);setNotice('Importación borrada.');onChanged?.();
  }
  async function download() {
    const language=panelLanguage(),say=await sayIn(language),blob=new Blob([xlsxBook(importBook(imports||[],{usdRate,product:id=>byId.get(id)},say))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download=fileNameIn('rentia-importaciones.xlsx',language,say);document.body.append(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  const form=editing&&<ImportForm key={String(editing.id)} initial={editing.draft} isNew={editing.id==='new'} products={products} usdRate={usdRate} money={money} saving={busy} message={message} onSave={body=>void submit(body)} onClose={()=>setEditing(null)} onRemove={editing.id==='new'?undefined:()=>void remove(Number(editing.id),editing.draft.name)}/>;
  const next=summary.next,nextLate=Boolean(next&&isOverdue(next.payment));

  return <>
    <div className="p-head"><div><div className="p-eyebrow">COMPRAS AL EXTERIOR</div><h1 data-i18n-group="">Tus <em>importaciones</em></h1><p>Cargá qué traés y qué vas pagando. Te decimos cuánto te sale cada unidad puesta acá y si te conviene.</p></div>
      <div className="p-actions">{imports&&imports.length>0&&<button type="button" className="p-btn" onClick={()=>void download()}><Download className="p-i" aria-hidden="true"/> Descargar Excel</button>}{canManage&&!editing&&imports&&imports.length>0&&<button type="button" className="p-btn p-primary" onClick={()=>start('new')}><Plus className="p-i" aria-hidden="true"/> Nueva importación</button>}</div></div>
    {failed&&<div className="p-notice p-warning" role="alert"><div><b>No pudimos cargar tus importaciones</b><p>Recargá la página para intentar de nuevo.</p></div></div>}
    {!usdRate&&<div className="p-note">Sin cotización del dólar no podemos pasar los pagos en dólares a pesos. Revisá la cotización en Configuración.</div>}
    {notice&&<div className="p-note" role="status">{notice}</div>}
    {imports&&imports.length>0&&<div className="p-grid p-g3 p-im-kpis">
      <div className={`p-card p-kpi p-reveal ${summary.late?'p-tone-a':''}`}><small>En camino</small><b className="p-mono">{summary.onTheWay}</b><span className="p-sub">{summary.late?summary.late===1?'1 ya tendría que haber llegado':`${summary.late} ya tendrían que haber llegado`:summary.arriving?`La próxima llega el ${shortDay(summary.arriving)}`:summary.onTheWay?'Sin fecha de llegada':'No esperás nada'}</span></div>
      <div className="p-card p-kpi p-reveal"><small>Falta pagar</small><b className="p-mono">{money(summary.pending)}</b><span className="p-sub">{summary.missingRate?'Sin los pagos en dólares (falta la cotización)':summary.paid>0?`Ya pagaste ${money(summary.paid)} de lo que viene en camino`:'Con el dólar de hoy'}</span></div>
      <div className={`p-card p-kpi p-reveal ${nextLate?'p-tone-r':''}`}><small>Próximo pago</small><b className="p-mono">{next?amountText(next.payment,money):'—'}</b><span className="p-sub">{next?<><span>{paymentName(next.payment)}</span> · <span translate="no">{next.item.name}</span>{next.payment.date?<> · <span>{nextLate?`venció el ${shortDay(next.payment.date)}`:`vence el ${shortDay(next.payment.date)}`}</span></>:null}</>:'No hay pagos pendientes'}</span></div>
    </div>}
    {editing?.id==='new'&&form}
    {imports&&!imports.length&&!editing&&<>
      <div className="p-card p-reveal p-im-empty"><Ship aria-hidden="true"/><div><h3>Todavía no cargaste importaciones</h3><p>Poné qué productos vienen y cada pago: seña, saldo, flete e impuestos. También sirve antes de comprar, para ver si te conviene.</p></div>{canManage?<button type="button" className="p-btn p-primary" onClick={()=>start('new')}><Plus className="p-i" aria-hidden="true"/> Cargar mi primera importación</button>:<span className="p-sub">Las carga el propietario o un administrador.</span>}</div>
      <div className="p-im-example">{hidden?<button type="button" className="p-linkBtn" aria-expanded={false} onClick={()=>showExample(true)}>Ver un ejemplo</button>
        :<><span className="p-eyebrowS">EJEMPLO</span><p>Así se ve una importación cargada. Los datos son inventados y el ejemplo se va solo cuando cargues la primera.</p><button type="button" className="p-linkBtn" aria-expanded={true} onClick={()=>showExample(false)}>Ocultar ejemplo</button></>}</div>
      {!hidden&&<ImportCard item={example} all={[]} usdRate={usdRate||1450} products={new Map()} links={[]} sales={new Map()} adRate={0} money={money} canManage={false} busy={false}/>}
    </>}
    {imports&&[...counts].filter(([value,total])=>value!=='todas'&&total>0).length>1&&<div className="p-tabs p-im-filters" role="group" aria-label="Qué importaciones ver">{FILTERS.filter(([value])=>counts.get(value)).map(([value,label])=><button type="button" key={value} className={filter===value?'p-on':undefined} aria-pressed={filter===value} onClick={()=>setFilter(value)}><span>{label}</span> <b>{counts.get(value)}</b></button>)}</div>}
    <div className="p-importList">{shown.map(item=>editing?.id===item.id?<div key={item.id}>{form}</div>:<ImportCard key={item.id} item={item} all={imports||[]} usdRate={usdRate} products={byId} links={links} sales={sales} adRate={adRate} money={money} canManage={canManage} busy={busy} actions={actions}/>)}</div>
    {onNavigate&&imports&&imports.some(item=>!item.planned&&!item.received)&&<p className="p-im-links"><span>Lo que falta pagar ya está en tu Cashflow y lo que viene, en Inventario.</span> <button type="button" className="p-linkBtn" onClick={()=>onNavigate('cashflow')}>Ver Cashflow</button> <button type="button" className="p-linkBtn" onClick={()=>onNavigate('inventario')}>Ver Inventario</button></p>}
  </>;
}
