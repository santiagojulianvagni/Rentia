// Publicaciones de Mercado Libre que pierden plata, con lo que Mercado Libre te cobró de verdad.
// Sale de las ventas reales de cada publicación (los mismos números que Productos): precio cobrado,
// cargo por venta y envío que informó Mercado Libre en cada orden, costo del producto, impuestos y
// otros costos variables de tu configuración. La publicidad de Mercado Ads no viene por publicación:
// se reparte según lo que facturó cada una (regla explicada en pantalla).

export type ListingSource={provider:string;external_variant_id:string;product_name:string;units_sold:number;revenue:number;commission_cost:number;shipping_cost:number;product_cost:number;tax_cost:number;additional_cost:number;effective_cost:number;commission_pending:boolean;rentia_archived?:number;image_url?:string|null};
export type ListingState='pierde'|'limite'|'gana'|'incompleto';
export const LIMIT_MARGIN=0.1;

export const meliItemOf=(variantId:string)=>{const id=variantId.split(':')[0];return /^[A-Z]{3}\d+$/.test(id)?id:null;};

// taxRate: el % de impuestos por venta que tiene cargado la tienda (el mismo que usa el simulador). Si
// viene, los impuestos de cada publicación son facturación × ese %; si no, los de sus ventas (tax_cost).
export function meliListings(rows:ListingSource[],options:{adSpend:number;withAds:boolean;withTax:boolean;taxRate?:number|null}) {
  const byItem=new Map<string,{id:string;name:string;image:string|null;units:number;revenue:number;fee:number;ship:number;cost:number;tax:number;other:number;pending:boolean;missingCost:boolean}>();
  for(const row of rows) {
    if(row.provider!=='mercadolibre'||row.rentia_archived||!(row.units_sold>0))continue;
    const id=meliItemOf(row.external_variant_id);
    if(!id)continue;
    const item=byItem.get(id)||{id,name:row.product_name,image:row.image_url||null,units:0,revenue:0,fee:0,ship:0,cost:0,tax:0,other:0,pending:false,missingCost:false};
    item.units+=row.units_sold;item.revenue+=row.revenue;item.fee+=row.commission_cost;item.ship+=row.shipping_cost;item.cost+=row.product_cost;item.tax+=row.tax_cost;item.other+=row.additional_cost;
    item.pending ||= row.commission_pending;
    item.missingCost ||= row.product_cost<=0&&row.effective_cost<=0;
    byItem.set(id,item);
  }
  const totalRevenue=[...byItem.values()].reduce((sum,item)=>sum+item.revenue,0);
  const listings=[...byItem.values()].map(item=>{
    const ads=options.adSpend>0&&totalRevenue>0?options.adSpend*item.revenue/totalRevenue:0;
    const storeRate=options.taxRate!==undefined&&options.taxRate!==null&&Number.isFinite(options.taxRate)?Math.max(0,options.taxRate):null;
    const tax=options.withTax?storeRate!==null?item.revenue*storeRate:item.tax:0,adCost=options.withAds?ads:0;
    const net=item.revenue-item.fee-item.ship-item.cost-item.other-tax-adCost;
    const margin=item.revenue>0?net/item.revenue:0;
    const per=(value:number)=>item.units>0?value/item.units:0;
    const state:ListingState=item.pending||item.missingCost?'incompleto':net<0?'pierde':margin<LIMIT_MARGIN?'limite':'gana';
    return {...item,ads,net,margin,state,perSale:{price:per(item.revenue),fee:per(item.fee),ship:per(item.ship),cost:per(item.cost),tax:per(tax),other:per(item.other),ads:per(adCost),net:per(net)}};
  });
  const order:Record<ListingState,number>={pierde:0,limite:1,gana:2,incompleto:3};
  listings.sort((a,b)=>order[a.state]-order[b.state]||a.margin-b.margin);
  const losing=listings.filter(item=>item.state==='pierde');
  return {listings,losing:losing.length,limit:listings.filter(item=>item.state==='limite').length,lost:losing.reduce((sum,item)=>sum+item.net,0),fees:listings.reduce((sum,item)=>sum+item.fee,0),revenue:totalRevenue};
}

export type PerSale={price:number;fee:number;ship:number;cost:number;tax:number;other:number;ads:number};

// Precio desde el que una venta deja $ 0, con el mismo % de cargo, de impuestos y de otros costos
// que te cobraron, y el mismo envío por venta: (envío + costo + publicidad) / (1 − % que se lleva el precio).
export function breakEvenPrice(sale:PerSale) {
  if(sale.price<=0)return null;
  const rate=(sale.fee+sale.tax+sale.other)/sale.price;
  if(rate>=0.95)return null;
  return roundUp((sale.ship+sale.cost+sale.ads)/(1-rate));
}

// Lo que te queda por venta con una cotización de Mercado Libre (cargo y envío reales a ese precio).
export function netWithQuote(price:number,quote:{saleFee:number;shipping:number},sale:PerSale) {
  const rates=sale.price>0?(sale.tax+sale.other)/sale.price:0;
  return price-quote.saleFee-quote.shipping-sale.cost-sale.ads-price*rates;
}

// Siguiente precio a probar si a ese precio todavía se pierde: sube lo que falta, dividido lo que
// queda de cada peso después del cargo y los impuestos a ese precio.
export function nextTry(price:number,net:number,quote:{saleFee:number},sale:PerSale) {
  const rate=(price>0?quote.saleFee/price:0)+(sale.price>0?(sale.tax+sale.other)/sale.price:0);
  return net>=0?price:roundUp(price+(-net)/Math.max(0.05,1-rate));
}

// Si a ese precio sobra, el precio más bajo que todavía cubriría los costos con la misma tarifa.
export function lowerTry(price:number,net:number,quote:{saleFee:number},sale:PerSale) {
  const rate=(price>0?quote.saleFee/price:0)+(sale.price>0?(sale.tax+sale.other)/sale.price:0);
  return net<=0?price:roundUp(price-net/Math.max(0.05,1-rate));
}

export const roundUp=(value:number)=>Math.ceil(value/10-1e-9)*10;
