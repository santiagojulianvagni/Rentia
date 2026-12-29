'use client';

import { useState } from 'react';
import { AlertTriangle, Calculator, Check, ChevronDown, PackageCheck, PackageOpen, Pencil, Ship } from 'lucide-react';
import { costMoved } from '../../lib/import-cost';
import { costParts, importLate, importTotals, importUnits, lineCosts, paymentArs, paymentName, previousBuy, splitBy, type CostPart, type ImportInput, type ImportRecord } from '../../lib/imports';
import type { StockLink } from '../../lib/inventory-plan';
import { parseAmount } from './cash-accounts';
import ImportCost, { type CostChoice } from './import-cost';
import ImportWorth from './import-worth';
import { amountText, isOverdue, lineName, shortDay, today, usdUnit, type ImportProduct, type ImportSale, type Money } from './import-shared';
import { ProductPhoto, count } from './product-parts';
import RpDate from './rp-date';

const PARTS:Record<CostPart,[string,string]>={proveedor:['Proveedor','var(--cyan)'],flete:['Flete','var(--blue)'],impuestos:['Impuestos','var(--amber)'],iva:['IVA y percepciones','#e58a5b'],despachante:['Despachante','var(--violet)'],otros:['Otros','#7890a5']};
export type ImportActions={save:(item:ImportRecord,patch:Partial<ImportInput>,done?:string)=>Promise<boolean>;apply:(item:ImportRecord,choice:CostChoice)=>Promise<string|null>;edit:(item:ImportRecord)=>void};
type Props={item:ImportRecord;all:ImportRecord[];usdRate:number|null;products:Map<number,ImportProduct>;links:StockLink[];sales:Map<number,ImportSale>;adRate:number;money:Money;canManage:boolean;busy:boolean;actions?:ImportActions};

export default function ImportCard({item,all,usdRate,products,links,sales,adRate,money,canManage,busy,actions}:Props) {
  const [detail,setDetail]=useState(false),[worth,setWorth]=useState(item.planned),[costFor,setCostFor]=useState<number|null>(null),[costError,setCostError]=useState('');
  const [paying,setPaying]=useState<{index:number;day:string;rate:string}|null>(null),[moving,setMoving]=useState<string|null>(null),[lost,setLost]=useState<string[]|null>(null);
  const totals=importTotals(item,usdRate),costs=lineCosts(item,usdRate),late=importLate(item,today()),units=importUnits(item),several=item.lines.length>1,manage=canManage&&Boolean(actions);
  const parts=costParts(item,usdRate),status=item.planned?['En evaluación','is-plan',Calculator] as const:item.received?['Recibida','p-done',Check] as const:late?['Demorada','is-late',Ship] as const:['En camino','',Ship] as const,Icon=status[2];
  const when=item.received?item.receivedOn||item.arrivalDate?`Llegó el ${shortDay(item.receivedOn||item.arrivalDate!)}`:'Ya llegó':item.arrivalDate?late?`La esperabas el ${shortDay(item.arrivalDate)}`:`Llega el ${shortDay(item.arrivalDate)}`:'Sin fecha de llegada';
  const lostUnits=item.lines.reduce((sum,line)=>sum+line.lost,0);
  const save=(patch:Partial<ImportInput>,done?:string)=>actions?.save(item,patch,done)||Promise.resolve(false);
  const pay=(index:number,patch:Partial<ImportRecord['payments'][number]>)=>save({payments:item.payments.map((payment,row)=>row===index?{...payment,...patch}:payment)});
  const paid=paying?item.payments[paying.index]:null;

  return <article className={`p-card p-reveal p-im-card ${late?'is-late':''}`}>
    <div className="p-im-top">
      <div><div className="p-importTitle"><h3 translate="no">{item.name}</h3><span className={`p-importStatus ${status[1]}`}><Icon aria-hidden="true"/>{status[0]}</span></div><span className="p-sub"><span>{units===1?'1 unidad':`${count(units)} unidades`}</span> · <span>{when}</span></span></div>
      <div className="p-im-total"><small>{item.planned?'Tendrías que poner':'Total de la importación'}</small><b className="p-mono">{totals.totalArs!==null?money(totals.totalArs):'—'}</b><small>{item.planned?'':item.payments.length===0?'Sin pagos cargados':totals.pendingArs?`Falta pagar ${money(totals.pendingArs)}`:'Todo pagado'}</small></div>
    </div>

    {late&&<div className="p-im-late" role="status"><AlertTriangle aria-hidden="true"/><div><b>¿Ya llegó?</b><span>{late.dropped?`La esperabas hace ${late.days} días. Inventario ya no la cuenta como stock en camino.`:late.days===1?'La esperabas ayer.':`La esperabas hace ${late.days} días.`}</span></div>
      {manage&&(moving===null?<div className="p-im-lateDo"><button type="button" className="p-btn p-small p-primary" disabled={busy} onClick={()=>void save({received:true,receivedOn:today()},'Marcada como recibida.').then(ok=>{if(ok)setLost(item.lines.map(()=>''));})}>Sí, ya llegó</button><button type="button" className="p-btn p-small" disabled={busy} onClick={()=>setMoving('')}>Todavía no</button></div>
        :<div className="p-im-lateDo"><span className="p-input"><RpDate value={moving} min={today()} disabled={busy} onChange={event=>setMoving(event.target.value)} aria-label="Nueva fecha de llegada" placeholder="¿Cuándo llega?"/></span><button type="button" className="p-btn p-small p-primary" disabled={busy||!moving} onClick={()=>void save({arrivalDate:moving},'Fecha de llegada actualizada.').then(ok=>{if(ok)setMoving(null);})}>Guardar fecha</button><button type="button" className="p-btn p-small" disabled={busy} onClick={()=>setMoving(null)}>Cancelar</button></div>)}</div>}

    <ul className="p-im-items">{item.lines.map((line,index)=>{
      const cost=costs[index],product=line.variantId!==null?products.get(line.variantId):undefined,used=line.variantId!==null?item.applied[String(line.variantId)]:undefined;
      const before=line.variantId!==null?previousBuy(all,item,line.variantId,usdRate):null,change=before&&cost.unitUsd!==null?Math.round((cost.unitUsd/before.unitUsd-1)*100):null;
      // Si otra compra más nueva ya cambió el costo, esta no tiene nada para actualizar.
      const newer=used?.from&&all.some(row=>row.id!==item.id&&(row.applied[String(line.variantId)]?.from||'')>used.from!),moved=Boolean(used&&!newer&&costMoved(used.unit,cost.unitArs));
      return <li key={index}>
        <ProductPhoto src={product?.image||null}/>
        <div className="p-im-itemName"><b translate="no">{lineName(line,item,products)}</b><small><span>{line.units===1?'1 unidad':`${count(line.units)} unidades`}</span>{line.price?<> · <span>{`el proveedor cobra ${usdUnit(line.price)}`}</span></>:null}{line.lost>0?<> · <span className="p-im-bad">{line.lost===1?'1 no se puede vender':`${count(line.lost)} no se pueden vender`}</span></>:null}</small>
          {change!==null&&<small className={change>0?'p-im-up':change<0?'p-im-down':undefined}>{change===0?'Igual que tu compra anterior':change>0?`${change} % más cara que tu compra anterior (${usdUnit(before!.unitUsd)})`:`${-change} % más barata que tu compra anterior (${usdUnit(before!.unitUsd)})`}</small>}</div>
        <div className="p-im-unit"><small>Cada una, puesta acá</small><b className="p-mono">{cost.unitArs!==null?money(cost.unitArs):'—'}</b>{cost.unitUsd!==null&&<small className="p-mono">{usdUnit(cost.unitUsd)}</small>}</div>
        {!item.planned&&<div className="p-im-use">{line.variantId===null?manage&&<small>Vinculala a un producto de tu tienda para usar su costo.</small>:<>
          {used&&<small className={moved?'p-im-warn':'p-im-ok'}>{moved?`Usaste ${money(used.cost)}, pero el costo cambió.`:used.from?`Es su costo desde el ${shortDay(used.from)}`:'Es su costo en todas las ventas'}</small>}
          {manage&&cost.unitArs!==null&&cost.unitArs>0&&costFor!==index&&!newer&&<button type="button" className={used&&!moved?'p-linkBtn':`p-btn p-small ${item.received||moved?'p-primary':''}`} disabled={busy} onClick={()=>{setCostFor(index);setCostError('');}}>{used&&!moved?'Cambiar':<><PackageOpen className="p-i" aria-hidden="true"/>{used?'Actualizar':'Usar como costo'}</>}</button>}</>}</div>}
        {costFor===index&&actions&&<ImportCost item={item} line={line} cost={cost} products={[...products.values()]} links={links} money={money} busy={busy} error={costError} onClose={()=>setCostFor(null)} onApply={choice=>void actions.apply(item,choice).then(problem=>{if(problem)setCostError(problem);else setCostFor(null);})}/>}
      </li>;})}</ul>

    {lost&&manage&&<div className="p-im-lost"><div><b>¿Llegó todo bien?</b><small>Poné cuántas faltaron o vinieron falladas. El costo se reparte entre las que podés vender.</small></div><div className="p-im-lostRows">{item.lines.map((line,index)=><label key={index}><span translate="no">{lineName(line,item,products)}</span><span className="p-input"><input value={lost[index]} inputMode="numeric" placeholder="0" disabled={busy} onChange={event=>setLost(list=>list!.map((value,row)=>row===index?event.target.value.replace(/\D/g,''):value))} aria-label={`Cuántas no se pueden vender de ${lineName(line,item,products)}`}/></span></label>)}</div>
      <div className="p-im-lateDo"><button type="button" className="p-btn p-small p-primary" disabled={busy} onClick={()=>void save({lines:item.lines.map((line,index)=>({...line,lost:Math.min(line.units,Number(lost[index])||0)}))},'Listo.').then(ok=>{if(ok)setLost(null);})}>{lost.some(value=>Number(value)>0)?'Guardar':'Llegó todo bien'}</button><button type="button" className="p-btn p-small" disabled={busy} onClick={()=>void save({received:false,receivedOn:null},'Listo: vuelve a estar en camino.').then(ok=>{if(ok)setLost(null);})}>Todavía no llegó</button></div>
      <p>Acordate de sumar las unidades al stock de tu tienda: Rentia no lo cambia.</p></div>}

    {item.payments.length>0&&<ol className="p-im-pays">{item.payments.map((payment,index)=>{const overdue=!item.planned&&isOverdue(payment),day=payment.paid?payment.paidOn:payment.date;return <li key={index} className={payment.paid?'is-paid':overdue?'is-late':undefined}>
      {item.planned||!manage?<i aria-hidden="true">{payment.paid&&<Check/>}</i>:<button type="button" className="p-im-tick" aria-pressed={payment.paid} disabled={busy} aria-label={payment.paid?`Marcar ${paymentName(payment)} como no pagado`:`Marcar ${paymentName(payment)} como pagado hoy`} title={payment.paid?'Marcar como no pagado':'Lo pagué hoy'} onClick={()=>{setPaying(null);void pay(index,payment.paid?{paid:false,paidOn:null,rate:null}:{paid:true,paidOn:today(),rate:null});}}>{payment.paid&&<Check aria-hidden="true"/>}</button>}
      <div><span>{paymentName(payment)}</span><b className="p-mono">{amountText(payment,money)}</b>
        <small>{payment.paid?day?`Pagado el ${shortDay(day)}`:'Pagado':item.planned?day?`Sería el ${shortDay(day)}`:'':day?overdue?`Venció el ${shortDay(day)}`:`Vence el ${shortDay(day)}`:'Sin fecha'}</small>
        {payment.paid&&payment.currency==='USD'&&payment.rate&&<small>{`Dólar a ${money(payment.rate)}`}</small>}
        {payment.paid&&manage&&<button type="button" className="p-linkBtn" disabled={busy} onClick={()=>setPaying({index,day:payment.paidOn||payment.date||today(),rate:payment.rate?String(payment.rate).replace('.',','):''})}>Cambiar</button>}</div>
    </li>;})}</ol>}
    {paying&&paid&&<div className="p-im-paying"><b>{`¿Cuándo pagaste ${paymentName(paid)}?`}</b><label><small>Lo pagué el</small><span className="p-input"><RpDate value={paying.day} max={today()} disabled={busy} onChange={event=>setPaying({...paying,day:event.target.value,rate:''})} aria-label="Qué día lo pagaste"/></span></label>
      {paid.currency==='USD'&&<label><small>A un dólar de</small><span className="p-input"><i>$</i><input value={paying.rate} inputMode="decimal" placeholder="Lo buscamos nosotros" disabled={busy} onChange={event=>setPaying({...paying,rate:event.target.value.replace(/[^0-9.,]/g,'')})} aria-label="A cuánto estaba el dólar"/></span></label>}
      <div className="p-im-lateDo"><button type="button" className="p-btn p-small p-primary" disabled={busy||!paying.day} onClick={()=>{const rate=paying.rate.trim()?parseAmount(paying.rate):null;void pay(paying.index,{paidOn:paying.day,rate:rate&&rate>0?rate:null}).then(ok=>{if(ok)setPaying(null);});}}>Guardar</button><button type="button" className="p-btn p-small" disabled={busy} onClick={()=>setPaying(null)}>Cancelar</button></div></div>}

    {detail&&<div className="p-im-detail">
      {parts.length>0?<section><h4>De qué se arma el costo</h4><div className="p-pd-bar" aria-hidden="true">{parts.map(row=><i key={row.part} style={{width:`${row.share*100}%`,background:PARTS[row.part][1]}}/>)}</div>
        <ul className="p-pd-parts">{parts.map(row=><li key={row.part}><i style={{background:PARTS[row.part][1]}}/><span>{PARTS[row.part][0]}</span><small className="p-mono">{Math.round(row.share*100)} %</small><b className="p-mono">{money(row.ars)}</b></li>)}</ul></section>:<section><h4>De qué se arma el costo</h4><p>Todavía no cargaste pagos.</p></section>}
      <section className="p-im-notes"><h4>Cómo lo calculamos</h4>
        <p>{item.payments.some(payment=>payment.paid&&payment.currency==='USD'&&payment.rate)?'Lo que ya pagaste en dólares queda fijo con el dólar de ese día. Lo que falta usa el de hoy.':'Los pagos en dólares usan la cotización de hoy. Cuando los marques como pagados, quedan fijos con la de ese día.'}</p>
        {totals.recoverArs?<p>{`Los ${money(totals.recoverArs)} de IVA y percepciones no están en el costo, porque los recuperás.`}</p>:null}
        {item.payments.some(payment=>payment.concept==='iva'&&payment.amount>0)&&item.recoversIva===null&&<p className="p-im-warn">El IVA está contado como costo. Si lo recuperás, editá la importación y decínoslo.</p>}
        {several&&<p>{splitBy(item)==='value'?'Los gastos se reparten según lo que vale cada producto.':'Los gastos se reparten según las unidades de cada producto.'}</p>}
        {lostUnits>0&&<p>{`El costo se reparte entre las ${count(units-lostUnits)} unidades que podés vender.`}</p>}
        {item.payments.filter(payment=>payment.paid&&payment.currency==='USD'&&paymentArs(payment,usdRate)).length>0&&<p>{`Ya pagaste ${money(totals.paidArs||0)}.`}</p>}
      </section></div>}
    {worth&&!item.received&&<ImportWorth item={item} usdRate={usdRate} products={products} sales={sales} adRate={adRate} money={money}/>}

    <div className="p-im-foot">
      <div><button type="button" className="p-linkBtn" aria-expanded={detail} onClick={()=>setDetail(value=>!value)}>{detail?'Ocultar el detalle':'Ver el detalle del costo'}<ChevronDown className={detail?'is-open':undefined} aria-hidden="true"/></button>
        {!item.received&&<button type="button" className="p-linkBtn" aria-expanded={worth} onClick={()=>setWorth(value=>!value)}>{worth?'Ocultar si conviene':'¿Conviene traerlo?'}<ChevronDown className={worth?'is-open':undefined} aria-hidden="true"/></button>}</div>
      {manage&&<div>
        {item.planned&&<button type="button" className="p-btn p-small p-primary" disabled={busy} onClick={()=>void save({planned:false},'Listo: ya cuenta en tu Cashflow y en tu stock en camino.')}><Ship className="p-i" aria-hidden="true"/> Ya la encargué</button>}
        {!item.planned&&!item.received&&!late&&<button type="button" className="p-btn p-small" disabled={busy} onClick={()=>void save({received:true,receivedOn:today()},'Marcada como recibida.').then(ok=>{if(ok)setLost(item.lines.map(()=>''));})}><PackageCheck className="p-i" aria-hidden="true"/> Ya llegó</button>}
        {item.received&&!lost&&<button type="button" className="p-btn p-small" disabled={busy} onClick={()=>setLost(item.lines.map(line=>line.lost?String(line.lost):''))}>Faltaron unidades</button>}
        <button type="button" className="p-btn p-small" disabled={busy} onClick={()=>actions!.edit(item)}><Pencil className="p-i" aria-hidden="true"/> Editar</button></div>}
    </div>
  </article>;
}
