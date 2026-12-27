import type { LaunchAdset, LaunchProduct } from './ad-launch';
import { metaAccountProblem } from './meta-account-status';

// Revisión antes de crear los anuncios: lo que suele salir mal, visto antes de gastar. Cálculo puro.
// ok: revisado y bien; warn: conviene mirarlo; bad: así no va a funcionar; unknown: no se pudo revisar.
export type CheckLevel='ok'|'warn'|'bad'|'unknown';
export type LaunchCheck={key:string;level:CheckLevel;title:string;detail:string;step:number|null};
export type LinkState='ok'|'broken'|'unknown';
export type CheckInput={
  account:{id:string;name:string;status:number|null};link:LinkState;ownTracking:boolean;messages:string[];title:string;
  prices:number[];product:LaunchProduct|null;adsets:LaunchAdset[];money:(value:number)=>string;
  // carousel: varias fotos en un anuncio; uneven: no todas tienen la misma forma.
  ads:{feed:boolean;vertical:boolean;small:boolean;carousel?:boolean;uneven?:boolean}[];
  // Campaña nueva: su presupuesto por día (ya formateado) y si no llega a lo que deja una venta.
  campaign?:{budget:string;low:boolean}|null;
  // Ganadores que ya están en un conjunto elegido.
  repeated:number;
};

// Importes en pesos que nombra el texto: «$ 18.500», «$18500,00».
export function pricesInText(text:string) {
  return [...text.matchAll(/\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/g)].map(match=>Number(match[1].replace(/\./g,''))+Number(`0.${match[2]||0}`));
}
// Hasta acá se lee sin tocar «Ver más» (el texto) y sin que se corte (el título).
export const COMFORT={message:125,title:40};

export function launchChecks(input:CheckInput):LaunchCheck[] {
  const checks:LaunchCheck[]=[],add=(key:string,level:CheckLevel,title:string,detail:string,step:number|null=null)=>checks.push({key,level,title,detail,step});
  const problem=input.account.status===null?null:metaAccountProblem({external_account_id:input.account.id,name:input.account.name,account_status:input.account.status});
  if(input.account.status===null)add('account','unknown','No pudimos revisar tu cuenta de Meta','Si tiene un pago pendiente, Meta puede rechazar los anuncios.');
  else if(problem)add('account',problem.stopped?'bad':'warn',problem.title,problem.detail);
  else add('account','ok','Tu cuenta de Meta está al día','Sin pagos pendientes ni bloqueos.');

  // Sin anuncios nuevos (solo ganadores, que salen tal cual) no hay link, textos ni tamaños para revisar.
  const fresh=input.ads.length>0;
  if(fresh&&input.link==='broken')add('link','bad','El link no abre','Entrá vos para probarlo y corregilo antes de crear los anuncios.',1);
  else if(fresh&&input.link==='unknown')add('link','unknown','No pudimos abrir el link','Puede que tu tienda no deje entrar a sistemas automáticos. Probalo vos.',1);
  else if(fresh)add('link','ok','El link abre bien',input.ownTracking?'Usamos el seguimiento que ya trae.':'Le sumamos el seguimiento para que sepas qué ventas trae.');

  const named=fresh?pricesInText([input.title,...input.messages].join('\n')):[];
  if(named.length&&input.prices.length){
    const wrong=named.find(value=>!input.prices.some(price=>Math.abs(price-value)<1));
    if(wrong===undefined)add('price','ok','El precio del texto es el de tu tienda',input.money(named[0]));
    else add('price','warn','El precio del texto no es el de tu tienda',`El texto dice ${input.money(wrong)} y en tu tienda está a ${input.money(Math.min(...input.prices))}.`,1);
  }

  const product=input.product;
  if(product&&fresh){
    if(product.stock===0)add('stock','bad','No tenés stock de este producto','Vas a pagar visitas que no pueden comprar.');
    else if(product.stockDays!==null&&product.stockDays<15)add('stock','warn','Te queda poco stock',`Alcanza para ${product.stockDays} días al ritmo de hoy, y con anuncios se va a vender más rápido.`);
    else if(product.stock!==null)add('stock','ok','Hay stock',product.stockDays===null?`${product.stock} unidades`:`Alcanza para ${product.stockDays} días`);
    if(product.maxPerSale===0)add('margin','bad','Este producto no te deja margen','Con cualquier gasto en publicidad perdés plata. Revisá el precio o el costo.');
    else if(product.missingCost)add('margin','warn','Falta cargar el costo de este producto','Sin el costo no sabemos cuánto podés pagar por venta.');
  }

  if(fresh&&(input.messages.some(message=>message.trim().length>COMFORT.message)||input.title.trim().length>COMFORT.title))add('length','warn',input.title.trim().length>COMFORT.title?'El título es largo':'El texto es largo',input.title.trim().length>COMFORT.title?'Puede salir cortado. Hasta 40 letras se lee entero.':'Se corta con «Ver más». Lo importante, al principio.',1);
  else if(fresh)add('length','ok','Los textos entran sin cortarse','Se leen enteros en el celular.');

  const count=(test:(ad:CheckInput['ads'][number])=>boolean)=>input.ads.filter(test).length;
  const noVertical=count(ad=>!ad.carousel&&!ad.vertical),noFeed=count(ad=>!ad.carousel&&!ad.feed),uneven=count(ad=>Boolean(ad.uneven)),small=count(ad=>ad.small);
  if(noVertical)add('vertical','warn','Falta la versión vertical',`Anuncios sin vertical: ${noVertical}. En historias y reels Meta rellena los bordes.`,0);
  if(noFeed)add('feed','warn','Falta la versión para el inicio',`Anuncios solo con vertical: ${noFeed}. En el inicio Meta la recorta.`,0);
  if(uneven)add('cards','warn','Las fotos del carrusel no son iguales',`Carruseles con fotos de distinta forma: ${uneven}. Meta las recorta cuadradas.`,0);
  if(input.ads.some(ad=>!ad.carousel)&&!noVertical&&!noFeed)add('sizes','ok','Tenés todos los tamaños','Una versión para el inicio y otra para historias y reels.');
  if(small)add('small','warn','Hay archivos con poca calidad',`Anuncios con menos de 600 píxeles de ancho: ${small}. Se pueden ver borrosos.`,0);

  if(input.campaign)add('campaign',input.campaign.low?'warn':'ok',input.campaign.low?'El presupuesto es bajo':'La campaña nueva está lista',input.campaign.low?`Con ${input.campaign.budget} por día gasta menos de lo que te deja una venta. Meta va a tardar más en encontrar compradores.`:`Hasta ${input.campaign.budget} por día, en promedio.`,2);
  if(input.repeated)add('repeated','warn','Un ganador ya está en ese conjunto','Quedaría repetido y competiría con él mismo. Mejor elegí otro conjunto.',2);
  const paused=input.adsets.filter(adset=>!adset.active).length;
  if(paused)add('adsets','warn','Elegiste conjuntos pausados',`Conjuntos pausados: ${paused}. Para que se muestren, vas a tener que activarlos también en Meta.`,2);
  const order:CheckLevel[]=['bad','warn','unknown','ok'];
  return checks.sort((a,b)=>order.indexOf(a.level)-order.indexOf(b.level));
}
