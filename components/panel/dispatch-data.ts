'use client';

import { useCallback, useEffect, useState } from 'react';
import { argentinaTime, classifyDispatch, type DispatchItem } from '../../lib/meli-dispatch';
import { DISPATCH_NAMES } from '../../lib/store-dispatch';
import type { DispatchView } from '../../server/dispatch-view';

// Despachos de todos los canales. El panel los vuelve a pedir cuando cambian los datos del resumen y recalcula
// "atrasada" / "vence hoy" cada minuto con la hora actual.
export type DispatchData=DispatchView;
export const channelOf=(item:DispatchItem)=>item.channel||'mercadolibre';

export function useDispatchOps(refreshKey:unknown) {
  const [data,setData]=useState<DispatchData|null>(null),[now,setNow]=useState<Date|null>(null),[turn,setTurn]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/dispatch',{cache:'no-store',signal:controller.signal}).then(response=>response.ok?response.json() as Promise<DispatchData>:null).then(value=>{if(value)setData(value);}).catch(()=>undefined);
    return ()=>controller.abort();
  },[refreshKey,turn]);
  useEffect(()=>{queueMicrotask(()=>setNow(new Date()));const timer=window.setInterval(()=>setNow(new Date()),60000);return ()=>window.clearInterval(timer);},[]);
  const reload=useCallback(()=>setTurn(value=>value+1),[]);
  const dispatch=data&&now?classifyDispatch(data.dispatch,now):null;
  const count=(channel:string)=>{const items=(dispatch?.items||[]).filter(item=>channelOf(item)===channel),of=(state:string)=>items.filter(item=>item.state===state);return {items,overdue:of('overdue').length,today:of('today').length,first:of('today')[0]};};
  const meli=count('mercadolibre');
  return {data,now,dispatch,count,reload,setData,shippingRuleChange:data?.shippingRuleChange??null,
    alert:dispatch&&data?.connected?{overdue:meli.overdue,today:meli.today,firstTodayTime:meli.first?.shipBy?argentinaTime(meli.first.shipBy):null}:null,
    storeAlerts:dispatch&&data?data.channels.filter(channel=>channel!=='mercadolibre').map(channel=>({channel,name:DISPATCH_NAMES[channel],overdue:count(channel).overdue,today:count(channel).today})):null};
}
export type DispatchOps=ReturnType<typeof useDispatchOps>;
// Cantidad para el número del menú: atrasadas más las que vencen hoy, de todos los canales.
export const dispatchBadge=(ops:DispatchOps)=>ops.dispatch?ops.dispatch.overdue+ops.dispatch.today:0;
