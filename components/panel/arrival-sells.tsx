'use client';

import { Fragment, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import ArrivalChart from './arrival-chart';
import { ProductPhoto } from './product-parts';
import { ARRIVAL_INFO, arrivalTips, maybeCovered, unnamedProfit, withAdSpend, type AdSpendRow, type ArrivalGroup, type ArrivalRow, type Sum } from '../../lib/sale-origin';
import type { SaleOriginView } from '../../server/sale-origin';

// "Qué te vende": si los anuncios dejaron plata, por dónde llegó cada venta y qué dejó cada campaña y anuncio.
type Money=(value:number)=>string;
type Go=(section:string)=>void;
const MIN_COMPARE=5;
const count=(value:number)=>value.toLocaleString('es-AR');
const signed=(value:number,money:Money)=>value<0?`-${money(-value)}`:money(value);

type Line=Sum&{spend:number|null;result:number|null;est?:Sum|null;unsure?:boolean};
function Cells({line,money,paid,shared=false}:{line:Line;money:Money;paid:boolean;shared?:boolean}) {
  const tone=line.result===null||line.unsure?'p-sub':line.result<0?'p-neg':'p-pos',est=line.est;
  return <>
    <td className="p-r p-mono" data-label="Ventas">{count(line.orders+(est?.orders||0))}</td>
    <td className="p-r p-mono" data-label="Vendiste">{money(line.revenue+(est?.revenue||0))}</td>
    <td className="p-r p-mono" data-label="Te dejaron">{money(line.profit+(est?.profit||0))}</td>
    <td className="p-r p-mono" data-label="Gastaste">{line.spend===null?<span className="p-sub">{paid?'Falta el dato':'—'}</span>:money(line.spend)}</td>
    <td className="p-r p-mono" data-label="Resultado">{shared?<span className="p-sub p-lle-done">Ya repartidas arriba</span>:<b className={tone}>{line.unsure?'No se sabe':line.result===null?'—':signed(line.result,money)}</b>}</td>
  </>;
}
const Estimated=({line}:{line:{orders:number;est:Sum|null}})=>line.est?<small className="p-lle-est"><span className="p-chip">estimado</span> <span>{line.orders?`${count(line.orders)} con su marca y ${count(line.est.orders)} estimadas`:line.est.orders===1?'1 venta estimada':`${count(line.est.orders)} ventas estimadas`}</span></small>:null;

const groupName=(row:ArrivalRow,group:ArrivalGroup)=>group.kind==='noName'?'No dicen de qué campaña':group.kind==='manual'?'Gasto que cargaste a mano':group.name||(row.key==='known'?'No sabemos por dónde llegaron la primera vez':'Sin nombre');
const Toggle=({open,onClick,children}:{open:boolean;onClick:()=>void;children:React.ReactNode})=><button type="button" className="p-lle-open" aria-expanded={open} onClick={onClick}><ChevronRight className="p-i" aria-hidden="true"/>{children}</button>;

function GroupRows({row,group,money,adSpend,onOpen}:{row:ArrivalRow;group:ArrivalGroup;money:Money;adSpend:AdSpendRow[]|'loading'|'error'|null;onOpen:()=>void}) {
  const [open,setOpen]=useState(false);
  const paid=Boolean(row.ad),own=group.name&&row.key!=='social'&&row.key!=='known',shared=group.kind==='noName'&&row.shared;
  const label=<span className="p-lle-label"><span translate={own?'no':undefined}>{groupName(row,group)}</span><Estimated line={group}/></span>;
  const live=row.key==='meta_ads'&&group.ids.length>0;
  const ads=Array.isArray(adSpend)?withAdSpend(group,adSpend):group.ads;
  // Las ventas sin campaña o sin anuncio también podrían ser de cualquiera de estos anuncios.
  const hidden=(row.shared?0:unnamedProfit(row.groups))+ads.reduce((sum,ad)=>sum+(ad.name?0:ad.profit),0);
  const canOpen=group.kind==='campaign'&&(live||ads.some(ad=>ad.name));
  return <>
    <tr className={`p-lle-l1 ${shared?'is-shared':''}`}><td>{canOpen?<Toggle open={open} onClick={()=>{setOpen(value=>!value);if(live)onOpen();}}>{label}</Toggle>:<span className="p-lle-name">{label}</span>}</td><Cells line={group} money={money} paid={paid&&group.kind!=='noName'} shared={shared}/></tr>
    {open&&live&&adSpend==='loading'&&<tr className="p-lle-l2 p-lle-wide"><td colSpan={6} className="p-sub">Buscando en Meta cuánto gastó cada anuncio…</td></tr>}
    {open&&live&&adSpend==='error'&&<tr className="p-lle-l2 p-lle-wide"><td colSpan={6} className="p-sub">Meta no nos respondió cuánto gastó cada anuncio. Probá de nuevo en un rato.</td></tr>}
    {open&&ads.map(ad=>{const result=ad.spend===null?null:ad.profit+(ad.est?.profit||0)-ad.spend;return <tr className="p-lle-l2" key={ad.key}><td><span className="p-lle-label">{ad.name?<span translate="no">{ad.name}</span>:<span>No dicen de qué anuncio</span>}<Estimated line={ad}/></span></td><Cells line={{...ad,result,unsure:maybeCovered(result,hidden)}} money={money} paid={paid}/></tr>;})}
    {open&&!ads.length&&Array.isArray(adSpend)&&<tr className="p-lle-l2 p-lle-wide"><td colSpan={6} className="p-sub">No hay anuncios con gasto ni ventas en este período.</td></tr>}
  </>;
}

// La respuesta: ¿los anuncios dejaron plata?
function Answer({report,money}:{report:SaleOriginView;money:Money}) {
  const ads=report.ads;
  if(!ads)return null;
  const before=report.previous&&report.previous.total>=MIN_COMPARE?report.previous.ads:null,unknown=ads.unknown;
  return <div className={`p-card p-reveal p-lle-gap p-lle-answer is-${ads.state}`}>
    <div className="p-lle-say"><small>¿Los anuncios te dejaron plata?</small>
      <h2>{ads.state==='g'?`Sí: pagados los anuncios, te quedaron ${money(ads.result)}`:ads.state==='a'?`Con lo que vimos llegar, todavía no: faltan ${money(-ads.result)}`:`No: gastaste ${money(-ads.result)} más de lo que te dejaron`}</h2>
      <p>{`Por cada $\u00a01 que pusiste en anuncios volvieron $\u00a0${ads.perPeso.toFixed(2).replace('.',',')} de ganancia.`} {ads.state!=='g'&&unknown>0&&<span>{ads.state==='a'?unknown===1?`Hay 1 venta que no sabemos por dónde llegó: si fue por un anuncio, te quedaron ${money(ads.best)}.`:`Hay ${count(unknown)} ventas que no sabemos por dónde llegaron: si todas fueran de tus anuncios, te habrían quedado ${money(ads.best)}.`:unknown===1?'Aunque la venta que no sabemos por dónde llegó fuera de un anuncio, igual no alcanza.':`Aunque las ${count(unknown)} ventas que no sabemos por dónde llegaron fueran de tus anuncios, igual no alcanza.`}</span>} {ads.orders>0&&ads.orders<MIN_COMPARE&&<span>Son muy pocas ventas: tomalo como una idea.</span>}</p></div>
    <div className="p-lle-sum">
      <div><small>{ads.orders===1?'Te dejó 1 venta de anuncios':`Te dejaron ${count(ads.orders)} ventas de anuncios`}</small><b className="p-mono">{money(ads.profit)}</b>{before&&<span>{`Antes ${money(before.profit)}`}</span>}</div>
      <div><small>Gastaste en anuncios</small><b className="p-mono">{`-${money(ads.spend)}`}</b>{before&&<span>{`Antes ${money(before.spend)}`}</span>}</div>
      <div className={ads.result<0?'is-bad':'is-good'}><small>Resultado</small><b className="p-mono">{signed(ads.result,money)}</b>{before&&<span>{`Antes ${signed(before.result,money)}`}</span>}</div>
    </div>
    {report.previous&&(before
      ?<p className="p-lle-foot">“Antes” es el período anterior, con la misma cantidad de días.</p>
      :<p className="p-lle-foot">{report.previous.total<MIN_COMPARE?'El período anterior tuvo muy pocas ventas para comparar.':'En el período anterior no gastaste en anuncios.'}</p>)}
  </div>;
}

// Vuelve a preguntarle a Tiendanube por las ventas sin marca, de a tandas, hasta que no queda ninguna.
function FindMarks({pending,onDone}:{pending:number;onDone:()=>void}) {
  const [left,setLeft]=useState<number|null>(null),[message,setMessage]=useState<string|null>(null);
  const search=async()=>{
    let rest=pending,found=0;
    setLeft(rest);setMessage(null);
    try {
      while(rest>0){
        const response=await fetch('/api/insights/origin/complete',{method:'POST'});
        if(!response.ok)throw new Error();
        const result=await response.json() as {found:number;left:number};
        found+=result.found;
        if(result.left>=rest)throw new Error();
        rest=result.left;setLeft(rest);
      }
      setMessage(found===0?'Listo: volvimos a mirar tus ventas y ninguna dice por dónde llegó.':found===1?'Listo: ahora sabemos por dónde llegó 1 venta más.':`Listo: ahora sabemos por dónde llegaron ${count(found)} ventas más.`);
    } catch {setMessage('No pudimos terminar de buscar en Tiendanube. Lo que encontramos quedó guardado: probá de nuevo en un rato.');}
    setLeft(null);onDone();
  };
  if(!pending&&!message)return null;
  return <div className="p-lle-find">{pending>0&&<><button type="button" className="p-btn p-small" disabled={left!==null} onClick={()=>void search()}>{left!==null?`Buscando… faltan ${count(left)}`:'Buscar las que faltan'}</button><span>Le volvemos a preguntar a Tiendanube por tus ventas anteriores: ahora también reconocemos los anuncios de Google y de TikTok. Tus ventas y costos no cambian.</span></>}{message&&<b role="status">{message}</b>}</div>;
}

// Los anuncios prendidos a los que les falta la marca, sin salir de acá.
type Ads={connected:boolean;ads:Array<{id:string;name:string;campaignName:string;issues:string[]}>};
function MissingMarks({onNavigate}:{onNavigate:Go}) {
  const [data,setData]=useState<Ads|'loading'|'error'|null>(null);
  const load=()=>{setData('loading');fetch('/api/ads/utm',{cache:'no-store'}).then(async response=>{if(!response.ok)throw new Error();setData(await response.json() as Ads);}).catch(()=>setData('error'));};
  if(data===null)return <button type="button" className="p-linkBtn" onClick={load}>Ver a qué anuncios les falta</button>;
  if(data==='loading')return <span className="p-sub">Mirando tus anuncios en Meta…</span>;
  if(data==='error')return <span className="p-sub">Meta no nos respondió. Probá de nuevo en un rato.</span>;
  const missing=data.ads.filter(ad=>ad.issues.some(issue=>issue==='sin_utm'||issue==='utm_incompleta'||issue==='sin_link'));
  if(!missing.length)return <span className="p-sub">{!data.connected?'No tenés Meta conectado.':data.ads.length?'Tus anuncios prendidos ya tienen la marca: las ventas nuevas van a decir su campaña.':'Hoy no tenés anuncios prendidos en Meta. Cuando prendas uno, ponele la marca.'}</span>;
  return <div className="p-lle-missing"><b>{missing.length===1?'Le falta a 1 anuncio prendido':`Les falta a ${count(missing.length)} anuncios prendidos`}</b><ul>{missing.slice(0,8).map(ad=><li key={ad.id} translate="no"><span>{ad.name}</span><small>{ad.campaignName}</small></li>)}</ul>{missing.length>8&&<span className="p-sub">{`Y ${count(missing.length-8)} más.`}</span>} <button type="button" className="p-linkBtn" onClick={()=>onNavigate('publicidad:utm')}>Ver cómo ponérsela</button></div>;
}

// Nuevos o ya clientes, por lado.
function NewOrBack({rows}:{rows:ArrivalRow[]}) {
  // Los que ya te habían comprado y no traen marca son todos de antes: cuentan en el total, no en su propia barra.
  // Tampoco las renovaciones de suscripción.
  const list=rows.filter(row=>row.key!=='known'&&row.key!=='renewal'&&row.fresh+row.back>0),fresh=rows.reduce((sum,row)=>sum+row.fresh,0),back=rows.reduce((sum,row)=>sum+row.back,0);
  if(!list.length)return null;
  return <div className="p-card p-reveal"><div className="p-cardHead"><div><h3>¿Traen gente nueva?</h3><span className="p-sub">{`De las ventas en las que sabemos quién compró, ${count(fresh)} fueron de gente nueva y ${count(back)} de quienes ya te compraban.`}</span></div></div>
    <ul className="p-lle-who">{list.map(row=><li key={row.key}><div className="p-barLabel"><span><i className="p-lle-dot" style={{background:row.color}}/><span>{row.label}</span></span><b>{row.fresh+row.back===1?row.fresh?'1 nuevo':'Ya te compraba':`${count(row.fresh)} de ${count(row.fresh+row.back)} nuevos`}</b></div>
      <div className="p-barTrack p-lle-split"><i style={{width:`${row.fresh/(row.fresh+row.back)*100}%`}}/><i className="is-back" style={{width:`${row.back/(row.fresh+row.back)*100}%`}}/></div></li>)}</ul>
    <p className="p-lle-legend"><span><i/>Gente nueva</span><span><i className="is-back"/>Ya te compraban</span></p>
  </div>;
}

function Products({rows,money}:{rows:ArrivalRow[];money:Money}) {
  const list=rows.filter(row=>row.products.length>0),[picked,setPicked]=useState(list[0]?.key),row=list.find(item=>item.key===picked)||list[0];
  if(!row)return null;
  const max=Math.max(...row.products.map(product=>product.revenue),1);
  return <div className="p-card p-reveal"><div className="p-cardHead"><div><h3>¿Qué producto vende cada uno?</h3><span className="p-sub">Lo que más plata te trajo según por dónde llegaron.</span></div></div>
    {list.length>1&&<div className="p-lle-pills" role="group" aria-label="Por dónde llegaron">{list.map(item=><button type="button" key={item.key} aria-pressed={item.key===row.key} onClick={()=>setPicked(item.key)}><i className="p-lle-dot" style={{background:item.color}}/><span>{item.label}</span></button>)}</div>}
    <ul className="p-cl-prods">{row.products.map(product=><li key={product.name}><ProductPhoto src={product.image}/><div><div className="p-barLabel"><b translate="no" title={product.name}>{product.name}</b><b className="p-mono">{money(product.revenue)}</b></div><div className="p-barTrack"><i style={{width:`${product.revenue/max*100}%`,background:row.color}}/></div><small><span>{product.orders===1?'1 venta':`${count(product.orders)} ventas`}</span> · <span>{product.units===1?'1 unidad':`${count(product.units)} unidades`}</span></small></div></li>)}</ul>
  </div>;
}

export default function ArrivalSells({report,query,money,canManage,onNavigate,onReload}:{report:SaleOriginView;query:string;money:Money;canManage:boolean;onNavigate:Go;onReload:()=>void}) {
  const [open,setOpen]=useState<Set<string>>(()=>new Set(report.rows[0]?.groups.length?[report.rows[0].key]:[]));
  const [adSpend,setAdSpend]=useState<AdSpendRow[]|'loading'|'error'|null>(null);
  const loadAds=()=>{
    if(adSpend==='loading'||Array.isArray(adSpend))return;
    setAdSpend('loading');
    fetch(`/api/insights/arrivals/ads?${query}`,{cache:'no-store'}).then(async response=>{if(!response.ok)throw new Error();setAdSpend((await response.json() as {ads:AdSpendRow[]}).ads);}).catch(()=>setAdSpend('error'));
  };
  const toggle=(key:string)=>setOpen(current=>{const next=new Set(current);if(!next.delete(key))next.add(key);return next;});
  const tips=arrivalTips(report),sold=report.rows.filter(row=>row.orders>0),meta=report.meta,unnamed=tips.some(tip=>tip.kind==='unnamed');
  const top=Math.max(1,meta?.claimed||0,meta?.arrived||0),shared=report.rows.some(row=>row.shared),previous=report.previous&&report.previous.total>=MIN_COMPARE?report.previous:null;
  if(!report.rows.length)return <div className="p-empty">No hay ventas de tu tienda online en este período.</div>;
  return <>
    <Answer report={report} money={money}/>
    <div className="p-card p-reveal p-lle-gap">
      <div className="p-cardHead"><div><h3>{report.total===1?'1 venta de tu tienda online':`${count(report.total)} ventas de tu tienda online`}</h3><span className="p-sub">{!report.total?'Todavía no hay ventas en este período':!report.unknown?'De todas sabemos por dónde llegaron o que ya te habían comprado':`De ${count(report.unknown)} no sabemos por dónde llegaron`}{previous&&<> · <span>{`antes, ${count(previous.total)} ventas`}</span></>}</span></div></div>
      {sold.length>0&&<><div className="p-lle-bar" aria-hidden="true">{sold.map(row=><i key={row.key} style={{flexGrow:row.orders,background:row.color}}/>)}</div>
      <ul className="p-lle-keys">{sold.map(row=><li key={row.key}><i style={{background:row.color}}/><span>{row.label}</span><b className="p-mono">{count(row.orders)}</b>{previous&&<small>{`antes ${count(previous.orders[row.key]||0)}`}</small>}</li>)}</ul></>}
      {canManage&&<FindMarks pending={report.pending} onDone={onReload}/>}
      {report.outside>0&&<p className="p-lle-foot">{report.outside===1?'No contamos 1 venta de Mercado Libre o cargada a mano: esas no entran por un link de tu tienda.':`No contamos ${count(report.outside)} ventas de Mercado Libre o cargadas a mano: esas no entran por un link de tu tienda.`}</p>}
    </div>

    <ArrivalChart days={report.days} since={report.since} until={report.until} money={money}/>

    <div className="p-card p-reveal p-lle-gap">
      <div className="p-cardHead"><div><h3>Qué te dejó cada uno</h3><span className="p-sub">Tocá uno para ver sus campañas, y una campaña para ver sus anuncios</span></div></div>
      <div className="p-tableWrap p-lle-wrap"><table className="p-lle-table">
        <thead><tr><th>Por dónde llegaron</th><th className="p-r">Ventas</th><th className="p-r">Vendiste</th><th className="p-r">Te dejaron</th><th className="p-r">Gastaste en anuncios</th><th className="p-r">Resultado</th></tr></thead>
        <tbody>{report.rows.map(row=>{const isOpen=open.has(row.key),label=<><i className="p-lle-dot" style={{background:row.color}}/><b>{row.label}</b></>;return <Fragment key={row.key}>
          <tr className="p-lle-l0"><td>{row.groups.length?<Toggle open={isOpen} onClick={()=>toggle(row.key)}>{label}</Toggle>:<span className="p-lle-name">{label}</span>}</td><Cells line={row} money={money} paid={Boolean(row.ad)}/></tr>
          {isOpen&&row.groups.map(group=><GroupRows key={group.key} row={row} group={group} money={money} adSpend={adSpend} onOpen={loadAds}/>)}
        </Fragment>;})}</tbody>
      </table></div>
      <p className="p-lle-foot"><span>“Te dejaron” es la ganancia de esas ventas antes de pagar los anuncios. El resultado le resta lo que gastaste.</span>{shared&&<> <span>“Estimado”: esas ventas llegaron por un anuncio, pero no dicen de cuál. Las repartimos según las compras que se anota la plataforma en cada campaña. El total no cambia.</span></>}{report.rows.some(row=>row.groups.some(group=>group.unsure))&&<> <span>Donde dice “No se sabe”, puede haber traído alguna de las ventas que no dicen de qué campaña vinieron.</span></>}</p>
      {report.costsMissing>0&&<p className="p-warnLine">{report.costsMissing===1?'A 1 venta le falta el costo de algún producto: lo que te dejó puede ser menos.':`A ${count(report.costsMissing)} ventas les falta el costo de algún producto: lo que te dejaron puede ser menos.`} <button type="button" className="p-linkBtn" onClick={()=>onNavigate('costos')}>Completar costos</button></p>}
    </div>

    <div className="p-lle-two">
      {tips.length>0&&<div className="p-card p-reveal"><div className="p-cardHead"><h3>Para mirar</h3></div><ul className="p-lle-tips">{tips.map(tip=>tip.kind==='losing'||tip.kind==='winning'
        ?<li key={tip.kind}><b translate="no">{tip.name}</b> <span>{tip.kind==='losing'?`gastó ${money(tip.amount)} más de lo que dejaron sus ventas.`:`es la campaña que más te dejó: ${money(tip.amount)}, ya pagados sus anuncios.`}</span>{tip.estimated&&<> <span>Es un número estimado.</span></>} <button type="button" className="p-linkBtn" onClick={()=>onNavigate('publicidad:ganancia')}>Ver la campaña</button></li>
        :tip.kind==='unnamed'?<li key={tip.kind}><span>{`${count(tip.orders)} ventas de tus anuncios no dicen de qué campaña vinieron. Con la marca en el link de cada anuncio, las próximas lo van a decir.`}</span> <MissingMarks onNavigate={onNavigate}/></li>
        :tip.kind==='free'?<li key={tip.kind}><b>{tip.name}</b> <span>{`te dejó ${money(tip.profit)} en ${count(tip.orders)} ventas, sin gastar en anuncios.`}</span></li>
        :tip.kind==='other'?<li key={tip.kind}><span>{`${count(tip.orders)} ventas llegaron por links que no reconocemos. En «Mejores clientes», abajo de todo, podés decirnos de dónde es cada uno.`}</span></li>
        :<li key={tip.kind}><span>{`De ${count(tip.orders)} ventas no sabemos por dónde llegaron: pudo ser alguien que escribió tu dirección, un recomendado o un link sin marca.`}</span>{!unnamed&&<> <button type="button" className="p-linkBtn" onClick={()=>onNavigate('publicidad:utm')}>Revisar mis links</button></>}</li>)}</ul></div>}
      {meta&&<div className="p-card p-reveal"><div className="p-cardHead"><h3>Lo que dice Meta y lo que llegó</h3></div>
        <div className="p-lle-vs"><span>Meta se anota</span><div><i style={{width:`${meta.claimed/top*100}%`,background:'var(--dim)'}}/></div><b className="p-mono">{count(meta.claimed)}</b></div>
        <div className="p-lle-vs"><span>Vimos llegar</span><div><i style={{width:`${meta.arrived/top*100}%`,background:ARRIVAL_INFO.meta_ads.color}}/></div><b className="p-mono">{count(meta.arrived)}</b></div>
        <p className="p-lle-foot">{meta.claimed>meta.arrived?'Meta también se anota ventas de gente que vio el anuncio y no lo tocó. Las que vimos llegar entraron a tu tienda desde un anuncio.':'Vimos llegar desde tus anuncios al menos las mismas ventas que se anota Meta.'}</p>
      </div>}
      <NewOrBack rows={report.rows}/>
      <Products rows={report.rows} money={money}/>
    </div>
  </>;
}
