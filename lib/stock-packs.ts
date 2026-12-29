// Combos y packs: productos que se venden aparte pero salen del mismo stock (un pack x4 usa 4 unidades
// del producto suelto; una publicación repetida usa 1; un combo usa varias cosas). Lo confirma la tienda.
// - Lo que sale de otro stock no se cuenta como stock aparte.
// - Sus ventas suman al ritmo del producto del que sale (1 pack x4 vendido = 4 unidades).
// - Rentia solo lee: no cambia el stock que figura en la tienda ni en Mercado Libre.
import {nameWords,stockDuplicates,type StockLink} from './inventory-plan';
import {fullPlace} from './stock-places';

export type PackRow={variant_id:number;product_id?:number;provider:string;sku:string|null;product_name:string;stock:number|null;units_sold:number;effective_cost:number;stock_places?:unknown};
export const MAX_PACK_UNITS=1000;
export const MAX_COMBO_PARTS=20;
export const linkUnits=(link:Pick<StockLink,'units'>)=>Math.max(1,Math.round(Number(link.units)||1));

// Cuántas unidades trae según el nombre: «x4», «Pack x10», «Kit 2», «6 unidades». Sin número, 1.
// Las medidas («x 500 ml», «10 x 15 cm»), «5 en 1» y los números sueltos («Cepillo 360») no cuentan.
export function packUnits(name:string) {
  const text=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const found=text.match(/(?<!\d\s?)\bx\s?(\d{1,3})\b(?!\s*(?:en\b|x\b|%|[.,]\d|(?:ml|cc|l|lt|lts|litros?|g|gr|grs|gramos|kg|kgs|mg|cm|mm|m|mts?|metros?|w|v|hs?|gb|tb)\b))/)
    ||text.match(/\b(?:kit|pack|combo|set|caja|promo)\s+(?:de\s+)?(\d{1,3})\b(?!\s*(?:en\b|x\b|%|[.,]\d|(?:ml|cc|l|lt|lts|litros?|g|gr|grs|gramos|kg|kgs|mg|cm|mm|m|mts?|metros?|w|v|hs?|gb|tb)\b))/)
    ||text.match(/\b(\d{1,3})\s*(?:unidades|uds?|u)\b/);
  const units=found?Number(found[1]):1;
  return units>=2&&units<=100?units:1;
}

type Part={variantId:number;units:number};
type PlaceRow={variant_id:number;provider?:string;stock?:number|null;stock_places?:unknown};
const fullOf=(row:PlaceRow)=>row.provider&&row.stock!==undefined?fullPlace({provider:row.provider,stock:row.stock,stock_places:row.stock_places}):null;
// Publicaciones de Mercado Libre que comparten el mismo stock en Full (la común y la de catálogo): es un dato
// de Mercado Libre, no hace falta preguntar. Todas salen de una sola, la que ya tenga un vínculo si lo hay.
export function sameFullLinks(rows:PlaceRow[],links:StockLink[]):StockLink[] {
  const groups=new Map<string,number[]>();
  for(const row of rows){const ref=fullOf(row)?.ref;if(ref)groups.set(ref,[...(groups.get(ref)||[]),row.variant_id]);}
  if(![...groups.values()].some(ids=>ids.length>1))return [];
  const present=new Set(rows.map(row=>row.variant_id)),linked=new Set(links.filter(link=>link.same&&present.has(link.storeVariantId)).map(link=>link.meliVariantId));
  return [...groups.values()].flatMap(ids=>{
    const sorted=[...ids].sort((a,b)=>Number(linked.has(b))-Number(linked.has(a))||a-b);
    return sorted.slice(1).filter(id=>!linked.has(id)).map(id=>({meliVariantId:id,storeVariantId:sorted[0],same:true,units:1}));
  });
}
// De qué sale cada producto vinculado, hasta el final de la cadena (publicación → pack x4 → suelto).
// Un producto que ya no está (borrado o archivado) o que vuelve sobre sí mismo no cuenta.
export function stockParts(rows:PlaceRow[],saved:StockLink[]) {
  const links=[...saved,...sameFullLinks(rows,saved)];
  const present=new Set(rows.map(row=>row.variant_id));
  const direct=new Map<number,Part[]>();
  for(const link of links){
    if(!link.same||link.meliVariantId===link.storeVariantId||!present.has(link.meliVariantId)||!present.has(link.storeVariantId))continue;
    direct.set(link.meliVariantId,[...(direct.get(link.meliVariantId)||[]),{variantId:link.storeVariantId,units:linkUnits(link)}]);
  }
  // Sin vueltas: si A sale de B y B de A, no se toca ninguno (se cuentan como siempre).
  const expand=(id:number,path:number[]):Part[]|null=>{
    const parts=direct.get(id);
    if(!parts)return [{variantId:id,units:1}];
    if(path.includes(id))return null;
    const total=new Map<number,number>();
    for(const part of parts){
      const deeper=expand(part.variantId,[...path,id]);
      if(!deeper)return null;
      for(const item of deeper)total.set(item.variantId,(total.get(item.variantId)||0)+item.units*part.units);
    }
    return [...total].map(([variantId,units])=>({variantId,units}));
  };
  const result=new Map<number,Part[]>();
  for(const id of direct.keys()){const parts=expand(id,[]);if(parts)result.set(id,parts);}
  return result;
}

// Lo que está en Full está aparte de tu depósito: si una publicación sale del stock de un producto de la
// tienda, sus unidades en Full se suman a las de la tienda (un pack x4 en Full son 4). Cada stock, una vez.
export function linkedFullUnits(rows:PlaceRow[],parts:Map<number,Part[]>) {
  const total=new Map<number,number>(),seen=new Map<number,Set<string>>();
  for(const row of rows){const place=parts.has(row.variant_id)?null:fullOf(row);if(place?.ref)seen.set(row.variant_id,new Set([place.ref]));}
  for(const row of rows)for(const part of parts.get(row.variant_id)||[]){
    const place=fullOf(row);
    if(!place)continue;
    const refs=seen.get(part.variantId)||new Set<string>();
    if(place.ref){if(refs.has(place.ref))continue;refs.add(place.ref);seen.set(part.variantId,refs);}
    total.set(part.variantId,(total.get(part.variantId)||0)+place.units*part.units);
  }
  return total;
}

// auto: lo juntó Rentia porque Mercado Libre informa que es el mismo stock (no hay nada para revisar).
export type LinkedProduct={variantId:number;name:string;provider:string;units:number;auto:boolean};
// Inventario con los vínculos aplicados: lo que sale de otro stock no aparece aparte y sus ventas
// (por las unidades que usa) suman al ritmo del producto del que sale.
export function mergeLinkedStock<T extends Pick<PackRow,'variant_id'|'provider'|'product_name'|'units_sold'>&{stock?:number|null;stock_places?:unknown}>(rows:T[],links:StockLink[]) {
  const parts=stockParts(rows,links),full=linkedFullUnits(rows,parts),confirmed=new Set(links.filter(link=>link.same).map(link=>link.meliVariantId));
  const extra=new Map<number,{units:number;names:LinkedProduct[]}>();
  for(const row of rows)for(const part of parts.get(row.variant_id)||[]){
    const entry=extra.get(part.variantId)||{units:0,names:[]};
    entry.units+=Math.max(0,Number(row.units_sold)||0)*part.units;
    entry.names.push({variantId:row.variant_id,name:row.product_name,provider:row.provider,units:part.units,auto:!confirmed.has(row.variant_id)});
    extra.set(part.variantId,entry);
  }
  return rows.filter(row=>!parts.has(row.variant_id)).map(row=>{
    const entry=extra.get(row.variant_id),added=full.get(row.variant_id)||0;
    return {...row,...(added&&row.stock!==null&&row.stock!==undefined?{stock:Math.max(0,Number(row.stock))+added}:{}),fullUnits:(fullOf(row)?.units||0)+added,units_sold:entry?Number(row.units_sold||0)+entry.units:row.units_sold,linkedStock:entry?.names||[]};
  });
}

// Para los avisos y Renti: mismas filas, pero lo que sale de otro stock va sin stock propio (null) y el
// producto del que sale lleva el ritmo de todas las ventas que lo usan.
export function sharedStockRows<T extends Pick<PackRow,'variant_id'|'provider'|'product_name'|'units_sold'|'stock'>&{sales_per_day:number;days_stock:number|null}>(rows:T[],links:StockLink[]):T[] {
  const parts=stockParts(rows,links),full=linkedFullUnits(rows,parts),pace=new Map<number,number>();
  for(const row of rows)for(const part of parts.get(row.variant_id)||[])pace.set(part.variantId,(pace.get(part.variantId)||0)+Math.max(0,Number(row.sales_per_day)||0)*part.units);
  if(!parts.size)return rows;
  return rows.map(row=>{
    if(parts.has(row.variant_id))return {...row,stock:null,days_stock:null};
    const added=pace.get(row.variant_id)||0,extra=full.get(row.variant_id)||0;
    if(!added&&!extra)return row;
    const perDay=Number(row.sales_per_day||0)+added,stock=row.stock===null?null:Math.max(0,Number(row.stock))+extra;
    return {...row,stock,sales_per_day:perDay,days_stock:stock===null||perDay<=0?null:stock/perDay};
  });
}

export type PackReason='sku'|'nombre'|'costo'|'pack';
export type PackSuggestion<T>={row:T;units:number;reason:PackReason;value:number};
export type PackGroup<T>={base:T;items:PackSuggestion<T>[];value:number};
const STEM=6;
const near=(a:number,b:number,margin:number)=>a>0&&b>0&&Math.abs(a-b)<=b*margin;
const PACK_WORDS=new Set(['kit','pack','combo','set','caja','promo','unidades','unidad','uds','ud']);
const ownWords=(name:string)=>nameWords(name).filter(word=>!PACK_WORDS.has(word)&&!/^x?\d+$/.test(word));

// Lo que parece salir del mismo stock y todavía nadie contestó, agrupado por el producto suelto:
// 1) publicación de Mercado Libre con el mismo SKU o un nombre muy parecido (stockDuplicates);
// 2) pack del mismo canal: el nombre del suelto está en el del pack, que trae más unidades;
// 3) publicación de Mercado Libre que cuesta lo mismo por unidad y comparte una palabra que en la tienda
//    tiene un solo producto. Es una pregunta: nada se junta hasta que la tienda lo confirma.
export function packSuggestions<T extends PackRow>(rows:T[],links:StockLink[]):PackGroup<T>[] {
  const answered=new Set(links.map(link=>`${link.meliVariantId}:${link.storeVariantId}`));
  const linked=new Set(links.filter(link=>link.same).map(link=>link.meliVariantId));
  const byId=new Map(rows.map(row=>[row.variant_id,row]));
  const units=new Map(rows.map(row=>[row.variant_id,packUnits(row.product_name)]));
  const active=rows.filter(row=>row.stock!==null&&row.stock>0);
  const found=new Map<number,{base:number;units:number;reason:PackReason}>();
  const ratio=(row:T,base:T)=>{const value=units.get(row.variant_id)!/units.get(base.variant_id)!;return Number.isInteger(value)&&value>=1?value:null;};
  for(const pair of stockDuplicates(rows,links)){const times=ratio(pair.meli,pair.store);if(times)found.set(pair.meli.variant_id,{base:pair.store.variant_id,units:times,reason:pair.reason});}
  // Índices por palabra: con catálogos grandes no se compara cada producto con cada producto.
  const singles=active.filter(row=>units.get(row.variant_id)===1);
  const byWord=new Map<string,T[]>(),byStem=new Map<string,Map<string,T[]>>();
  const add=<K,V>(map:Map<K,V[]>,key:K,value:V)=>{const list=map.get(key);if(list)list.push(value);else map.set(key,[value]);};
  for(const row of singles)for(const word of ownWords(row.product_name)){
    add(byWord,`${row.provider}:${word}`,row);
    if(row.provider==='mercadolibre'||word.length<4)continue;
    const stem=word.slice(0,STEM),products=byStem.get(stem)||new Map<string,T[]>();
    const product=String(row.product_id??row.variant_id),list=products.get(product)||[];
    if(!list.includes(row))list.push(row);
    products.set(product,list);byStem.set(stem,products);
  }
  for(const row of active){
    if(linked.has(row.variant_id)||found.has(row.variant_id))continue;
    const times=units.get(row.variant_id)!,words=ownWords(row.product_name);
    if(times>1){
      const shared=new Map<T,number>();
      for(const word of words)for(const base of byWord.get(`${row.provider}:${word}`)||[])shared.set(base,(shared.get(base)||0)+1);
      let best:{base:T;score:number}|null=null;
      for(const [base,count] of shared){
        const size=ownWords(base.product_name).length;
        if(base.variant_id===row.variant_id||count<2||count/size<.8||answered.has(`${row.variant_id}:${base.variant_id}`))continue;
        if(row.effective_cost>0&&base.effective_cost>0&&!near(row.effective_cost,base.effective_cost*times,.15))continue;
        if(!best||count>best.score)best={base,score:count};
      }
      if(best){found.set(row.variant_id,{base:best.base.variant_id,units:times,reason:'pack'});continue;}
    }
    if(row.provider!=='mercadolibre'||!(row.effective_cost>0))continue;
    const shared=new Map<T,number>();
    for(const stem of new Set(words.filter(word=>word.length>=4).map(word=>word.slice(0,STEM)))){
      const products=byStem.get(stem);
      if(products?.size!==1)continue;
      const [variants]=products.values();
      if(variants.length===1)shared.set(variants[0],(shared.get(variants[0])||0)+1);
    }
    let best:{base:T;score:number}|null=null;
    for(const [base,count] of shared){
      if(answered.has(`${row.variant_id}:${base.variant_id}`)||!near(row.effective_cost,base.effective_cost*times,.02))continue;
      if(!best||count>best.score)best={base,score:count};
    }
    if(best)found.set(row.variant_id,{base:best.base.variant_id,units:times,reason:'costo'});
  }
  // Si el producto del que sale también sale de otro (ya confirmado o sugerido), se va al suelto.
  const known=stockParts(rows,links),groups=new Map<number,PackGroup<T>>();
  for(const [id,start] of found){
    let base=start.base,times=start.units;
    for(let step=0;step<10;step++){
      const parts=known.get(base),next=parts?.length===1?{base:parts[0].variantId,units:parts[0].units}:parts?null:found.get(base);
      if(!next||next.base===id)break;
      base=next.base;times*=next.units;
    }
    if(answered.has(`${id}:${base}`)||times>MAX_PACK_UNITS)continue;
    const row=byId.get(id)!,value=Math.max(0,Number(row.stock)||0)*Math.max(0,Number(row.effective_cost)||0);
    const group=groups.get(base)||{base:byId.get(base)!,items:[],value:0};
    group.items.push({row,units:times,reason:start.reason,value});group.value+=value;groups.set(base,group);
  }
  return [...groups.values()].map(group=>({...group,items:group.items.sort((a,b)=>Number(a.row.provider==='mercadolibre')-Number(b.row.provider==='mercadolibre')||a.units-b.units||a.row.product_name.localeCompare(b.row.product_name,'es'))})).sort((a,b)=>b.value-a.value||a.base.product_name.localeCompare(b.base.product_name,'es'));
}

// Publicaciones que ofrecen más de lo que se puede armar con el stock del que salen: se podría vender algo que no hay.
// Lo que está en Full no entra, porque es stock aparte.
export type OverOffer<T>={row:T;offers:number;canMake:number};
export function overOffered<T extends PlaceRow&{product_name:string}>(rows:T[],links:StockLink[]):OverOffer<T>[] {
  const byId=new Map(rows.map(row=>[row.variant_id,row])),result:OverOffer<T>[]=[];
  for(const [id,parts] of stockParts(rows,links)) {
    const row=byId.get(id)!,bases=parts.map(part=>({stock:byId.get(part.variantId)!.stock,units:part.units}));
    if(row.stock===null||row.stock===undefined||fullOf(row)?.units||bases.some(base=>base.stock===null||base.stock===undefined))continue;
    const canMake=Math.min(...bases.map(base=>Math.floor(Math.max(0,Number(base.stock))/base.units)));
    if(row.stock>canMake)result.push({row,offers:row.stock,canMake});
  }
  return result.sort((a,b)=>a.canMake/a.offers-b.canMake/b.offers||a.row.product_name.localeCompare(b.row.product_name,'es'));
}

// Por el nombre parecen armados con otros productos («Rutina», «Kit», «Combo»…) y nadie dijo qué llevan ni que son un
// producto aparte (esa respuesta se guarda como un vínculo del producto con él mismo). Lo que más plata suma, primero.
const COMBO_WORDS=/\b(rutinas?|kits?|combos?|packs?|sets?|duos?|trios?|promos?)\b/;
export function comboQuestions<T extends PackRow>(rows:T[],links:StockLink[]):T[] {
  const answered=new Set(links.filter(link=>link.same||link.meliVariantId===link.storeVariantId).map(link=>link.meliVariantId)),known=stockParts(rows,links);
  for(const group of packSuggestions(rows,links))for(const item of group.items)answered.add(item.row.variant_id);
  for(const parts of known.values())for(const part of parts)answered.add(part.variantId);
  const value=(row:T)=>Math.max(0,Number(row.stock)||0)*Math.max(0,Number(row.effective_cost)||0);
  return rows.filter(row=>Number(row.stock)>0&&!answered.has(row.variant_id)&&!known.has(row.variant_id)&&COMBO_WORDS.test(row.product_name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()))
    .sort((a,b)=>value(b)-value(a)||a.product_name.localeCompare(b.product_name,'es'));
}

export type Combo<T>={row:T;parts:Array<{row:T;units:number}>;canMake:number|null;cost:number|null};
// Combos y packs ya confirmados: qué lleva cada uno, cuántos se pueden armar con el stock que hay (null si
// algún producto no lleva stock) y cuánto cuestan sus productos (null si a alguno le falta el costo).
export function comboList<T extends PackRow>(rows:T[],links:StockLink[]):Combo<T>[] {
  const byId=new Map(rows.map(row=>[row.variant_id,row])),known=stockParts(rows,links),combos=new Map<number,Combo<T>>();
  for(const link of links){
    const row=byId.get(link.meliVariantId),part=byId.get(link.storeVariantId);
    if(!link.same||!row||!part||!known.has(row.variant_id))continue;
    const combo=combos.get(row.variant_id)||{row,parts:[],canMake:null,cost:null};
    combo.parts.push({row:part,units:linkUnits(link)});combos.set(row.variant_id,combo);
  }
  for(const combo of combos.values()){
    const last=(known.get(combo.row.variant_id)||[]).map(part=>({row:byId.get(part.variantId)!,units:part.units}));
    combo.canMake=last.some(part=>part.row.stock===null)?null:Math.min(...last.map(part=>Math.floor(Math.max(0,Number(part.row.stock)||0)/part.units)));
    combo.cost=last.some(part=>!(part.row.effective_cost>0))?null:last.reduce((sum,part)=>sum+part.row.effective_cost*part.units,0);
  }
  return [...combos.values()].sort((a,b)=>a.row.product_name.localeCompare(b.row.product_name,'es'));
}

// ¿Guardar estos productos haría que un combo termine saliendo de sí mismo?
export function makesLoop(links:StockLink[],variantId:number,parts:number[]) {
  const from=new Map<number,number[]>();
  for(const link of links)if(link.same&&link.meliVariantId!==variantId)from.set(link.meliVariantId,[...(from.get(link.meliVariantId)||[]),link.storeVariantId]);
  const seen=new Set<number>(),pending=[...parts];
  while(pending.length){const id=pending.pop()!;if(id===variantId)return true;if(seen.has(id))continue;seen.add(id);pending.push(...(from.get(id)||[]));}
  return false;
}
