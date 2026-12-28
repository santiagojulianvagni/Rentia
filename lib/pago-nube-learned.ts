// Lo que Pago Nube ya le cobró a esta tienda por cada medio y cantidad de cuotas. Sirve para estimar una
// venta cuyo cargo todavía no llegó: se parece mucho más a lo que van a cobrar que un promedio general.
export type LearnedFee={type:string;installments:number;rate:number;orders:number};

const kindOf=(type:string|null|undefined)=>{
  const text=(type||'').toLowerCase();
  if(/transfer|wire|pix/.test(text))return 'transfer';
  if(/debit|debito/.test(text))return 'debit';
  if(/credit|credito/.test(text))return 'credit';
  return text||null;
};
const planOf=(kind:string,installments:number|null|undefined)=>{
  const value=Number(installments);
  if(kind==='transfer'||kind==='debit')return 1;
  return Number.isInteger(value)&&value>0?value:null;
};

// Junta las filas de la base (una por tipo de pago y cuotas) en una tasa por medio y plan.
export function learnedFees(rows:Array<{payment_type:string|null;payment_installments:number|null;cost:number;sales:number;orders:number}>):LearnedFee[] {
  const plans=new Map<string,{type:string;installments:number;cost:number;sales:number;orders:number}>();
  for(const row of rows) {
    const type=kindOf(row.payment_type),installments=type?planOf(type,row.payment_installments):null;
    if(!type||installments===null||!(Number(row.sales)>0))continue;
    const key=`${type}|${installments}`,plan=plans.get(key)||{type,installments,cost:0,sales:0,orders:0};
    plan.cost+=Number(row.cost);plan.sales+=Number(row.sales);plan.orders+=Number(row.orders);plans.set(key,plan);
  }
  return [...plans.values()].map(plan=>({type:plan.type,installments:plan.installments,rate:plan.cost/plan.sales,orders:plan.orders})).filter(plan=>plan.rate>0&&plan.rate<0.8);
}

export function learnedPagoNubeFee(input:{total:number;currency:string;gateway:string|null|undefined;paymentType:string|null|undefined;installments:number|null|undefined},fees:LearnedFee[]|null|undefined):number|null {
  if(!fees?.length||input.currency!=='ARS'||!(input.total>0)||!/pago[-_ ]?nube|nuvem[-_ ]?pago/i.test(input.gateway||''))return null;
  const type=kindOf(input.paymentType),installments=type?planOf(type,input.installments):null;
  const fee=fees.find(item=>item.type===type&&item.installments===installments);
  return fee?Math.round((input.total*fee.rate+Number.EPSILON)*100)/100:null;
}
