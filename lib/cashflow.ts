// Punto de equilibrio y proyección de cierre de mes.
// - Costos fijos del mes: los gastos "fijos mensuales" activos (alquiler, sueldos, etc.).
// - Margen de contribución: lo que queda de cada peso vendido después de los costos que
//   crecen con las ventas (productos, envíos, comisiones, impuestos, reembolsos, publicidad
//   y gastos porcentuales). Con ese margen se pagan los costos fijos.
// - Punto de equilibrio: facturación necesaria para que el margen cubra los costos fijos.
// Solo se usa la facturación de la tienda: la facturación externa no tiene costos conocidos.

export type CashflowRule={id?:number;category:string;calculation:string;amount:number;percentage:number;starts_at:string|null;ends_at:string|null;enabled:number|boolean;name:string};
export type CashflowMetrics={revenue:number;productCost:number;shipping:number;commissions:number;taxes:number;additional?:number;refundLoss?:number;totalAdSpend?:number;adSpend?:number;orders:number};
export type CashflowInput={month:string;today:string;metrics:CashflowMetrics;rules:CashflowRule[];recentDaily:number[];recentAdsDaily?:number|null;reference?:CashflowMetrics|null};
export type CashflowStatus='cubierto'|'en-camino'|'en-riesgo'|'sin-datos';
// Debajo de este margen de contribución (del mes completo) avisamos que el margen es finito.
export const THIN_MARGIN=0.05;
// Con menos órdenes que estas en el mes, lo que deja cada venta nueva sale de los últimos 30 días (reference):
// el día 1 no hay ventas y con una o dos una sola venta definiría todo el mes.
export const MIN_MONTH_ORDERS=10;

const DAY=24*60*60*1000;
const time=(date:string)=>Date.parse(`${date}T00:00:00Z`);
// Redondeo para arriba de cantidades (órdenes) sin que un error de coma flotante sume una de más.
const ceilCount=(value:number)=>Math.ceil(value-1e-9);

export function daysInMonth(month:string) {
  const [year,index]=month.split('-').map(Number);
  return new Date(Date.UTC(year,index,0)).getUTCDate();
}

// Costos fijos del mes: un gasto que empieza o termina a mitad de mes cuenta por los días activos.
export function monthlyFixedCosts(rules:CashflowRule[],month:string) {
  const start=time(`${month}-01`),days=daysInMonth(month),end=start+days*DAY;
  const rows=new Map<number|string,{name:string;amount:number}>();
  // Un gasto que cambió de monto viene en tramos con el mismo id: es un solo renglón.
  rules.filter(rule=>rule.category==='additional'&&rule.calculation==='fixed_monthly'&&Number(rule.enabled)).forEach((rule,index)=>{
    const from=Math.max(start,rule.starts_at?Date.parse(rule.starts_at):start);
    const to=Math.min(end,rule.ends_at?Date.parse(rule.ends_at)+(rule.ends_at.length<=10?DAY:0):end);
    const share=to>from?(to-from)/(days*DAY):0;
    const key=rule.id??`r${index}`;
    rows.set(key,{name:rule.name,amount:(rows.get(key)?.amount||0)+Number(rule.amount||0)*share});
  });
  return [...rows.values()].filter(item=>item.amount>0);
}

// Lo que se suma a cada venta (la caja, un % para la agencia), como parte de lo vendido: lo que ya descontó el
// panel en ese período; sin ese dato, los % que valen hoy.
export function extraCostRate(metrics:CashflowMetrics,rules:CashflowRule[],today:string) {
  if(metrics.additional!==undefined&&metrics.revenue>0)return metrics.additional/metrics.revenue;
  return rules.filter(rule=>rule.category==='additional'&&rule.calculation==='percentage_revenue'&&Number(rule.enabled)&&(!rule.starts_at||rule.starts_at<=today)&&(!rule.ends_at||rule.ends_at>=today)).reduce((sum,rule)=>sum+Number(rule.percentage||0)/100,0);
}

export function cashflow(input:CashflowInput) {
  const {metrics,month}=input;
  const totalDays=daysInMonth(month);
  const elapsed=Math.min(totalDays,Math.max(1,Math.floor((time(input.today)-time(`${month}-01`))/DAY)+1));
  const daysLeft=totalDays-elapsed;
  const fixedItems=monthlyFixedCosts(input.rules,month);
  const fixed=fixedItems.reduce((sum,item)=>sum+item.amount,0);
  const ads=metrics.totalAdSpend??metrics.adSpend??0;
  const variable=metrics.productCost+metrics.shipping+metrics.commissions+metrics.taxes+(metrics.refundLoss||0)+ads;
  // Margen de lo que va del mes (después de publicidad) y margen antes de publicidad.
  const marginSoFar=metrics.revenue>0?1-variable/metrics.revenue-extraCostRate(metrics,input.rules,input.today):null;
  const monthMarginBeforeAds=marginSoFar!==null?marginSoFar+ads/metrics.revenue:null;
  const reference=input.reference&&metrics.orders<MIN_MONTH_ORDERS&&input.reference.revenue>0&&input.reference.orders>metrics.orders?input.reference:null;
  // Lo que deja cada peso de ventas nuevas antes de publicidad: el del mes o, con pocas ventas, el de referencia.
  const marginBeforeAds=reference?1-(reference.productCost+reference.shipping+reference.commissions+reference.taxes+(reference.refundLoss||0))/reference.revenue-extraCostRate(reference,input.rules,input.today):monthMarginBeforeAds;
  // Ritmo diario: promedio de los últimos días con datos (incluye días sin ventas como cero).
  const recent=input.recentDaily.length?input.recentDaily:[metrics.revenue/elapsed];
  const pace=recent.reduce((sum,value)=>sum+value,0)/recent.length;
  // Un solo modelo de publicidad para la proyección, el calendario y el simulador:
  // - Lo que ya pasó en el mes se toma tal cual (ventas, costos y publicidad reales).
  // - Para los días que faltan, las ventas siguen al ritmo de los últimos 14 días y la publicidad
  //   también: el gasto diario de esos mismos 14 días. La publicidad es un presupuesto por día que
  //   se paga venda lo que venda, así que la proyectamos en pesos por día y no como % de la venta;
  //   y usar la misma ventana que el ritmo de venta evita mezclar un mes viejo con días nuevos.
  // - Sin el dato de los 14 días, la publicidad sigue la misma proporción de la venta que en el mes.
  const dailyAds=input.recentAdsDaily!==undefined&&input.recentAdsDaily!==null&&Number.isFinite(input.recentAdsDaily)?Math.max(0,input.recentAdsDaily):metrics.revenue>0?pace*ads/metrics.revenue:0;
  // Lo que deja un día de ventas nuevas después de sus costos y la publicidad (antes de gastos fijos).
  const leftPerDay=marginBeforeAds===null?null:pace*marginBeforeAds-dailyAds;
  const newSales=pace*daysLeft;
  const newContribution=leftPerDay===null?null:leftPerDay*daysLeft;
  const projectedRevenue=metrics.revenue+newSales;
  // Sin ventas todavía pero con referencia: lo que pasó es la publicidad (y otros costos) ya gastada.
  const contributionSoFar=marginSoFar!==null?metrics.revenue*marginSoFar:reference?-variable:null;
  // Margen de contribución del mes completo (lo real más lo proyectado), para mostrar.
  const margin=contributionSoFar===null||newContribution===null||projectedRevenue<=0?null:(contributionSoFar+newContribution)/projectedRevenue;
  // Punto de equilibrio con la misma cuenta que la proyección (no con el margen mezclado del mes):
  // lo vendido ya dejó su contribución real; lo que falta cubrir sale de las ventas nuevas, con lo que
  // deja cada peso nuevo después de la publicidad de los últimos 14 días (newMargin).
  const newMargin=leftPerDay!==null&&pace>0?leftPerDay/pace:null;
  const missing=contributionSoFar===null?null:fixed-contributionSoFar;
  const covered=fixed>0&&missing!==null&&missing<=0;
  // Ya cubierto: la facturación con la que se llegó (con el margen de lo que va del mes, que es > 0).
  // Sin cubrir: lo vendido + lo que falta vender con el margen de las ventas nuevas.
  const breakEven=fixed<=0||missing===null?null:covered?fixed/marginSoFar!:newMargin!==null&&newMargin>0?metrics.revenue+missing/newMargin:null;
  const fixedLeft=fixed*daysLeft/totalDays;
  const profitSoFar=contributionSoFar===null?null:contributionSoFar-fixed*elapsed/totalDays;
  // Cierre del mes = lo ganado hasta hoy + lo que dejan los días que faltan − gastos fijos que faltan.
  const projectedProfit=profitSoFar===null||newContribution===null?null:profitSoFar+newContribution-fixedLeft;
  // Cuánto cambia la ganancia del mes por cada día que pasa al ritmo de hoy.
  const dailyNet=leftPerDay===null?null:leftPerDay-fixed/totalDays;
  // Si desde hoy la publicidad se lleva $1 más de cada $100 vendidos.
  const profitIfAdsUp1=projectedProfit===null?null:projectedProfit-0.01*newSales;
  const thin=margin!==null&&margin>0&&margin<THIN_MARGIN;
  const remaining=breakEven===null?null:covered?0:Math.max(0,breakEven-metrics.revenue);
  const perDay=remaining===null||daysLeft<=0?null:remaining/daysLeft;
  const averageOrder=reference?reference.revenue/reference.orders:metrics.orders>0?metrics.revenue/metrics.orders:null;
  // Órdenes que faltan EN TOTAL hasta fin de mes (no por día); y las de por día, aparte.
  const ordersNeeded=remaining!==null&&averageOrder?ceilCount(remaining/averageOrder):null;
  const ordersPerDayNeeded=perDay!==null&&averageOrder?perDay/averageOrder:null;
  const ordersPerDayNow=averageOrder?pace/averageOrder:null;
  // Día estimado en que se cubren los costos fijos, si se llega dentro del mes.
  let breakEvenDay:string|null=null;
  // Cada día nuevo deja leftPerDay: se cubre el día en que eso suma lo que falta (missing).
  if(breakEven!==null&&!covered&&missing!==null&&leftPerDay!==null&&leftPerDay>0) {
    const extra=ceilCount(missing/leftPerDay);
    if(extra<=daysLeft)breakEvenDay=new Date(time(input.today)+extra*DAY).toISOString().slice(0,10);
  }
  // En camino = la ganancia proyectada no es negativa (lo mismo que facturación proyectada ≥ equilibrio).
  const status:CashflowStatus=breakEven===null?'sin-datos':covered?'cubierto':projectedProfit!==null&&projectedProfit>=0?'en-camino':'en-riesgo';
  // marginBeforeAds dice si la pérdida viene de los anuncios o de los costos de lo que se vende.
  return {month,totalDays,elapsed,daysLeft,fixed,fixedItems,fixedLeft,margin,newMargin,marginSoFar,marginBeforeAds,monthMarginBeforeAds,contributionSoFar,usesReference:reference!==null,thin,breakEven,pace,dailyAds,leftPerDay,newSales,newContribution,projectedRevenue,profitSoFar,projectedProfit,dailyNet,profitIfAdsUp1,remaining,perDay,averageOrder,ordersNeeded,ordersPerDayNeeded,ordersPerDayNow,breakEvenDay,status,shortfall:breakEven!==null&&!covered&&projectedRevenue<breakEven?breakEven-projectedRevenue:0};
}

// Por qué no hay punto de equilibrio, para no decir "sin datos" cuando los datos alcanzan:
// - sin-ventas: todavía no hay facturación en el mes.
// - sin-gastos-fijos: no hay gastos fijos cargados (no hay nada que cubrir).
// - publicidad: antes de publicidad cada venta deja plata, pero los anuncios se llevan más.
// - costos: ya antes de publicidad las ventas no cubren sus propios costos.
// - sin-ritmo: hay ventas en el mes, pero en los últimos 14 días no hubo y faltan cubrir los fijos.
// Se mira lo que deja cada venta nueva (newMargin), que es lo que tiene que cubrir lo que falta.
export type NoBreakEvenReason='sin-ventas'|'sin-gastos-fijos'|'publicidad'|'costos'|'sin-ritmo';
export function noBreakEvenReason(result:{margin:number|null;newMargin?:number|null;marginBeforeAds?:number|null;fixed:number;breakEven:number|null}):NoBreakEvenReason|null {
  if(result.breakEven!==null)return null;
  if(result.margin===null)return 'sin-ventas';
  const sale=result.newMargin===undefined?result.margin:result.newMargin;
  if(sale===null)return result.fixed>0?'sin-ritmo':'sin-gastos-fijos';
  if(sale<=0)return result.marginBeforeAds!==null&&result.marginBeforeAds!==undefined&&result.marginBeforeAds>0?'publicidad':'costos';
  return result.fixed>0?null:'sin-gastos-fijos';
}

// Frase corta para cada motivo. En Cashflow, publicidad y costos van debajo del título "Con el margen de
// hoy no hay punto de equilibrio", así que no lo repiten.
export const NO_BREAK_EVEN_TEXT:Record<NoBreakEvenReason,string>={
  'sin-ventas':'Todavía no hay ventas este mes.',
  'sin-gastos-fijos':'Cargá tus gastos fijos para calcularlo.',
  publicidad:'Este mes la publicidad se lleva más de lo que dejan las ventas. Revisá el gasto en anuncios.',
  costos:'Este mes los costos de lo que vendés superan lo que facturás. Revisá precios y costos.',
  'sin-ritmo':'En los últimos 14 días no hubo ventas: a este ritmo no llegás a cubrir los gastos fijos.',
};

// Calendario de las próximas semanas (bloques de 7 días desde hoy).
// Entradas: cobros pendientes de ventas ya hechas y el margen de las ventas nuevas al ritmo
// actual (suponiendo que se repone la mercadería que se vende). Salidas: gastos fijos en su
// día de pago (los que no tienen día se reparten parejo), la publicidad al ritmo actual y los pagos
// pendientes de importaciones y los pagos anotados (pedidos de stock) en su fecha (importOutflows en lib/imports).
// Pedido de stock anotado (con unidades): el margen de ventas nuevas ya descuenta, día por día, el costo de
// reponer lo que se vende (goodsRate = costo de productos / facturación). La plata del pedido ES esa
// reposición: desde el día del pago, la mercadería que se vende sale de ese pedido y no se vuelve a
// descontar (stockCovered), al ritmo del producto (unidades por día × costo de cada una) y hasta el
// valor del pedido. Sin el ritmo del producto, hasta el costo de productos de todas las ventas del día.
// Nunca más que ese costo por día. Solo cambia la plata: la ganancia del mes sigue igual.
// Con closeMonth (lo que usa el panel) el calendario sigue la misma cuenta que la proyección del mes:
// arranca mañana (hoy ya está en lo ganado hasta hoy), corta una semana en el último día del mes y
// lleva la ganancia del mes acumulada, que en ese último día da justo la ganancia proyectada.
// Los cobros, pagos de hoy y vencidos van en la primera semana.
// salesDelay: la parte de las ventas (share) que se acredita a los N días (Pago Nube con plazo cargado). Esa
// plata entra N días después (salesCash, y con ella la mercadería ya pagada); la ganancia no cambia (newSales).
export type ScheduleRule=CashflowRule&{due_day?:number|null};
export type ScheduleInput={today:string;weeks?:number;receivables:{pagoNube:Array<{date:string;amount:number}>;mercadolibre:{amount:number}};rules:ScheduleRule[];dailySales:number;marginBeforeAds:number|null;dailyAds:number;openingBalance?:number|null;importPayments?:Array<{name:string;date:string;amount:number}>;plannedPayments?:Array<{name:string;date:string;amount:number;units?:number|null;dailyUnits?:number|null}>;goodsRate?:number|null;salesDelay?:{days:number;share:number}|null;closeMonth?:{month:string;profitSoFar:number;fixed:number}|null};
export type ScheduleWeek={start:string;end:string;days:number;collections:number;newSales:number;salesCash:number;fixed:number;fixedItems:Array<{name:string;date:string;amount:number}>;ads:number;imports:number;importItems:Array<{name:string;date:string;amount:number}>;planned:number;plannedItems:Array<{name:string;date:string;amount:number}>;stockCovered:number;net:number;balance:number|null;profitChange:number|null;monthProfit:number|null};

export function weeklySchedule(input:ScheduleInput):ScheduleWeek[] {
  const close=input.closeMonth??null,today=time(input.today),weeks=input.weeks??5;
  const monthEnd=close?time(`${close.month}-01`)+(daysInMonth(close.month)-1)*DAY:null;
  const active=(rule:ScheduleRule,day:number)=>Number(rule.enabled)&&rule.category==='additional'&&rule.calculation==='fixed_monthly'&&(!rule.starts_at||Date.parse(rule.starts_at)<=day)&&(!rule.ends_at||Date.parse(rule.ends_at)+(rule.ends_at.length<=10?DAY:0)>day);
  let balance=input.openingBalance??null,monthProfit=close?close.profitSoFar:null;
  const result:ScheduleWeek[]=[];
  const goodsPerDay=input.marginBeforeAds!==null&&(input.goodsRate||0)>0?Math.max(0,input.dailySales)*input.goodsRate!:0;
  const stock=(input.plannedPayments||[]).filter(item=>(item.units||0)>0&&item.amount>0).map(item=>({start:time(item.date),left:item.amount,perDay:(item.dailyUnits||0)>0?item.amount/item.units!*item.dailyUnits!:Infinity}));
  let from=close?today+DAY:today;
  const firstDay=from,delay=Math.max(0,Math.round(input.salesDelay?.days||0)),late=delay>0?Math.min(1,Math.max(0,input.salesDelay?.share||0)):0;
  const coveredByDay=new Map<number,number>();
  for(let index=0;index<weeks;index++){
    let to=from+6*DAY;
    // La semana que cruza el fin de mes se corta en el último día.
    if(monthEnd!==null&&from<=monthEnd&&to>monthEnd)to=monthEnd;
    const days=Math.round((to-from)/DAY)+1;
    const inRange=(date:string)=>time(date)>=from&&time(date)<=to;
    const first=index===0;
    const collections=input.receivables.pagoNube.filter(item=>close&&first?time(item.date)<=to:inRange(item.date)).reduce((sum,item)=>sum+item.amount,0)+(first?input.receivables.mercadolibre.amount:0);
    const fixedItems:ScheduleWeek['fixedItems']=[];let spread=0;
    // Con closeMonth, los gastos con día de pago hoy también van en la primera semana.
    for(let day=close&&first?today:from;day<=to;day+=DAY){
      const date=new Date(day),dayOfMonth=date.getUTCDate(),monthDays=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
      for(const rule of input.rules){
        if(!active(rule,day))continue;
        // Un día de pago mayor que los días del mes (por ejemplo, 31 en junio) cae el último día.
        if(rule.due_day){if(Math.min(rule.due_day,monthDays)===dayOfMonth)fixedItems.push({name:rule.name,date:iso(day),amount:Number(rule.amount||0)});}
        else if(day>=from)spread+=Number(rule.amount||0)/monthDays;
      }
    }
    const fixed=fixedItems.reduce((sum,item)=>sum+item.amount,0)+spread;
    // Mismo margen que la proyección: si las ventas no cubren sus propios costos, restan.
    const newSales=input.marginBeforeAds!==null?input.dailySales*input.marginBeforeAds*days:0;
    const lateDays=Math.min(days,Math.max(0,Math.round((to-delay*DAY-firstDay)/DAY)+1));
    const salesCash=late>0&&input.marginBeforeAds!==null?input.dailySales*input.marginBeforeAds*(days*(1-late)+lateDays*late):newSales;
    const ads=input.dailyAds*days;
    const importItems=(input.importPayments||[]).filter(item=>first?time(item.date)<=to:inRange(item.date));
    const imports=importItems.reduce((sum,item)=>sum+item.amount,0);
    // Pagos anotados a mano (por ejemplo, un pedido de stock desde Inventario): igual que las importaciones.
    const plannedItems=(input.plannedPayments||[]).filter(item=>first?time(item.date)<=to:inRange(item.date));
    const planned=plannedItems.reduce((sum,item)=>sum+item.amount,0);
    let stockCovered=0;
    for(let day=from;day<=to&&goodsPerDay>0;day+=DAY){
      let room=goodsPerDay,covered=0;
      for(const item of stock){
        if(item.start>day||item.left<=0||room<=0)continue;
        const used=Math.min(item.left,item.perDay,room);
        item.left-=used;room-=used;covered+=used;
      }
      coveredByDay.set(day,covered);
      stockCovered+=covered*(1-late)+(late>0?(coveredByDay.get(day-delay*DAY)||0)*late:0);
    }
    const net=collections+salesCash+stockCovered-fixed-ads-imports-planned;
    if(balance!==null)balance+=net;
    // Ganancia del mes: los gastos fijos cuentan por día (no en su día de pago), igual que en la proyección.
    let profitChange:number|null=null;
    if(close&&monthEnd!==null&&to<=monthEnd){profitChange=newSales-ads-close.fixed*days/daysInMonth(close.month);monthProfit=(monthProfit??0)+profitChange;}
    result.push({start:iso(from),end:iso(to),days,collections,newSales,salesCash,fixed,fixedItems,ads,imports,importItems,planned,plannedItems,stockCovered,net,balance,profitChange,monthProfit:profitChange===null?null:monthProfit});
    from=to+DAY;
  }
  return result;
}

const iso=(value:number)=>new Date(value).toISOString().slice(0,10);

// Simulador de cierre de mes, con la misma cuenta que la proyección (cashflow()):
// - Lo vendido hasta hoy queda como pasó (soldRevenue y soldContribution, reales). Los cambios cuentan
//   desde mañana: revenue, costos y ads son los de UN día de ventas nuevas al ritmo de los últimos 14
//   días, y days son los días que faltan.
// - Publicidad: la inversión extra trae ventas con el ROAS atribuido de hoy (en la práctica
//   la publicidad extra suele rendir algo menos) y esas ventas tienen sus costos variables.
// - Precios: mismas unidades a otro precio; productos y envíos no cambian, comisiones,
//   impuestos y gastos porcentuales acompañan a la facturación.
// - Punto de equilibrio igual que arriba: si lo vendido ya cubrió los gastos fijos, la facturación con
//   la que se llegó; si no, lo vendido + lo que falta cubrir dividido lo que deja cada peso nuevo.
// Sin soldRevenue ni days (base vieja) simula el mes entero de una vez: days=1 y nada vendido.
// - goodsRatio y feeRatio: productos + envíos y comisiones + impuestos + reembolsos sobre la facturación
//   del mes. Con ventas en el ritmo dan lo mismo que la base; sin ventas en los últimos 14 días (revenue 0)
//   son los que les dan costo a las ventas que trae la publicidad extra (si no, saldrían gratis).
export type SimulationBase={revenue:number;productCost:number;shipping:number;commissions:number;taxes:number;refundLoss:number;goodsRatio?:number;feeRatio?:number;ads:number;fixed:number;percentageRate:number;roas:number;orders?:number;days?:number;soldRevenue?:number;soldContribution?:number};
export function simulate(base:SimulationBase,adsChange:number,priceChange:number) {
  const days=Math.max(0,base.days??1),soldRevenue=Math.max(0,base.soldRevenue||0),soldContribution=base.soldContribution||0;
  const outcome=(adsDelta:number,price:number)=>{
    // Un día de ventas nuevas con el escenario.
    const extraRevenue=base.ads*adsDelta*base.roas;
    const goodsRatio=base.revenue>0?(base.productCost+base.shipping)/base.revenue:Math.max(0,base.goodsRatio||0);
    const feeRatio=base.revenue>0?(base.commissions+base.taxes+base.refundLoss)/base.revenue:Math.max(0,base.feeRatio||0);
    const revenue=(base.revenue+extraRevenue)*(1+price);
    // Mismas unidades más las que trae la publicidad: los productos y envíos no cambian con el precio.
    const goods=base.productCost+base.shipping+goodsRatio*extraRevenue;
    const fees=feeRatio*revenue;
    const ads=base.ads*(1+adsDelta);
    const left=revenue-(goods+fees+base.percentageRate*revenue+ads);
    const profit=soldContribution+left*days-base.fixed;
    const newMargin=revenue>0?left/revenue:null,missing=base.fixed-soldContribution;
    const breakEven=base.fixed<=0?null:missing<=0?(soldRevenue>0?base.fixed*soldRevenue/soldContribution:null):newMargin!==null&&newMargin>0?soldRevenue+missing/newMargin:null;
    return {revenue:soldRevenue+revenue*days,profit,breakEven};
  };
  const current=outcome(0,0),scenario=outcome(adsChange,priceChange);
  return {current,scenario,deltaProfit:scenario.profit-current.profit,deltaRevenue:scenario.revenue-current.revenue};
}

// Objetivo de ganancia del mes, con la misma cuenta que la proyección. Lo que tienen que dejar las
// ventas de los días que faltan (después de productos, envíos y publicidad) para llegar:
//   necesario = objetivo − ganancia hasta hoy + gastos fijos que faltan.
// Dos caminos:
// - Vender más: con el margen de hoy después de publicidad (la publicidad acompaña a la venta).
// - Vender lo mismo y que te quede más: cuánto menos de publicidad por día (o lo mismo en precios
//   o costos) hace falta, vendiendo al ritmo de hoy.
export type GoalBase={projectedProfit:number|null;profitSoFar:number|null;fixedLeft:number;daysLeft:number;pace:number;leftPerDay:number|null;dailyAds:number;averageOrder:number|null};
export function goalPaths(base:GoalBase,target:number) {
  if(!(target>0)||base.projectedProfit===null||base.profitSoFar===null||base.leftPerDay===null)return null;
  const projected=base.projectedProfit;
  const progress=Math.min(1,Math.max(0,projected/target));
  if(projected>=target)return {reached:true as const,target,projected,progress};
  const needed=target-base.profitSoFar+base.fixedLeft;
  const days=base.daysLeft,newSales=base.pace*days,newContribution=base.leftPerDay*days;
  // Margen de las ventas que vienen, después de publicidad.
  const marginNow=base.pace>0?base.leftPerDay/base.pace:null;
  const ticket=base.averageOrder&&base.averageOrder>0?base.averageOrder:null;
  // thin: el margen después de publicidad está debajo de THIN_MARGIN (el mismo umbral que "Margen finito");
  // solo ahí se dice que vender más casi no suma.
  let sell:null|{total:number;perDay:number;timesToday:number;ordersPerDay:number|null;ordersTotal:number|null;thin:boolean}=null;
  if(days>0&&marginNow!==null&&marginNow>0){
    const total=needed/marginNow,perDay=total/days;
    sell={total,perDay,timesToday:perDay/base.pace,ordersPerDay:ticket?perDay/ticket:null,ordersTotal:ticket?ceilCount(total/ticket):null,thin:marginNow<THIN_MARGIN};
  }
  let keep:null|{marginNeeded:number;cutPerDay:number;adsPerDay:number;cutShare:number|null;adsEnough:boolean}=null;
  if(days>0&&newSales>0){
    const cutPerDay=(needed-newContribution)/days;
    keep={marginNeeded:needed/newSales,cutPerDay,adsPerDay:Math.max(0,base.dailyAds-cutPerDay),cutShare:base.dailyAds>0?cutPerDay/base.dailyAds:null,adsEnough:cutPerDay<=base.dailyAds};
  }
  return {reached:false as const,target,projected,progress,needed,marginNow,ordersPerDayNow:ticket?base.pace/ticket:null,sell,keep};
}

// Montos sugeridos para el objetivo: 1,5, 2, 3 y 5 veces la ganancia proyectada (o partes de los
// gastos fijos si no hay ganancia), redondeados a dos cifras.
export function goalChips(projectedProfit:number|null,fixed:number) {
  const base=projectedProfit!==null&&projectedProfit>0?projectedProfit:fixed>0?fixed/2:100000;
  const round=(value:number)=>{const step=10**Math.max(3,Math.floor(Math.log10(value))-1);return Math.ceil(value/step)*step;};
  return [...new Set([1.5,2,3,5].map(times=>round(base*times)))];
}

// "Órdenes por día" en palabras, para que no se confunda con el total del mes.
export function ordersPerDayText(value:number) {
  if(value<0.75)return 'Menos de 1 orden por día';
  if(value<1)return 'Casi 1 orden por día';
  if(value<1.05)return '1 orden por día';
  return `Unas ${value<10?value.toFixed(1).replace('.',','):Math.round(value).toLocaleString('es-AR')} órdenes por día`;
}

// ¿Se frenó la tienda? Compara los últimos 5 días completos (más lo de hoy) con el promedio de 14. Solo avisa si
// en 5 días se esperaban al menos 2 órdenes (si no, unos días sin ventas son normales) y se vendió un tercio o menos.
const SLOW_DAYS=5;
export type Slowdown={salesPerDay:number;adsPerDay:number;noSalesDays:number;noAdsDays:number};
export function recentSlowdown(input:{sales:number[];ads:number[];orders:number;todayRevenue?:number}):Slowdown|null {
  const {sales,ads}=input,total=sales.reduce((sum,value)=>sum+value,0);
  if(sales.length<=SLOW_DAYS||total<=0||input.orders/sales.length*SLOW_DAYS<2)return null;
  const last=(list:number[])=>list.slice(-SLOW_DAYS).reduce((sum,value)=>sum+(value||0),0)/SLOW_DAYS;
  const salesPerDay=last(sales)+Math.max(0,input.todayRevenue||0)/SLOW_DAYS;
  if(salesPerDay>total/sales.length*0.35)return null;
  const trailing=(list:number[])=>{let days=0;for(let index=list.length-1;index>=0&&!(list[index]>0);index--)days++;return days;};
  return {salesPerDay,adsPerDay:last(ads),noSalesDays:(input.todayRevenue||0)>0?0:trailing(sales),noAdsDays:ads.some(value=>value>0)?trailing(ads):0};
}

// El mes que viene completo, al mismo ritmo y con lo que deja hoy cada venta. Sirve también de base para el
// objetivo (goalPaths) y para el simulador: todo el mes por delante y nada vendido.
export function nextMonth(result:Pick<ReturnType<typeof cashflow>,'month'|'pace'|'leftPerDay'|'newMargin'|'dailyAds'|'averageOrder'>,rules:CashflowRule[]) {
  if(result.leftPerDay===null)return null;
  const [year,index]=result.month.split('-').map(Number);
  const month=index===12?`${year+1}-01`:`${year}-${String(index+1).padStart(2,'0')}`;
  const totalDays=daysInMonth(month),fixed=monthlyFixedCosts(rules,month).reduce((sum,item)=>sum+item.amount,0);
  const projectedRevenue=result.pace*totalDays,breakEven=fixed>0&&result.newMargin!==null&&result.newMargin>0?fixed/result.newMargin:null;
  const orders=(value:number)=>result.averageOrder?ceilCount(value/result.averageOrder):null;
  return {month,totalDays,daysLeft:totalDays,fixed,fixedLeft:fixed,profitSoFar:0,projectedRevenue,projectedProfit:result.leftPerDay*totalDays-fixed,breakEven,
    ordersNeeded:breakEven===null?null:orders(breakEven),ordersAtPace:result.averageOrder?Math.round(projectedRevenue/result.averageOrder):null,
    pace:result.pace,leftPerDay:result.leftPerDay,dailyAds:result.dailyAds,averageOrder:result.averageOrder};
}

// Ganancia del mes acumulada día por día, para el gráfico. Días que ya pasaron: las ventas de cada día
// con el margen antes de publicidad del mes, menos la publicidad de ese día y los gastos fijos que le
// tocan. La facturación y la publicidad se reparten según lo de cada día, así el último día real da
// justo la ganancia hasta hoy. Días que faltan: suma dailyNet por día y termina en la proyección.
export function dailyProfitPath(input:{daily:number[];dailyAds?:number[];elapsed:number;totalDays:number;revenue:number;ads:number;marginBeforeAds:number|null;fixed:number;dailyNet:number|null}) {
  if(input.marginBeforeAds===null||input.dailyNet===null)return null;
  const days=Math.max(1,Math.min(input.elapsed,input.totalDays));
  const sales=input.daily.slice(0,days),spend=(input.dailyAds||[]).slice(0,days);
  const salesTotal=sales.reduce((sum,value)=>sum+Math.max(0,value||0),0),spendTotal=spend.reduce((sum,value)=>sum+Math.max(0,value||0),0);
  const share=(list:number[],total:number,index:number)=>total>0?Math.max(0,list[index]||0)/total:1/days;
  const actual:number[]=[];let sum=0;
  for(let index=0;index<days;index++){
    const revenue=input.revenue*share(sales,salesTotal,index);
    const ads=input.ads*(spendTotal>0?share(spend,spendTotal,index):salesTotal>0?share(sales,salesTotal,index):1/days);
    sum+=revenue*input.marginBeforeAds-ads-input.fixed/input.totalDays;
    actual.push(sum);
  }
  const projected=Array.from({length:input.totalDays-days},(_,index)=>sum+input.dailyNet!*(index+1));
  return {actual,projected};
}
