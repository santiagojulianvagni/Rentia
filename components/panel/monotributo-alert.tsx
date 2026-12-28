'use client';

import { useEffect, useMemo, useState } from 'react';
import { Gauge } from 'lucide-react';
import { monotributoAdvice, monotributoAlertKind, monotributoModel, monthLong, monthShort } from '../../lib/monotributo';
import { loadMonotributo, pctOf, pesos, type MonotributoData } from './monotributo';

// Aviso corto del Dashboard: solo para monotributistas con categoría, cuando lo vendido en 12 meses
// llega al 85 % del tope o, al ritmo de los últimos 3 meses, lo pasa antes de la próxima recategorización.
// Pide el modo liviano (?alert=1): si la tienda no es monotributista, el servidor no lee las ventas.
// Sin permiso para ver Finanzas (o sin datos) no muestra nada.
export default function MonotributoAlert({onNavigate}:{onNavigate:(section:string)=>void}) {
  const [data,setData]=useState<MonotributoData|null>(null);
  useEffect(()=>{let cancelled=false;loadMonotributo(true).then(value=>{if(!cancelled)setData(value);}).catch(()=>undefined);return ()=>{cancelled=true;};},[]);
  const model=useMemo(()=>data&&data.months&&data.settings?.enabled===true&&data.settings.category?monotributoModel({today:data.today,months:data.months,category:data.settings.category,activity:data.settings.activity,firstMonth:data.firstMonth},data.table):null,[data]);
  const kind=model?monotributoAlertKind(model):null;
  if(!model||!kind)return null;
  const recat=model.recats[0];
  const title=kind==='lower'?`Podés bajar a la categoría ${recat.category} del monotributo y pagar ${pesos(-(recat.feeDiff||0))} menos por mes`
    :kind==='over'?`Pasaste el tope de la categoría ${model.category} del monotributo`
    :kind==='recat'?(recat.change==='out'?`En la recategorización de ${monthLong(recat.month)} te pasás del monotributo`:`En la recategorización de ${monthLong(recat.month)} pasás a la categoría ${recat.category}`)
    :kind==='cross'&&model.cross?`A este ritmo pasás el tope de la categoría ${model.category} en ${monthLong(model.cross.month)}`
    :`Llegaste al ${pctOf(model.usedShare)} del tope de la categoría ${model.category} del monotributo`;
  // Pasado el tope de la K no hay recategorización que esperar.
  const detail=monotributoAdvice(model,data?.table)==='exit'?'Es el tope máximo: la ley te deja afuera desde el día en que lo pasaste. Hablá hoy con tu contador.':kind==='lower'?`De ${monthShort(recat.firstCounted)} a ${monthShort(recat.lastCounted)} vendiste ${pesos(recat.value)}. El trámite es hasta el 5 de ${monthLong(recat.month)}.`:kind==='recat'
    ?`De ${monthShort(recat.firstCounted)} a ${monthShort(recat.lastCounted)} vendiste ${pesos(recat.value)} y el tope de la ${model.category} es ${pesos(model.cap)}. El trámite es hasta el 5 de ${monthLong(recat.month)}.`
    :`Vendiste ${pesos(model.actual12)} en 12 meses y el tope es ${pesos(model.cap)}.${recat?` La próxima recategorización es hasta el 5 de ${monthLong(recat.month)}.`:''}`;
  return <div className="p-notice p-warning" role="status"><Gauge className="p-i" aria-hidden="true"/><div><b>{title}</b><p>{detail} Es una estimación: revisala con tu contador.</p></div><button type="button" className="p-btn p-small p-primary" onClick={()=>onNavigate('monotributo')}>Ver el termómetro</button></div>;
}
