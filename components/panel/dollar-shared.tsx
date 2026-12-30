import type { PendingDollars } from '../../lib/dollar-use';
import type { LiveRates, QuotePoint, RateSettings, RateType } from '../../lib/exchange-rates';

// Lo que comparten las partes de «Cotización dólar».
// currency: en qué moneda vende la tienda.
export type DollarData={settings:RateSettings;live:LiveRates;currency:string;pending:PendingDollars};
export type History={points:QuotePoint[];late:boolean};
export type Money=(value:number)=>string;
// Pesos y dólares tal cual, sin pasar por la moneda en que se está mirando el panel.
const format=(currency:string,digits:number)=>new Intl.NumberFormat('es-AR',{style:'currency',currency,minimumFractionDigits:0,maximumFractionDigits:digits});
const WHOLE=format('ARS',0),CENTS=new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:2});
export const pesos=(value:number|null|undefined)=>value==null?'—':Number.isInteger(Math.round(value*100)/100)?WHOLE.format(value):CENTS.format(value);
export const wholePesos=(value:number)=>WHOLE.format(value);
export const dollars=(value:number)=>`US$ ${value.toLocaleString('es-AR',{maximumFractionDigits:Math.abs(value)<100?2:0})}`;
export const percentText=(value:number)=>`${value.toLocaleString('es-AR',{maximumFractionDigits:1})} %`;
export const dayText=(day:string,year=false)=>new Date(`${day}T12:00:00Z`).toLocaleDateString('es-AR',{timeZone:'UTC',day:'numeric',month:'short',...(year?{year:'numeric'}:{})});
export const daysBefore=(day:string,days:number)=>new Date(Date.parse(`${day}T12:00:00Z`)-days*86_400_000).toISOString().slice(0,10);

export const rateNames:Record<RateType,string>={official:'Dólar oficial',blue:'Dólar blue',mep:'Dólar MEP',card:'Dólar tarjeta',ccl:'Contado con liqui',wholesale:'Dólar mayorista',crypto:'Dólar cripto',manual:'Dólar manual'};
export const rateHints:Record<RateType,string>={official:'El de los bancos',blue:'El de la calle',mep:'El que se compra con bonos',card:'El oficial más 30 %',ccl:'Para mandar dólares afuera',wholesale:'El de importadores y exportadores',crypto:'El de las billeteras cripto',manual:'Lo escribís vos'};
