// Productos: una fila por producto aunque se venda en varios canales, con la publicidad de cada canal en su lugar, en
// qué se va cada $ 100, el precio real de venta y qué cambió contra el período anterior.
import { nameTokens, roasVerdict, type CampaignAdInput, type RoasVerdict } from './ad-allocation';
import { productCategories } from './categories';
import { roundParts } from './rounding';
import { sharedStockRows, stockParts } from './stock-packs';
import type { StockLink } from './inventory-plan';

export type ProductRow={categories?:string|null;variant_id:number;provider:string;external_product_id:string;external_variant_id:string;sku:string|null;price:number;effective_cost:number;stock:number|null;stock_places?:unknown;product_name:string;image_url:string|null;cost_source:string;units_sold:number;orders:number;revenue:number;product_cost:number;shipping_cost:number;commission_cost:number;commission_pending:boolean;commission_estimated:boolean;tax_cost:number;additional_cost:number;profit:number;sales_per_day:number;days_stock:number|null};
export const COST_KEYS=['product','commission','shipping','taxes','additional'] as const;
export type CostKey=typeof COST_KEYS[number];
export type Costs=Record<CostKey,number>;
export type ProductChannel={provider:string;units:number;orders:number|null;revenue:number;before:number;costs:Costs;ads:number;price:{min:number;max:number}|null;unitCost:number|null;listings:number};
export type ProductGroup={key:string;name:string;names:string[];image:string|null;sku:string|null;packOf:string|null;categories:string[];rows:ProductRow[];channels:ProductChannel[];units:number;orders:number|null;revenue:number;before:number;costs:Costs;ads:number;final:number;margin:number|null;complete:boolean;stock:number|null;tied:number;daysStock:number|null};
const MELI='mercadolibre';
const num=(value:unknown)=>Number(value||0);
const sum=<T>(items:T[],pick:(item:T)=>number)=>items.reduce((total,item)=>total+pick(item),0);
const productKey=(row:Pick<ProductRow,'provider'|'external_product_id'>)=>`${row.provider}:${row.external_product_id}`;
const addCosts=(items:Costs[])=>Object.fromEntries(COST_KEYS.map(key=>[key,sum(items,item=>item[key])])) as Costs;
const rowCosts=(row:ProductRow):Costs=>({product:num(row.product_cost),commission:num(row.commission_cost),shipping:num(row.shipping_cost),taxes:num(row.tax_cost),additional:num(row.additional_cost)});

function channelOf(provider:string,rows:ProductRow[]):ProductChannel {
  const sold=rows.filter(row=>num(row.units_sold)>0),units=sum(rows,row=>num(row.units_sold)),costs=addCosts(rows.map(rowCosts));
  const prices=rows.map(row=>num(row.price)).filter(price=>price>0);
  // Lo que cuesta hoy cada unidad. Si se vendieron variantes con costos distintos, el promedio de lo vendido.
  const now=new Set((sold.length?sold:rows).map(row=>num(row.effective_cost)));
  const unitCost=now.size===1?[...now][0]:units>0?costs.product/units:null;
  return {provider,units,
    // Una orden con dos variantes figura en las dos: solo se puede contar cuando se vendió una.
    orders:sold.length>1?null:sold.length?num(sold[0].orders):0,
    revenue:sum(rows,row=>num(row.revenue)),before:sum(rows,row=>num(row.profit)),costs,ads:0,
    price:prices.length?{min:Math.min(...prices),max:Math.max(...prices)}:null,unitCost:unitCost||null,listings:new Set(rows.map(productKey)).size};
}

// Junta las publicaciones que son el mismo producto (confirmado en Inventario: salen del mismo stock, de a una unidad).
// Un pack queda en su propia fila, pero el mismo pack en dos canales es uno solo. Un combo de varias cosas va aparte.
export function buildProducts(rows:ProductRow[],links:StockLink[]):ProductGroup[] {
  const parts=stockParts(rows,links),byVariant=new Map(rows.map(row=>[row.variant_id,row])),byProduct=new Map<string,ProductRow[]>();
  for(const row of rows){const key=productKey(row),list=byProduct.get(key);if(list)list.push(row);else byProduct.set(key,[row]);}
  const parent=new Map([...byProduct.keys()].map(key=>[key,key]));
  const root=(key:string):string=>{let at=key;while(parent.get(at)!==at)at=parent.get(at)!;parent.set(key,at);return at;};
  const packs=new Map<string,string>(),packOf=new Map<string,string>();
  for(const [key,list] of byProduct) {
    const targets=new Set(list.map(row=>{const from=parts.get(row.variant_id);return from?.length===1?`${from[0].units}|${productKey(byVariant.get(from[0].variantId)!)}`:'';}));
    // Todas sus variantes tienen que salir del mismo producto: si no, no se sabe con cuál juntarla.
    if(targets.size!==1||targets.has(''))continue;
    const target=[...targets][0],[units,base]=[target.slice(0,target.indexOf('|')),target.slice(target.indexOf('|')+1)];
    if(units==='1'){parent.set(root(key),root(base));continue;}
    packOf.set(key,base);
    const same=packs.get(target);
    if(same)parent.set(root(key),root(same));else packs.set(target,key);
  }
  const groups=new Map<string,ProductRow[]>();
  for(const [key,list] of byProduct){const id=root(key);groups.set(id,[...(groups.get(id)||[]),...list]);}
  const stocks=new Map(sharedStockRows(rows,links).map(row=>[row.variant_id,row]));
  const own=(list:ProductRow[])=>[...new Set(list.flatMap(row=>productCategories(row.categories)))];
  return [...groups].map(([key,list])=>{
    // El nombre y la foto, de la tienda propia; si está solo en Mercado Libre, de la publicación que más vendió.
    const main=[...list].sort((a,b)=>Number(a.provider===MELI)-Number(b.provider===MELI)||num(b.revenue)-num(a.revenue)||a.variant_id-b.variant_id)[0];
    const providers=[...new Set(list.map(row=>row.provider))].sort((a,b)=>Number(a===MELI)-Number(b===MELI)||a.localeCompare(b));
    const channels=providers.map(provider=>channelOf(provider,list.filter(row=>row.provider===provider))),selling=channels.filter(channel=>channel.units>0);
    const base=[...new Set(list.map(productKey))].map(id=>packOf.get(id)).find(Boolean)||null,baseRows=base?byProduct.get(base)||[]:[];
    const stock=list.map(row=>stocks.get(row.variant_id)!).filter(row=>row.stock!==null&&row.stock!==undefined),pace=sum(stock,row=>Math.max(0,num(row.sales_per_day))),left=sum(stock,row=>Math.max(0,num(row.stock)));
    const revenue=sum(channels,channel=>channel.revenue),before=sum(channels,channel=>channel.before),categories=own(list);
    return {key,name:main.product_name,names:[...new Set(list.map(row=>row.product_name))],image:main.image_url||list.find(row=>row.image_url)?.image_url||null,sku:list.map(row=>row.sku).find(Boolean)||null,packOf:baseRows[0]?.product_name||null,
      categories:categories.length?categories:own(baseRows),rows:list,channels,units:sum(channels,channel=>channel.units),orders:selling.some(channel=>channel.orders===null)?null:sum(selling,channel=>channel.orders!),revenue,before,costs:addCosts(channels.map(channel=>channel.costs)),ads:0,final:before,margin:revenue>0?before/revenue:null,
      complete:!list.some(row=>num(row.units_sold)>0&&row.cost_source==='sin_costo'),stock:stock.length?left:null,tied:sum(stock,row=>Math.max(0,num(row.stock))*num(row.effective_cost)),daysStock:stock.length&&pace>0?left/pace:null};
  });
}

export type AdPool={total:number;campaigns:CampaignAdInput[]};
// La publicidad de Meta, TikTok, Google y la cargada a mano lleva a la tienda; la de Product Ads, a Mercado Libre.
export type ProductAds={store:AdPool;meli:AdPool};
export type AdSplit='campanas'|'ventas';
type AdsSource={metrics:{totalAdSpend?:number;meliAdSpend?:number;meliAdsComparable?:boolean};countedCampaigns?:Partial<Record<'meta'|'tiktok'|'google',CampaignAdInput[]>>;meliAds?:{campaigns?:CampaignAdInput[]}};
export function productAds(dashboard:AdsSource|null|undefined):ProductAds|null {
  if(!dashboard)return null;
  const {metrics,countedCampaigns}=dashboard,meli=metrics.meliAdsComparable?num(metrics.meliAdSpend):0,pick=(items?:CampaignAdInput[])=>(items||[]).map(({name,spend})=>({name,spend}));
  return {store:{total:Math.max(0,num(metrics.totalAdSpend)-meli),campaigns:[...pick(countedCampaigns?.meta),...pick(countedCampaigns?.tiktok),...pick(countedCampaigns?.google)]},meli:{total:meli,campaigns:meli?pick(dashboard.meliAds?.campaigns):[]}};
}

export type SplitInfo={total:number;matched:number;general:number;unassigned:number};
function splitPool(groups:ProductGroup[],pool:AdPool,mode:AdSplit,mine:(provider:string)=>boolean) {
  const share=new Map<string,number>(),total=Math.max(0,pool.total),info:SplitInfo={total,matched:0,general:0,unassigned:0};
  if(!(total>0))return {share,info,any:true};
  // Si la tienda vende solo por el otro canal, la publicidad va a lo que hay.
  const any=!groups.some(group=>group.channels.some(channel=>mine(channel.provider))),listed=groups.filter(group=>any||group.channels.some(channel=>mine(channel.provider)));
  const weight=new Map(listed.map(group=>[group.key,Math.max(0,sum(group.channels.filter(channel=>any||mine(channel.provider)),channel=>channel.revenue))]));
  const give=(items:ProductGroup[],amount:number)=>{const base=sum(items,group=>weight.get(group.key)!);for(const group of items)share.set(group.key,(share.get(group.key)||0)+(base>0?amount*weight.get(group.key)!/base:amount/items.length));};
  let named=0;
  if(mode==='campanas') {
    const words=new Map(listed.map(group=>[group.key,new Set(group.names.flatMap(nameTokens))]));
    for(const campaign of pool.campaigns) {
      const spend=Math.min(num(campaign.spend),total-named),tokens=nameTokens(campaign.name);
      if(!(spend>0))continue;
      const matches=listed.filter(group=>tokens.some(token=>words.get(group.key)!.has(token)));
      if(!matches.length)continue;
      give(matches,spend);named+=spend;info.matched++;
    }
  }
  // Menos de $ 1 es la diferencia de sumar centavos, no publicidad: no se le carga a nadie.
  const rest=total-named,sold=listed.filter(group=>weight.get(group.key)!>0);
  if(rest>=1){if(sold.length){give(sold,rest);info.general=rest;}else info.unassigned=rest;}
  return {share,info,any};
}

export function withAds(groups:ProductGroup[],ads:ProductAds|null,mode:AdSplit='campanas') {
  const none:AdPool={total:0,campaigns:[]},store=splitPool(groups,ads?.store||none,mode,provider=>provider!==MELI),meli=splitPool(groups,ads?.meli||none,mode,provider=>provider===MELI);
  const products=groups.map(group=>{
    const spend=group.channels.map(()=>0);
    for(const [part,mine] of [[store,(provider:string)=>provider!==MELI],[meli,(provider:string)=>provider===MELI]] as const) {
      const amount=part.share.get(group.key)||0;
      if(!(amount>0))continue;
      const into=group.channels.map((channel,index)=>({channel,index})).filter(item=>part.any||mine(item.channel.provider)),base=sum(into,item=>item.channel.revenue);
      for(const {channel,index} of into)spend[index]+=base>0?amount*channel.revenue/base:amount/into.length;
    }
    const total=sum(spend,value=>value);
    return {...group,channels:group.channels.map((channel,index)=>({...channel,ads:spend[index]})),ads:total,final:group.before-total};
  });
  return {products,store:store.info,meli:meli.info};
}

// Con menos del 1 % de sus ventas en publicidad, el ROAS da un número enorme que no dice nada.
export const AD_FLOOR=.01;
export const hasAds=(item:Pick<ProductGroup,'ads'|'revenue'>)=>item.ads>=1&&item.ads>=item.revenue*AD_FLOOR;
export type ProductState='sin-ventas'|'falta-costo'|'sin-publicidad'|'sin-margen'|RoasVerdict;
export function productState(item:ProductGroup):ProductState {
  if(!item.complete)return 'falta-costo';
  if(item.units<=0)return hasAds(item)?'pierde':'sin-ventas';
  if(item.before<=0)return hasAds(item)?'sin-margen':'pierde';
  return hasAds(item)?roasVerdict(item.revenue/item.ads,item.revenue/item.before):'sin-publicidad';
}

// De cada $ 100 que vende: cuánto se va en cada cosa y cuánto queda. Los números enteros suman 100.
export function per100(item:Pick<ProductGroup,'revenue'|'costs'|'ads'|'final'>) {
  if(!(item.revenue>0))return null;
  const share=(value:number)=>value/item.revenue*100,parts=roundParts([...COST_KEYS.map(key=>share(item.costs[key])),share(item.ads),share(item.final)],100);
  return {...Object.fromEntries(COST_KEYS.map((key,index)=>[key,parts[index]])),ads:parts[COST_KEYS.length],left:parts[COST_KEYS.length+1]} as Costs&{ads:number;left:number};
}

// Precio real y precio mínimo en un canal. Con ads, el mínimo también cubre la publicidad que hoy lleva cada unidad.
export function channelPrice(channel:ProductChannel) {
  if(!(channel.units>0&&channel.revenue>0))return null;
  const {costs,units,revenue}=channel,rate=(costs.commission+costs.taxes+costs.additional)/revenue,fixed=channel.unitCost===null||rate>=1?null:channel.unitCost+costs.shipping/units;
  return {average:revenue/units,left:(channel.before-channel.ads)/units,floor:fixed===null?null:fixed/(1-rate),floorWithAds:fixed===null||channel.ads<1?null:(fixed+channel.ads/units)/(1-rate)};
}

// Por qué cambió lo que deja un producto: cuánto explica cada cosa. Los renglones suman la diferencia exacta.
export type ChangeKey='units'|'price'|CostKey|'ads';
export type ProductChange={status:'nuevo'|'igual'|'cambio';final:number;units:number;parts:Array<{key:ChangeKey;amount:number}>};
export function productChange(now:ProductGroup,before:ProductGroup|undefined):ProductChange|null {
  if(!before)return null;
  const final=now.final-before.final,units=now.units-before.units;
  if(before.units<=0&&before.ads<1)return now.units>0?{status:'nuevo',final,units,parts:[]}:null;
  const parts:ProductChange['parts']=[];
  if(before.units>0) {
    parts.push({key:'units',amount:units*before.before/before.units});
    if(now.units>0){parts.push({key:'price',amount:now.revenue-now.units*before.revenue/before.units});for(const key of COST_KEYS)parts.push({key,amount:now.units*before.costs[key]/before.units-now.costs[key]});}
  } else if(now.units>0)parts.push({key:'units',amount:now.before});
  parts.push({key:'ads',amount:before.ads-now.ads});
  // Lo que mueve menos de un 3 % de la ganancia anterior no se cuenta como cambio.
  const floor=Math.max(1,Math.abs(before.final)*.03);
  return {status:Math.abs(final)<floor?'igual':'cambio',final,units,parts:parts.filter(part=>Math.abs(part.amount)>=1).sort((a,b)=>Math.abs(b.amount)-Math.abs(a.amount))};
}
// Lo que más empujó en la misma dirección que el resultado.
export const mainReason=(change:ProductChange)=>change.status==='cambio'?change.parts.find(part=>Math.sign(part.amount)===Math.sign(change.final))||null:null;

export type ProductSort='final'|'revenue'|'units'|'margin'|'ads'|'change';
export function sortProducts<T extends ProductGroup>(products:T[],by:ProductSort,ascending:boolean,change:(item:T)=>number|null):T[] {
  const value=(item:T)=>by==='margin'?item.revenue>0?item.final/item.revenue:null:by==='change'?change(item):item[by];
  return [...products].sort((a,b)=>{
    const x=value(a),y=value(b);
    // Sin dato, siempre al final.
    if(x===null||y===null)return Number(x===null)-Number(y===null)||b.revenue-a.revenue||a.name.localeCompare(b.name,'es');
    return (ascending?x-y:y-x)||b.revenue-a.revenue||b.tied-a.tied||a.name.localeCompare(b.name,'es');
  });
}
