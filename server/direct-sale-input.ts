import { z } from 'zod';
import { channelByProvider, channelForSale } from '../db/own-channels';
import { directSalesById, type SaleInput, type SaleRecord } from '../db/direct-sales';
import { DIRECT_PAYMENTS, DIRECT_PAYMENT_LABELS, DIRECT_PROVIDER, paymentHasFee, saleAmounts, type DirectPayment } from '../lib/direct-sales';
import { percentsAt, todayInArgentina } from '../lib/own-channels';
import { suggestedFee } from './own-channels';
import { HttpError } from './http/handler';

const money=z.number().finite().min(0).max(1e10);
// Los costos (comisión, envío, mercadería) pueden faltar: quien carga ventas sin ver la ganancia no los conoce.
export const SaleBody=z.object({
  date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  channel:z.string().regex(DIRECT_PROVIDER),
  payment:z.enum(DIRECT_PAYMENTS),
  commission:money.nullable().optional(),
  shipping:money.optional(),
  customer:z.string().trim().max(80).nullable().default(null),
  note:z.string().trim().max(120).nullable().default(null),
  items:z.array(z.object({variantId:z.number().int().positive(),quantity:z.number().int().min(1).max(100000),unitPrice:money})).max(50).default([]),
  amount:money.nullable().default(null),
  productCost:money.nullable().optional(),
  discount:money.default(0),
  // Lo que pagó hasta ahora. null: está cobrada entera.
  paid:money.nullable().default(null),
  stockDone:z.boolean().default(false),
});
export type SaleBodyInput=z.infer<typeof SaleBody>;
const cents=(value:number)=>Math.round(value*100)/100;

// La comisión de cobro: la del canal ese día o, si no tiene, la que suelen cobrar en la tienda.
export async function feeFor(userId:string,provider:string,payment:DirectPayment,amount:number,day=todayInArgentina()) {
  if(!paymentHasFee(payment))return 0;
  const channel=await channelByProvider(userId,provider),own=channel?percentsAt(channel,day).feePercent:0;
  return cents(amount*(own||await suggestedFee(userId))/100);
}

// De lo que manda la pantalla a lo que se guarda. old: la venta que se corrige; conserva los costos que no se mandaron.
export async function saleInput(userId:string,body:SaleBodyInput,old:SaleRecord|null):Promise<SaleInput> {
  if(body.date>todayInArgentina()||body.date<'2015-01-01') throw new HttpError(400,'invalid_date');
  if(!body.items.length&&!(body.amount&&body.amount>0)) throw new HttpError(400,'empty_sale');
  if(new Set(body.items.map(item=>item.variantId)).size!==body.items.length) throw new HttpError(400,'invalid_sale');
  const {subtotal,total}=saleAmounts(body);
  if(!(total>0)) throw new HttpError(400,'empty_sale');
  const channel=await channelForSale(userId,body.channel);
  if(!channel) throw new HttpError(404,'channel_not_found');
  const percents=percentsAt(channel,body.date),label=DIRECT_PAYMENT_LABELS[body.payment],paidNow=body.paid===null?total:Math.min(total,body.paid);
  const samePayment=old!==null&&old.payment===label&&Math.abs(old.total-total)<.005&&old.pending===(body.paid!==null&&body.paid<total);
  const commission=!paymentHasFee(body.payment)&&!(samePayment&&body.commission===undefined)?0:body.commission??(body.commission===undefined&&samePayment?old!.commission:await feeFor(userId,channel.provider,body.payment,paidNow,body.date));
  // Solo el monto y sin costo: el % de mercadería del canal, si lo tiene.
  const kept=old&&!old.items[0]?.source?old.items[0]?.unitCost||null:null,guess=percents.costPercent>0?cents(subtotal*percents.costPercent/100):null;
  return {date:body.date,provider:channel.provider,paymentLabel:label,commission,shipping:body.shipping??old?.shipping??0,customer:body.customer||null,note:body.note||null,items:body.items,amount:body.items.length?null:body.amount,
    productCost:body.items.length?null:body.productCost===undefined?kept??guess:body.productCost??guess,discount:body.discount,paid:body.paid!==null&&body.paid<total?body.paid:null,stockDone:body.stockDone};
}
export const saleById=async(userId:string,id:string)=>(await directSalesById(userId,[id]))[0]??null;
