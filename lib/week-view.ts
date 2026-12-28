// Resumen semanal: qué semana se mira, a dónde se fue la plata, qué campañas y qué avisos se muestran.
import type { BusinessAlert } from './alerts';
import type { CampaignProfitRow } from './campaign-profit';

export type Week={start:string;end:string};
const DAY=86400000;
const iso=(time:number)=>new Date(time).toISOString().slice(0,10);
const shift=(week:Week,days:number):Week=>({start:iso(Date.parse(week.start)+days*DAY),end:iso(Date.parse(week.end)+days*DAY)});

// Semanas de lunes a domingo en la hora de Argentina. 0 es la última completa, 1 la anterior y así.
// ONGOING es la semana en curso: del lunes hasta hoy.
export const ONGOING=-1;
export function panelWeek(offset:number,now=Date.now()):Week {
  const local=new Date(now-3*3600000),today=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate());
  const monday=today-((new Date(today).getUTCDay()+6)%7)*DAY;
  if(offset<0)return {start:iso(monday),end:iso(today)};
  const start=monday-7*DAY*(offset+1);
  return {start:iso(start),end:iso(start+6*DAY)};
}
// La semana en curso se compara con los mismos días de la anterior; una completa, con la completa anterior.
export const weekBefore=(week:Week)=>shift(week,-7);

// A dónde se fue la plata de la semana: cada costo y cuánto representa de cada $ 100 vendidos. Lo vendido es
// lo que tiene costos conocidos; la facturación cargada a mano sin costos va aparte.
export type WeekAccountInput={revenue:number;profitBeforeAds:number;profit:number;totalAdSpend?:number;fixedCosts?:number;productCost?:number;shipping?:number;commissions?:number;taxes?:number;refundLoss?:number;externalRevenue?:number};
export type AccountStep={key:'productos'|'envios'|'comisiones'|'impuestos'|'devoluciones'|'otros'|'anuncios'|'fijos';amount:number;per100:number|null};
export function weekAccount(m:WeekAccountInput) {
  const sold=Number(m.revenue)||0,num=(value:number|undefined)=>Number(value)||0;
  const known=num(m.productCost)+num(m.shipping)+num(m.commissions)+num(m.taxes)+num(m.refundLoss);
  const all:Array<[AccountStep['key'],number]>=[['productos',num(m.productCost)],['envios',num(m.shipping)],['comisiones',num(m.commissions)],['impuestos',num(m.taxes)],['devoluciones',num(m.refundLoss)],['otros',sold-num(m.profitBeforeAds)-known],['anuncios',num(m.totalAdSpend)],['fijos',num(m.fixedCosts)]];
  const steps=all.filter(([,amount])=>Math.round(Math.abs(amount))>0).map(([key,amount]):AccountStep=>({key,amount,per100:sold>0?amount/sold*100:null}));
  return {sold,steps,left:num(m.profit),external:num(m.externalRevenue)};
}

// Todas las campañas con gasto, de la que más gastó a la que menos: ninguna queda escondida por estar al límite.
export const weekCampaigns=(rows:CampaignProfitRow[])=>rows.filter(row=>row.spend>0).sort((a,b)=>b.spend-a.spend);

// Avisos que no repiten lo que ya dicen las tarjetas y la lista de campañas. El stock y las conexiones son de
// hoy: en semanas más viejas no corresponden. Si a alguna venta le falta el costo, se dice primero.
const SHOWN_ABOVE=new Set(['margin-low','margin-drop','sales-drop','campaigns']),ONLY_NOW=new Set(['stock','sync','meta-account','cashflow']);
export type WeekAlert=Pick<BusinessAlert,'id'|'title'|'action'|'section'>;
export function weekAlerts(alerts:BusinessAlert[],quality:{completeOrders:number;totalOrders:number}|null|undefined,offset:number):WeekAlert[] {
  const missing=quality?quality.totalOrders-quality.completeOrders:0;
  const costs:WeekAlert[]=missing>0?[{id:'week-costs',title:missing===1?'A 1 venta le falta un costo: la ganancia puede ser menos':`A ${missing} ventas les falta un costo: la ganancia puede ser menos`,action:'Completar costos',section:'costos'}]:[];
  return [...costs,...alerts.filter(alert=>alert.kind!=='info'&&!SHOWN_ABOVE.has(alert.id)&&(offset<=0||!ONLY_NOW.has(alert.id)))];
}
