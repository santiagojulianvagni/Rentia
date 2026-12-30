import type { BillingProfile, PlanPayment } from '../../lib/plan-billing';
import type { SentEmail } from '../../lib/email/names';
import type { MonthSales } from '../../lib/plan-usage';

// Lo que comparten las partes de «Plan y facturación».
export type Billing={profile:BillingProfile;saved:boolean};
// Se lee al abrir la pantalla; las respuestas a las acciones (baja, cambio…) no lo traen.
export type PlanExtras={months?:MonthSales[];emails?:SentEmail[];billing?:Billing|null;enterpriseAskedAt?:string|null;payments?:PlanPayment[]};
export type OfficialRate={sell:number;updatedAt:string|null};

const zone='America/Argentina/Buenos_Aires';
export const count=(value:number)=>new Intl.NumberFormat('es-AR').format(value);
export const pesos=(value:number)=>`$ ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:0}).format(Math.round(value))}`;
export const usd=(value:number)=>`USD ${new Intl.NumberFormat('es-AR',{minimumFractionDigits:Number.isInteger(value)?0:2,maximumFractionDigits:2}).format(value)}`;
export const amountText=(value:number,currency:string)=>currency==='USD'?usd(value):pesos(value);
export const longDay=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',year:'numeric',timeZone:zone}).format(new Date(value));
export const shortDay=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',year:'numeric',timeZone:zone}).format(new Date(value));
export const rateDay=(value:string|null)=>value?new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'numeric',timeZone:zone}).format(new Date(value)):null;
