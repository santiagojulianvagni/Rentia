'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import ChangeForm, { Field, sendCosts, SincePicker, sinceDay, todayInArgentina, type Money, type Since } from './cost-change';
import RpDate from './rp-date';
import RpSelect from './rp-select';
import { confirmDialog } from './rp-confirm';
import { costInputEdit, parseCost, parsePercent } from '../../lib/amount-input';
import { activeOn, addDays, type StoredRule } from '../../lib/cost-rules';
import { channelLabel } from '../../lib/payment-costs';

type Shared={money:Money;canManage:boolean;onSaved:()=>Promise<unknown>};
const shortDay=(day:string)=>new Date(`${day}T12:00:00Z`).toLocaleDateString('es-AR',{day:'numeric',month:'short',year:day.slice(0,4)===todayInArgentina().slice(0,4)?undefined:'numeric',timeZone:'UTC'});
const dollars=(value:number)=>`US$ ${value.toLocaleString('es-AR',{maximumFractionDigits:2})}`;
const percentText=(value:number)=>`${value.toLocaleString('es-AR',{maximumFractionDigits:2})} %`;
const Before=({rule,format}:{rule:StoredRule;format:(period:{amount:number;percentage:number})=>string})=>{const last=rule.history.at(-1);return last?<span><span>{`Antes: ${format(last)}`}</span>, <span>{`hasta el ${shortDay(addDays(last.until,-1))}`}</span></span>:null;};

// Lo que se gasta en cada venta: la caja, la bolsa, la etiqueta, el regalo, o un % para quien ayuda a vender.
function PerSaleForm({rule,channels,money,onSaved,onCancel}:{rule:StoredRule|null;channels:string[];money:Money;onSaved:()=>Promise<unknown>;onCancel:()=>void}) {
  const [name,setName]=useState(rule?.name||''),[kind,setKind]=useState<'per_order'|'percentage_revenue'>(rule?.calculation==='percentage_revenue'?'percentage_revenue':'per_order');
  const [text,setText]=useState(rule?costInputEdit(rule.calculation==='percentage_revenue'?rule.percentage:rule.amount):''),[channel,setChannel]=useState(rule?.match_value||''),[since,setSince]=useState<Since>(rule?'hoy':'siempre'),[date,setDate]=useState(todayInArgentina);
  const percent=kind==='percentage_revenue',value=percent?parsePercent(text):parseCost(text),from=sinceDay(since,date),moved=rule&&value!==(percent?rule.percentage:rule.amount);
  const body=name.trim()&&value>0&&(!percent||value<=100)?{kind:'rule',id:rule?.id??null,category:'additional',name:name.trim(),match:channel||null,calculation:kind,amount:percent?0:value,usd:null,percentage:percent?value:0,startsAt:rule?rule.starts_at:from,endsAt:rule?.ends_at??null,dueDay:null,from:rule?from:null}:null;
  return <ChangeForm body={body} money={money} onSaved={onSaved} onCancel={onCancel}>
    <div className="p-ec-fields"><Field wide label="Qué es" value={name} onChange={setName} placeholder="Ej.: Caja y etiqueta"/>
      {!rule&&<div className="p-field"><span className="p-fieldLabel">Cómo se cuenta</span><div className="p-seg" role="group" aria-label="Cómo se cuenta">{([['per_order','$ por venta'],['percentage_revenue','% de la venta']] as const).map(([key,label])=><button type="button" key={key} className={kind===key?'p-on':''} aria-pressed={kind===key} onClick={()=>setKind(key)}>{label}</button>)}</div></div>}
      <Field label="Cuánto" value={text} onChange={setText} prefix={percent?undefined:<span>$</span>} suffix={percent?'%':undefined} placeholder="0"/>
      {channels.length>1&&<label className="p-field"><span className="p-fieldLabel">En qué ventas</span><span className="p-input"><RpSelect value={channel} aria-label="En qué ventas" onChange={event=>setChannel(event.target.value)}>{[<option key="" value="">Todas</option>,...channels.map(item=><option key={item} value={item}>{channelLabel(item)}</option>)]}</RpSelect></span></label>}</div>
    {(!rule||moved)&&<SincePicker label="¿Desde cuándo?" value={since} date={date} onValue={setSince} onDate={setDate}/>}
  </ChangeForm>;
}

async function removeRule(rule:StoredRule,message:string,onSaved:()=>Promise<unknown>) {
  if(!await confirmDialog({title:`¿Borrar ${rule.name}?`,message,confirmLabel:'Borrar',danger:true}))return;
  if(!(await sendCosts({kind:'remove',id:rule.id})).error)await onSaved();
}

export function PerSaleCosts({rules,channels,...shared}:Shared&{rules:StoredRule[];channels:string[]}) {
  const [editing,setEditing]=useState<number|'nuevo'|null>(null),{money,canManage}=shared,close=()=>setEditing(null),saved=async()=>{await shared.onSaved();close();};
  const value=(row:{amount:number;percentage:number},rule:StoredRule)=>rule.calculation==='percentage_revenue'?percentText(row.percentage):money(row.amount);
  return <div className="p-card p-ec-list">
    {rules.length>0&&<ul>{rules.map(rule=><li key={rule.id}><div className="p-ec-line"><span><b translate="no">{rule.name}</b><small className="p-ec-meta"><span>{rule.match_value?`Solo en ${channelLabel(rule.match_value)}`:'En todas las ventas'}</span>{rule.starts_at&&<span>{`Desde el ${shortDay(rule.starts_at)}`}</span>}<Before rule={rule} format={row=>value(row,rule)}/></small></span>
      <span className="p-ec-value"><b className="p-mono">{value(rule,rule)}</b><small>{rule.calculation==='percentage_revenue'?'de la venta':'por venta'}</small></span>{canManage?<button type="button" className="p-linkBtn" aria-expanded={editing===rule.id} onClick={()=>setEditing(editing===rule.id?null:rule.id)}>Editar</button>:<i/>}</div>
      {editing===rule.id&&<div className="p-ec-edit"><PerSaleForm rule={rule} channels={channels} money={money} onSaved={saved} onCancel={close}/><button type="button" className="p-linkBtn p-ec-remove" onClick={()=>void removeRule(rule,'Deja de restarse también en las ventas anteriores.',saved)}>Borrar</button></div>}</li>)}</ul>}
    {editing==='nuevo'?<PerSaleForm rule={null} channels={channels} money={money} onSaved={saved} onCancel={close}/>
      :<div className="p-ec-add">{!rules.length&&<p>¿Gastás en caja, bolsa, etiqueta o un regalo en cada pedido? Cargalo una vez y lo restamos de cada venta.</p>}{canManage&&<button type="button" className="p-btn p-small" onClick={()=>setEditing('nuevo')}><Plus className="p-i" aria-hidden="true"/>Agregar un costo por venta</button>}</div>}
  </div>;
}

function MonthlyForm({rule,suggested,money,usdRate,onSaved,onCancel}:{rule:StoredRule|null;suggested:string;money:Money;usdRate:number|null;onSaved:()=>Promise<unknown>;onCancel:()=>void}) {
  const [name,setName]=useState(rule?.name||suggested),[usd,setUsd]=useState(Boolean(rule?.amount_usd)),[text,setText]=useState(rule?costInputEdit(rule.amount_usd||rule.amount):'');
  const [day,setDay]=useState(rule?.due_day?String(rule.due_day):''),[starts,setStarts]=useState(rule?.starts_at||''),[ends,setEnds]=useState(rule?.ends_at||''),[since,setSince]=useState<Since>('hoy'),[date,setDate]=useState(todayInArgentina);
  const amount=parseCost(text),dueDay=day.trim()?Number(day):null,moved=Boolean(rule)&&(usd?amount!==rule!.amount_usd:Boolean(rule!.amount_usd)||amount!==rule!.amount);
  const body=name.trim()&&amount>0&&(dueDay===null||Number.isInteger(dueDay)&&dueDay>=1&&dueDay<=31)?{kind:'rule',id:rule?.id??null,category:'additional',name:name.trim(),match:null,calculation:'fixed_monthly',amount:usd?0:amount,usd:usd?amount:null,percentage:0,startsAt:starts||null,endsAt:ends||null,dueDay,from:moved?sinceDay(since,date):null}:null;
  return <ChangeForm body={body} money={money} onSaved={onSaved} onCancel={onCancel}>
    <div className="p-ec-fields"><Field wide label="Qué es" value={name} onChange={setName} placeholder="Ej.: Alquiler del depósito"/>
      <Field label="Por mes" value={text} onChange={setText} placeholder="0" prefix={<button type="button" className="p-ec-coin" aria-label={usd?'Cargarlo en pesos':'Cargarlo en dólares'} title={usd?'Pasar a pesos':'Pasar a dólares'} onClick={()=>setUsd(!usd)}>{usd?'US$':'$'}</button>}/>
      <Field label="Día en que se paga" value={day} onChange={setDay} placeholder="Opcional"/>
      <label className="p-field"><span className="p-fieldLabel">Empezó</span><span className="p-input"><RpDate value={starts} onChange={event=>setStarts(event.target.value)} aria-label="Cuándo empezó" placeholder="Desde siempre"/></span></label>
      <label className="p-field"><span className="p-fieldLabel">Termina</span><span className="p-input"><RpDate value={ends} onChange={event=>setEnds(event.target.value)} aria-label="Cuándo termina" placeholder="Sigue"/></span></label></div>
    <small className="p-sub">{usd?<>{usdRate&&amount>0&&<span>{`Hoy son ${money(amount*usdRate)}.`} </span>}<span>Se actualiza solo con tu cotización del dólar; los meses que ya cerraron no cambian.</span></>:'Si lo pagás en dólares, tocá el $ para cambiar la moneda.'}</small>
    {moved&&<SincePicker label="¿Desde cuándo pagás esto?" value={since} date={date} onValue={setSince} onDate={setDate}/>}
  </ChangeForm>;
}

const IDEAS=['Alquiler','Sueldos','Contador','Plan de la tienda','Aplicaciones','Internet y teléfono'];
export function MonthlyExpenses({rules,usdRate,onTaxes,...shared}:Shared&{rules:StoredRule[];usdRate:number|null;onTaxes:()=>void}) {
  const [editing,setEditing]=useState<number|'nuevo'|null>(null),[idea,setIdea]=useState(''),[old,setOld]=useState(false),{money,canManage}=shared,today=todayInArgentina();
  const close=()=>{setEditing(null);setIdea('');},saved=async()=>{await shared.onSaved();close();};
  const finished=rules.filter(rule=>rule.ends_at&&rule.ends_at<today),current=rules.filter(rule=>!finished.includes(rule)).sort((a,b)=>b.amount-a.amount),total=current.filter(rule=>activeOn(rule,today)).reduce((sum,rule)=>sum+rule.amount,0);
  const names=new Set(rules.map(rule=>rule.name.toLowerCase())),ideas=IDEAS.filter(item=>!names.has(item.toLowerCase()));
  async function finish(rule:StoredRule) {
    if(!await confirmDialog({title:`¿${rule.name} terminó?`,message:'Deja de restarse desde mañana. Los meses anteriores quedan como están.',confirmLabel:'Sí, terminó'}))return;
    if(!(await sendCosts({kind:'rule',id:rule.id,category:'additional',name:rule.name,match:null,calculation:'fixed_monthly',amount:rule.amount,usd:null,percentage:0,startsAt:rule.starts_at,endsAt:today,dueDay:rule.due_day??null,from:null})).error)await saved();
  }
  const row=(rule:StoredRule)=>{const later=rule.starts_at&&rule.starts_at>today;return <li key={rule.id}><div className="p-ec-line"><span><b translate={rule.managed_by?undefined:'no'}>{rule.name}</b><small className="p-ec-meta">{rule.managed_by&&<span>Sale de tus impuestos</span>}{rule.due_day&&<span>{`Se paga el ${rule.due_day}`}</span>}{rule.starts_at&&<span>{later?`Empieza el ${shortDay(rule.starts_at)}`:`Desde el ${shortDay(rule.starts_at)}`}</span>}{rule.ends_at&&<span>{rule.ends_at<today?`Terminó el ${shortDay(rule.ends_at)}`:`Termina el ${shortDay(rule.ends_at)}`}</span>}<Before rule={rule} format={period=>money(period.amount)}/></small></span>
    <span className="p-ec-value"><b className="p-mono">{money(rule.amount)}</b><small>{rule.amount_usd?`${dollars(rule.amount_usd)} por mes`:'por mes'}</small></span>
    {!canManage?<i/>:rule.managed_by?<button type="button" className="p-linkBtn" onClick={onTaxes}>Cambiar</button>:<button type="button" className="p-linkBtn" aria-expanded={editing===rule.id} onClick={()=>setEditing(editing===rule.id?null:rule.id)}>Editar</button>}</div>
    {editing===rule.id&&<div className="p-ec-edit"><MonthlyForm rule={rule} suggested="" money={money} usdRate={usdRate} onSaved={saved} onCancel={close}/><div className="p-ec-ends">{!(rule.ends_at&&rule.ends_at<=today)&&!later&&<button type="button" className="p-linkBtn" onClick={()=>void finish(rule)}>Ya no lo pago más</button>}<button type="button" className="p-linkBtn p-ec-remove" onClick={()=>void removeRule(rule,'Se borra también de los meses anteriores. Si solo dejaste de pagarlo, elegí «Ya no lo pago más».',saved)}>Borrar</button></div></div>}</li>;};
  return <div className="p-card p-ec-list">
    {current.length>0&&<ul>{current.map(row)}</ul>}
    {total>0&&<div className="p-ec-total"><span>Total por mes</span><b className="p-mono">{money(total)}</b></div>}
    {editing==='nuevo'?<MonthlyForm key={idea} rule={null} suggested={idea} money={money} usdRate={usdRate} onSaved={saved} onCancel={close}/>
      :<div className="p-ec-add">{!current.length&&<p>El alquiler, los sueldos, el contador: lo que pagás todos los meses, vendas o no. Se resta una sola vez de tu ganancia.</p>}
        {canManage&&<><button type="button" className="p-btn p-small" onClick={()=>setEditing('nuevo')}><Plus className="p-i" aria-hidden="true"/>Agregar un gasto</button>{ideas.length>0&&<div className="p-ec-ideas"><span>¿Pagás alguno de estos?</span>{ideas.map(item=><button type="button" key={item} className="p-chipBtn" onClick={()=>{setIdea(item);setEditing('nuevo');}}>{item}</button>)}</div>}</>}</div>}
    {finished.length>0&&<div className="p-ec-old"><button type="button" className="p-linkBtn" aria-expanded={old} onClick={()=>setOld(!old)}>{old?'Ocultar los que terminaron':finished.length===1?'Ver 1 que ya terminó':`Ver ${finished.length} que ya terminaron`}</button>{old&&<ul>{finished.map(row)}</ul>}</div>}
  </div>;
}
