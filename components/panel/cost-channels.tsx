'use client';

import { useState } from 'react';
import ChangeForm, { Field, sendCosts, SincePicker, sinceDay, todayInArgentina, type Money, type Since } from './cost-change';
import { ChannelLogo, count } from './product-parts';
import RpSelect from './rp-select';
import { confirmDialog } from './rp-confirm';
import { costInputEdit, parseCost, parsePercent } from '../../lib/amount-input';
import { isOwnChannel, type ChannelCostEntry, type OwnChannel, type ShippingMode } from '../../lib/channel-costs';
import type { ChannelOverview, MethodCost } from '../../lib/cost-overview';
import type { StoredRule } from '../../lib/cost-rules';
import { channelLabel } from '../../lib/payment-costs';
import { paymentMethodLabel } from '../../lib/payment-methods';

export type PagoNube={plan:string|null;detected:string|null;days:number|null;learned:boolean};
type Shared={money:Money;canManage:boolean;onSaved:()=>Promise<unknown>};
const pct=(value:number)=>`${value.toLocaleString('es-AR',{maximumFractionDigits:2})} %`;
const share=(cost:number,revenue:number)=>pct(Math.round(cost/revenue*1000)/10);

function CommissionForm({method,rule,money,onSaved,onCancel}:{method:string|null;rule:StoredRule|null;money:Money;onSaved:()=>Promise<unknown>;onCancel:()=>void}) {
  const [name,setName]=useState(''),[percentText,setPercentText]=useState(rule?.percentage?costInputEdit(rule.percentage):''),[fixedText,setFixedText]=useState(rule?.amount?costInputEdit(rule.amount):'');
  const [since,setSince]=useState<Since>(rule?'hoy':'siempre'),[date,setDate]=useState(todayInArgentina);
  const match=rule?.match_value||method||name.trim(),percentage=parsePercent(percentText),amount=parseCost(fixedText);
  const valid=match&&(percentText.trim()||fixedText.trim())&&percentage>=0&&percentage<=100&&amount>=0,from=sinceDay(since,date);
  const body=valid?{kind:'rule',id:rule?.id??null,category:'commission',name:rule?.name||paymentMethodLabel(match),match,calculation:'hybrid',amount,usd:null,percentage,startsAt:rule?rule.starts_at:from,endsAt:rule?.ends_at??null,dueDay:null,from:rule?from:null}:null;
  return <ChangeForm body={body} money={money} onSaved={onSaved} onCancel={onCancel}>
    <div className="p-ec-fields">{!match||(!method&&!rule)?<Field wide label="Medio de pago, como figura en la venta" value={name} onChange={setName} placeholder="Ej.: Transferencia"/>:null}
      <Field label="Te cobran" value={percentText} onChange={setPercentText} suffix="% de la venta" placeholder="0"/><Field label="Más un fijo" value={fixedText} onChange={setFixedText} prefix={<span>$</span>} suffix="por venta" placeholder="0"/></div>
    <small className="p-sub">Si ese medio no te cobra nada, poné 0 %.</small>
    <SincePicker label="¿Desde cuándo?" value={since} date={date} onValue={setSince} onDate={setDate}/>
  </ChangeForm>;
}

const modeText=(entry:ChannelCostEntry,average:number|null,money:Money)=>entry.shipping==='always'?`Contamos siempre ${money(entry.amount)} por venta, aunque llegue el costo real.`:entry.shipping==='fixed'?`Si falta el costo, contamos ${money(entry.amount)}.`:entry.shipping==='none'?'Si falta el costo, no contamos nada: marcaste que no lo pagás vos.':average===null?'Si falta el costo, la venta queda marcada como incompleta.':`Si falta el costo, contamos tu promedio: ${money(average)}.`;

function ShippingForm({provider,entry,average,money,onSaved,onCancel}:{provider:OwnChannel;entry:ChannelCostEntry;average:number|null;money:Money;onSaved:()=>Promise<unknown>;onCancel:()=>void}) {
  const [mode,setMode]=useState<ShippingMode>(entry.shipping),[text,setText]=useState(entry.amount?costInputEdit(entry.amount):''),[since,setSince]=useState<Since>('hoy'),[date,setDate]=useState(todayInArgentina);
  const amount=parseCost(text),asks=mode==='fixed'||mode==='always',name=channelLabel(provider),changed=mode!==entry.shipping||asks&&amount!==entry.amount;
  const body=changed&&(!asks||amount>0)?{kind:'channel',provider,shipping:mode,amount:asks?amount:0,percent:entry.percent,from:sinceDay(since,date)}:null;
  const options:Array<[ShippingMode,string,string]>=[
    ['auto','Usar mi promedio',average===null?`Todavía no hay envíos con su costo en ${name}: hasta entonces la venta queda como incompleta.`:`Hoy son ${money(average)}: sale de tus últimos envíos y se actualiza solo.`],
    ['fixed','Un monto fijo','Lo que pagás por un envío, más o menos.'],
    ['none','No lo pago yo','Lo paga siempre quien compra, o entregás en mano.'],
    ['always','Siempre un monto fijo',`Aunque ${name} informe el costo real.`],
  ];
  return <ChangeForm body={body} money={money} onSaved={onSaved} onCancel={onCancel}>
    <div className="p-ec-opts" role="group" aria-label="Cuando falta el costo del envío">{options.map(([key,title,detail])=><button type="button" key={key} className={`p-opt${mode===key?' p-on':''}`} aria-pressed={mode===key} onClick={()=>setMode(key)}><span className="p-radio" aria-hidden="true"/><span><b>{title}</b><small>{detail}</small></span></button>)}</div>
    {asks&&<div className="p-ec-fields"><Field label="Por venta" value={text} onChange={setText} prefix={<span>$</span>} placeholder="0"/></div>}
    <SincePicker label="¿Desde cuándo?" value={since} date={date} onValue={setSince} onDate={setDate}/>
  </ChangeForm>;
}

function PercentForm({provider,entry,money,onSaved,onCancel}:{provider:OwnChannel;entry:ChannelCostEntry;money:Money;onSaved:()=>Promise<unknown>;onCancel:()=>void}) {
  const [text,setText]=useState(entry.percent?costInputEdit(entry.percent):''),[since,setSince]=useState<Since>('hoy'),[date,setDate]=useState(todayInArgentina);
  const percent=parsePercent(text),body=percent>=0&&percent<=100&&percent!==entry.percent?{kind:'channel',provider,shipping:entry.shipping,amount:entry.amount,percent,from:sinceDay(since,date)}:null;
  return <ChangeForm body={body} money={money} onSaved={onSaved} onCancel={onCancel}>
    <div className="p-ec-fields"><Field label="Comisión para el resto de los medios" value={text} onChange={setText} suffix="% de la venta" placeholder="0"/></div>
    <SincePicker label="¿Desde cuándo?" value={since} date={date} onValue={setSince} onDate={setDate}/>
  </ChangeForm>;
}

function State({real,estimated,missing}:{real:number;estimated:number;missing:number}) {
  return missing?<span className="p-chip p-a">{real+estimated?`Falta en ${count(missing)}`:'Falta cargar'}</span>:estimated?<span className="p-chip p-n">{real?`${count(estimated)} con estimado`:'Estimado'}</span>:<span className="p-chip p-g">Llega solo</span>;
}

const HOW:Record<string,string>={propia:'lo que cargaste',promedio:'tu promedio con este medio',general:'tu comisión para el resto',tarifa:'lo que suele cobrarte Pago Nube'};
function MethodRow({item,rule,editing,onEdit,onRemove,canManage,money,onSaved,onCancel}:Shared&{item:MethodCost;rule:StoredRule|null;editing:boolean;onEdit:()=>void;onRemove:()=>void;onCancel:()=>void}) {
  const pending=item.counts.estimated+item.counts.missing,label=paymentMethodLabel(item.method)||'Sin medio informado',nube=/pago[-_ ]?nube/i.test(item.method);
  return <li>
    <div className="p-ec-line"><span><b>{label}</b><small>{item.orders===1?'1 venta':`${count(item.orders)} ventas`}</small></span>
      <span className="p-ec-value">{item.direct?<b>No cobra comisión</b>:item.counts.missing===item.orders?<b>—</b>:<b className="p-mono">{share(item.cost,item.revenue)}</b>}{!item.direct&&<State {...item.counts}/>}</span>
      {canManage&&item.method&&(rule||pending>0&&!(nube&&!item.counts.missing)||item.direct)?<button type="button" className="p-linkBtn" aria-expanded={editing} onClick={onEdit}>{rule?'Cambiar':item.direct?'Sí me cobra':'Cargar la comisión'}</button>:<i/>}</div>
    {!item.direct&&item.counts.estimated>0&&item.how&&<p className="p-ec-note">{item.counts.estimated===1?'En 1 venta usamos ':`En ${count(item.counts.estimated)} ventas usamos `}{HOW[item.how]}{rule&&item.how==='propia'?`: ${ruleText(rule,money)}`:''}.</p>}
    {editing&&<div className="p-ec-edit"><CommissionForm method={item.method} rule={rule} money={money} onSaved={onSaved} onCancel={onCancel}/>{rule&&<button type="button" className="p-linkBtn p-ec-remove" onClick={onRemove}>Borrar esta comisión</button>}</div>}
  </li>;
}
export const ruleText=(rule:StoredRule,money:Money)=>[rule.percentage||!rule.amount?pct(rule.percentage):'',rule.amount?money(rule.amount):''].filter(Boolean).join(' + ');

async function removeCommission(rule:StoredRule,done:()=>Promise<unknown>) {
  if(!await confirmDialog({title:`¿Borrar la comisión de ${rule.name}?`,message:'Las ventas que la usaban pasan a tu promedio con ese medio o a la comisión para el resto.',confirmLabel:'Borrar',danger:true}))return;
  if(!(await sendCosts({kind:'remove',id:rule.id})).error)await done();
}

function NubeTerms({nube,canManage,onSaved}:{nube:PagoNube;canManage:boolean;onSaved:()=>Promise<unknown>}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const save=async(next:Partial<PagoNube>)=>{setBusy(true);setError('');const result=await sendCosts({kind:'pago_nube',plan:next.plan===undefined?nube.plan:next.plan,days:next.days===undefined?nube.days:next.days});if(result.error)setError(result.error);else await onSaved();setBusy(false);};
  return <div className="p-ec-nube"><label className="p-field"><span className="p-fieldLabel">¿A los cuántos días te paga Pago Nube?</span><span className="p-input"><RpSelect value={nube.days?String(nube.days):''} disabled={!canManage||busy} aria-label="A los cuántos días te paga Pago Nube" onChange={event=>void save({days:Number(event.target.value)||null})}><option value="">No sé</option><option value="1">1 día</option><option value="7">7 días</option><option value="14">14 días</option></RpSelect></span><small className="p-sub">Lo usa el Cashflow para decirte cuándo entra la plata.</small></label>
    {(!nube.learned||nube.plan)&&<label className="p-field"><span className="p-fieldLabel">Tu plan de Tiendanube</span><span className="p-input"><RpSelect value={nube.plan||''} disabled={!canManage||busy} aria-label="Tu plan de Tiendanube" onChange={event=>void save({plan:event.target.value||null})}><option value="">El que informa Tiendanube</option><option value="inicial">Inicial</option><option value="esencial">Esencial</option><option value="impulso">Impulso</option><option value="escala">Escala</option></RpSelect></span><small className="p-sub">Sirve para estimar la comisión hasta que llega la real.</small></label>}
    {error&&<p className="p-ec-error" role="alert">{error}</p>}</div>;
}

function ChannelCard({channel,entry,average,rules,nube,...shared}:Shared&{channel:ChannelOverview;entry:ChannelCostEntry|null;average:number|null;rules:StoredRule[];nube:PagoNube|null}) {
  const [editing,setEditing]=useState<string|null>(null),{money,canManage}=shared,provider=channel.provider,own=isOwnChannel(provider)?provider:null;
  const toggle=(key:string)=>setEditing(current=>current===key?null:key),close=()=>setEditing(null),saved=async()=>{await shared.onSaved();close();};
  const ruleFor=(method:string)=>rules.find(rule=>rule.match_value&&method.toLowerCase().includes(rule.match_value.trim().toLowerCase()))||null;
  const remove=(rule:StoredRule)=>removeCommission(rule,saved);
  const ships=channel.orders?channel.shipping.total/channel.orders:0;
  return <article className="p-card p-ec-channel">
    <header><ChannelLogo provider={provider}/><div><h3>{channelLabel(provider)}</h3><small>{channel.orders?channel.orders===1?'1 venta en el período':`${count(channel.orders)} ventas en el período`:'Sin ventas en el período'}</small></div></header>
    {!own?<p className="p-ec-auto">{provider==='mercadolibre'?'No hay nada que cargar: Mercado Libre informa el envío y la comisión de cada venta.':'No hay nada que cargar acá: el envío y la comisión se anotan en cada venta.'}</p>:null}
    {(own||channel.orders>0)&&<><section><h4>Envío</h4>
      {channel.orders>0&&<div className="p-ec-line"><span><b>Te cuesta por venta</b><small>en promedio, en este período</small></span><span className="p-ec-value"><b className="p-mono">{channel.shipping.missing===channel.orders?'—':money(ships)}</b><State {...channel.shipping}/></span><i/></div>}
      {own&&entry&&<div className="p-ec-rule"><span>{modeText(entry,average,money)}</span>{canManage&&<button type="button" className="p-linkBtn" aria-expanded={editing==='envio'} onClick={()=>toggle('envio')}>Cambiar</button>}</div>}
      {own&&entry&&editing==='envio'&&<div className="p-ec-edit"><ShippingForm provider={own} entry={entry} average={average} money={money} onSaved={saved} onCancel={close}/></div>}
    </section>
    <section><h4>Comisión</h4>
      {own?<ul>{channel.methods.map(item=>{const rule=ruleFor(item.method),key=`medio:${item.method.toLowerCase()}`;return <MethodRow key={key} item={item} rule={rule} editing={editing===key} onEdit={()=>toggle(key)} onRemove={()=>rule&&void remove(rule)} onCancel={close} {...shared} onSaved={saved}/>;})}</ul>
      :channel.orders>0&&<div className="p-ec-line"><span><b>{provider==='mercadolibre'?'Te cobra Mercado Libre':'Te cobraron'}</b><small>de lo que vendés</small></span><span className="p-ec-value"><b className="p-mono">{channel.revenue?share(channel.commissions.total,channel.revenue):'—'}</b><State {...channel.commissions}/></span><i/></div>}
      {own&&entry&&<div className="p-ec-rule"><span>{entry.percent?`Si un medio de pago no informa la comisión y no hay ventas para promediar, contamos ${pct(entry.percent)}.`:'Si un medio de pago no informa la comisión y no hay ventas para promediar, te avisamos.'}</span>{canManage&&<button type="button" className="p-linkBtn" aria-expanded={editing==='resto'} onClick={()=>toggle('resto')}>Cambiar</button>}</div>}
      {own&&entry&&editing==='resto'&&<div className="p-ec-edit"><PercentForm provider={own} entry={entry} money={money} onSaved={saved} onCancel={close}/></div>}
    </section></>}
    {nube&&<NubeTerms nube={nube} canManage={canManage} onSaved={shared.onSaved}/>}
  </article>;
}

const EMPTY={real:0,estimated:0,missing:0,total:0};
export default function CostChannels({channels,connected,own,averages,rules,nube,...shared}:Shared&{channels:ChannelOverview[];connected:string[];own:Record<string,ChannelCostEntry>;averages:Record<string,number>;rules:StoredRule[];nube:PagoNube}) {
  const [adding,setAdding]=useState(false),[editing,setEditing]=useState<number|null>(null);
  const known=new Set(channels.map(channel=>channel.provider));
  const list=[...channels,...connected.filter(provider=>!known.has(provider)&&['tiendanube','shopify','mercadolibre'].includes(provider)).map((provider):ChannelOverview=>({provider,orders:0,revenue:0,shipping:EMPTY,commissions:EMPTY,extras:0,taxes:0,methods:[]}))];
  const commissions=rules.filter(rule=>rule.category==='commission'),methods=channels.filter(channel=>isOwnChannel(channel.provider)).flatMap(channel=>channel.methods.map(item=>item.method.toLowerCase()));
  const unused=commissions.filter(rule=>!methods.some(method=>rule.match_value&&method.includes(rule.match_value.trim().toLowerCase()))),hasOwn=list.some(channel=>isOwnChannel(channel.provider));
  const usesNube=channels.some(channel=>channel.provider==='tiendanube'&&channel.methods.some(item=>/pago[-_ ]?nube/i.test(item.method)))||Boolean(nube.days||nube.plan);
  const saved=async()=>{await shared.onSaved();setAdding(false);setEditing(null);};
  if(!list.length)return <div className="p-card p-empty">Cuando conectes tu tienda o cargues ventas, acá ves el envío y la comisión de cada canal.</div>;
  return <><div className="p-ec-channels">{list.map(channel=><ChannelCard key={channel.provider} channel={channel} entry={own[channel.provider]||null} average={averages[channel.provider]??null} rules={commissions} nube={channel.provider==='tiendanube'&&usesNube?nube:null} {...shared}/>)}</div>
    {hasOwn&&(unused.length>0||shared.canManage)&&<div className="p-card p-ec-other">
      {unused.length>0&&<><h4>Comisiones que cargaste y no se usaron en este período</h4><ul>{unused.map(rule=><li key={rule.id}><div className="p-ec-line"><span><b>{rule.name}</b></span><span className="p-ec-value"><b className="p-mono">{ruleText(rule,shared.money)}</b></span>{shared.canManage?<button type="button" className="p-linkBtn" aria-expanded={editing===rule.id} onClick={()=>setEditing(editing===rule.id?null:rule.id)}>Cambiar</button>:<i/>}</div>
        {editing===rule.id&&<div className="p-ec-edit"><CommissionForm method={null} rule={rule} money={shared.money} onSaved={saved} onCancel={()=>setEditing(null)}/><button type="button" className="p-linkBtn p-ec-remove" onClick={()=>void removeCommission(rule,saved)}>Borrar esta comisión</button></div>}</li>)}</ul></>}
      {shared.canManage&&(adding?<CommissionForm method={null} rule={null} money={shared.money} onSaved={saved} onCancel={()=>setAdding(false)}/>:<button type="button" className="p-linkBtn" onClick={()=>setAdding(true)}>Cargar la comisión de otro medio de pago</button>)}
    </div>}</>;
}
