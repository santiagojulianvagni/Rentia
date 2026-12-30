'use client';

import { CalendarDays, Camera, Handshake, MessageCircle, Package, Shirt, Store, Tag, type LucideIcon } from 'lucide-react';
import type { ChannelBook } from '../../db/own-channels';
import type { CostRule } from '../../lib/cost-engine';
import { directKindOf } from '../../lib/direct-sales';
import type { ChannelKind } from '../../lib/own-channels';
import type { TaxPeriod } from '../../lib/tax-setup';

// Lo que comparten las partes de «Otros canales».
export type Money=(value:number)=>string;
export type SaleRow={id:string;number:string;provider:string;createdAt:string;payment:string|null;total:number;subtotal:number;discount:number;paid:number|null;pending:boolean;owed:number;discounted?:string[];shipping:number|null;commission:number|null;customer:string|null;note:string|null;items:Array<{variantId:number|null;provider:string|null;name:string;variant:string|null;sku:string|null;quantity:number;unitPrice:number}>;productCost?:number|null;costMissing?:boolean;profit?:number|null};
export type PendingStock={variantId:number;provider:string;name:string;variant:string|null;sku:string|null;store:number;units:number;leave:number};
export type OwnData={channels:ChannelBook[];unassigned:{days:number;first:string;last:string}|null;owed:SaleRow[];stock:PendingStock[];customers:string[];costs:{taxPercent:number;taxHistory:TaxPeriod[];feePercent:number;rules:CostRule[]}};

const ICONS:Record<ChannelKind,LucideIcon>={whatsapp:MessageCircle,instagram:Camera,local:Store,mayorista:Package,showroom:Shirt,feria:CalendarDays,revendedores:Handshake,otro:Tag};
export function ChannelIcon({kind}:{kind:ChannelKind|string|null}) {
  const Icon=ICONS[(kind||'otro') as ChannelKind]||ICONS[directKindOf(String(kind))||'otro'];
  return <span className="p-oc-icon" aria-hidden="true"><Icon/></span>;
}
export const dayLabel=(day:string,options:Intl.DateTimeFormatOptions={day:'numeric',month:'short'})=>new Date(`${day.slice(0,10)}T12:00:00Z`).toLocaleDateString('es-AR',{...options,timeZone:'UTC'});
export const count=(value:number)=>value.toLocaleString('es-AR');
export const onlyAmount=(value:string)=>value.replace(/[^\d.,]/g,'');

const ERRORS:Record<string,string>={
  forbidden:'No tenés permiso para hacer esto. Pedíselo a quien administra la tienda.',
  invalid_date:'Elegí una fecha de hoy o anterior.',
  empty_sale:'Agregá al menos un producto o el monto de la venta.',
  invalid_products:'Algún producto ya no está en tu catálogo. Sacalo y volvé a agregarlo.',
  name_taken:'Ya tenés un canal con ese nombre.',
  too_many_channels:'Podés tener hasta 20 canales.',
  sale_not_found:'Esa venta ya no existe. Recargá la página.',
  already_paid:'Esa venta ya estaba cobrada.',
  channel_not_found:'Ese canal ya no existe. Recargá la página.',
};
export async function send<T=Record<string,unknown>>(method:'POST'|'PATCH'|'PUT'|'DELETE',path:string,body:unknown):Promise<{data?:T;error?:string}> {
  try {
    const response=await fetch(path,{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    const data=await response.json().catch(()=>null) as (T&{error?:string})|null;
    if(response.ok&&data)return {data};
    return {error:ERRORS[response.status===403?'forbidden':String(data?.error)]||'No pudimos guardarlo. Revisá los datos y probá de nuevo.'};
  }catch{return {error:'No pudimos confirmar el guardado. Revisá tu conexión y probá de nuevo.'};}
}
