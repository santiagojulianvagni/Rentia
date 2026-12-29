import { APP_URL, render, type Block, type Email } from './templates';
import { argentinaTime, formatShipBy, type DispatchItem } from '../meli-dispatch';
import { DISPATCH_NAMES, type DispatchChannel } from '../store-dispatch';

// Mail de despachos: lo que vence hoy y lo atrasado, con un bloque por canal para que no se mezclen.
export type DispatchGroup={channel:DispatchChannel;today:DispatchItem[];overdue:DispatchItem[]};
const hello=(name:string|null)=>{const first=(name||'').trim().split(/\s+/)[0];return first?`¡Hola, ${first}!`:'¡Hola!';};
const label=(item:DispatchItem)=>`Venta #${item.number||item.orderId}${item.title?` · ${item.title}`:''}`;
const count=(groups:DispatchGroup[],key:'today'|'overdue')=>groups.reduce((sum,group)=>sum+group[key].length,0);
const MAX_ROWS=8;

export function dispatchEmail(input:{ownerName:string|null;storeName:string;channels:DispatchGroup[];now:Date}):Email {
  const {channels,now}=input,today=count(channels,'today'),late=count(channels,'overdue');
  const only=channels.length===1?DISPATCH_NAMES[channels[0].channel]:null,meli=channels.some(group=>group.channel==='mercadolibre');
  const subject=today
    ?only?today===1?`Hoy vence 1 despacho de ${only}`:`Hoy vencen ${today} despachos de ${only}`:today===1?'Hoy vence 1 despacho':`Hoy vencen ${today} despachos`
    :only?late===1?`Tenés 1 venta de ${only} atrasada para despachar`:`Tenés ${late} ventas de ${only} atrasadas para despachar`:`Tenés ${late} ventas atrasadas para despachar`;
  const title=today?today===1?'Hoy tenés 1 venta para despachar':`Hoy tenés ${today} ventas para despachar`:late===1?'Se pasó el plazo de 1 despacho':`Se pasó el plazo de ${late} despachos`;
  const blocks:Block[]=[{kind:'p',text:today?`Esto es lo que ${input.storeName} tiene que mandar, separado por canal.`:`Ya pasó el plazo para mandar esto de ${input.storeName}.`}];
  for(const group of channels) {
    const name=DISPATCH_NAMES[group.channel],hours=group.channel==='mercadolibre';
    blocks.push({kind:'box',tone:group.overdue.length?'warn':'info',title:name,text:hours?'El plazo lo pone Mercado Libre. Si salen después, cuentan como demora en tu reputación.':'Según el plazo que tenés puesto en Despachos.'});
    const rows=[
      ...group.overdue.map(item=>[label(item),!item.shipBy?'Atrasada':hours?`Atrasada: era hasta ${formatShipBy(item.shipBy,now)}`:`Atrasada: era hasta ${formatShipBy(item.shipBy,now,true)}`] as [string,string]),
      ...group.today.map(item=>[label(item),hours&&item.shipBy?`Tenés hasta hoy a las ${argentinaTime(item.shipBy)}`:'Tenés hasta hoy'] as [string,string]),
    ],rest=rows.length-MAX_ROWS;
    blocks.push({kind:'rows',rows:rows.slice(0,MAX_ROWS)});
    if(rest>0)blocks.push({kind:'p',text:rest===1?'Y 1 venta más en el panel.':`Y ${rest} ventas más en el panel.`});
  }
  return {subject,...render({
    preheader:meli?'Despachalas antes de la hora que pide Mercado Libre para cuidar tu reputación.':'Mandalas hoy para cumplir tu plazo.',
    eyebrow:only?`Despachos de ${only}`:'Despachos',title,greeting:hello(input.ownerName),blocks,
    cta:{label:'Ver mis despachos',url:`${APP_URL}/panel?section=despachos`},
    note:channels.some(group=>group.channel!=='mercadolibre')?'Si alguna ya salió, marcala como enviada en tu tienda o en Despachos. Este aviso se puede apagar ahí.':'Si ya la despachaste, no tenés que hacer nada. Este aviso se puede apagar en Despachos.',
  })};
}
