// Clientes: desde dónde te compran, para el mapa de Argentina de la pantalla Clientes.
// Junta las órdenes por provincia y por ciudad (con su ubicación en el mapa) y deja contadas
// las que traen un lugar que no reconocemos. Funciones puras: se prueban en tests/customer-geo.test.mjs.
import { ARG_PROVINCES, matchCity, matchProvince } from './argentina-map';

// profit: lo que dejó la venta antes de publicidad (null si falta algún costo).
export type GeoOrder={province:string|null;city:string|null;total:number;profit?:number|null};
// profitPerOrder: lo que deja cada venta, en promedio (null si no hay ninguna con sus costos).
export type GeoProvince={id:string;name:string;orders:number;revenue:number;share:number;profitPerOrder:number|null};
export type GeoCity={name:string;province:string;provinceName:string;lat:number;lon:number;orders:number;revenue:number};
export type CustomerGeo={
  provinces:GeoProvince[];
  cities:GeoCity[];
  // Órdenes con algún dato de lugar (provincia o ciudad).
  withPlace:number;
  // De esas, las que no pudimos ubicar en una ciudad del mapa (igual cuentan en su provincia si la reconocimos).
  unlocated:number;
};

// La Ciudad se muestra como CABA, igual que en el resto del panel.
const PROVINCE_LABEL:Record<string,string>={caba:'CABA'};
const PROVINCE_NAMES=new Map(ARG_PROVINCES.map(province=>[province.id,PROVINCE_LABEL[province.id]||province.name]));
export const provinceLabel=(id:string)=>PROVINCE_NAMES.get(id)||id;

const byOrders=<T extends {orders:number;revenue:number}>(a:T,b:T)=>b.orders-a.orders||b.revenue-a.revenue;

// find: cómo se ubica una ciudad. El servidor pasa la búsqueda con todas las localidades del país (lib/place-lookup.ts).
export function customerGeo(orders:GeoOrder[],find:typeof matchCity=matchCity):CustomerGeo {
  const provinces=new Map<string,{orders:number;revenue:number;profit:number;known:number}>();
  const cities=new Map<string,GeoCity>();
  let withPlace=0,unlocated=0,knownProvince=0;
  for(const order of orders) {
    const provinceText=(order.province||'').trim(),cityText=(order.city||'').trim();
    if(!provinceText&&!cityText)continue;
    withPlace++;
    let provinceId=provinceText?matchProvince(provinceText):null;
    // Sin ciudad pero en la Ciudad de Buenos Aires: el punto es la Ciudad misma.
    const hit=cityText?find(cityText,provinceId??undefined):provinceId==='caba'?matchCity('CABA','caba'):null;
    if(hit&&!provinceId)provinceId=hit.province;
    const total=Number(order.total)||0;
    if(provinceId) {
      knownProvince++;
      const group=provinces.get(provinceId)||{orders:0,revenue:0,profit:0,known:0};
      group.orders++;group.revenue+=total;if(typeof order.profit==='number'){group.profit+=order.profit;group.known++;}provinces.set(provinceId,group);
    }
    if(!hit){unlocated++;continue;}
    const key=`${hit.province}|${hit.name}`;
    const city=cities.get(key)||{name:hit.name,province:hit.province,provinceName:provinceLabel(hit.province),lat:hit.lat,lon:hit.lon,orders:0,revenue:0};
    city.orders++;city.revenue+=total;cities.set(key,city);
  }
  return {
    provinces:[...provinces.entries()].map(([id,group])=>({id,name:provinceLabel(id),orders:group.orders,revenue:group.revenue,share:knownProvince?group.orders/knownProvince:0,profitPerOrder:group.known?group.profit/group.known:null})).sort(byOrders),
    cities:[...cities.values()].sort(byOrders),
    withPlace,unlocated,
  };
}

// ---------- Dibujo del mapa ----------

/** Redondea a un número "lindo" de la serie 1, 2, 5, 10, 20, 50… (el más cercano). */
export function niceRound(value:number) {
  if(!(value>0))return 0;
  const power=10**Math.floor(Math.log10(value));
  const steps=[1,2,5,10].map(step=>step*power);
  return steps.reduce((best,step)=>Math.abs(step-value)<Math.abs(best-value)?step:best,steps[0]);
}

export type MoneyTone='high'|'mid'|'low';
/** Valor en la posición q (0 a 1) de la lista ordenada, interpolando entre vecinos. */
export function quantile(values:number[],q:number) {
  const sorted=values.filter(value=>Number.isFinite(value)).sort((a,b)=>a-b);
  if(!sorted.length)return 0;
  const position=(sorted.length-1)*Math.min(1,Math.max(0,q)),below=Math.floor(position);
  return sorted[below]+(sorted[Math.min(below+1,sorted.length-1)]-sorted[below])*(position-below);
}

/**
 * Cortes de color por plata de cada ciudad: "más de A", "de B a A" y "menos de B", con números redondos.
 * A sale de las ciudades que más facturaron (el 15 % de arriba) y B de la ciudad del medio, así los colores se
 * reparten aunque una ciudad venda mucho más que el resto. Siempre B < A.
 */
export function moneyBands(revenues:number[]) {
  const high=niceRound(quantile(revenues,.85));
  let low=niceRound(quantile(revenues,.5));
  if(low>=high)low=niceRound(high/2.5);
  return {high,low};
}
export const moneyTone=(revenue:number,bands:{high:number;low:number}):MoneyTone=>revenue>=bands.high&&bands.high>0?'high':revenue>=bands.low&&bands.low>0?'mid':'low';

/** Radio del círculo de una ciudad (en unidades del mapa): el área crece con las órdenes. */
export const cityRadius=(orders:number,maxOrders:number)=>4+13*Math.sqrt(Math.max(0,orders)/Math.max(1,maxOrders));

/** Qué tan pintada va una provincia (0 sin órdenes; hasta .34 la que más tiene): un relleno suave. */
export const provinceShade=(orders:number,maxOrders:number)=>orders>0&&maxOrders>0?.07+.27*Math.sqrt(orders/maxOrders):0;

export type LabelItem={key:string;x:number;y:number;r:number;text:string};
export type Box={x1:number;x2:number;y1:number;y2:number};
export const boxesOverlap=(a:Box,b:Box)=>a.x1<b.x2&&a.x2>b.x1&&a.y1<b.y2&&a.y2>b.y1;
/** Lugar que ocupa el nombre de una ciudad a la derecha ('r') o a la izquierda ('l') de su círculo. */
export function labelBox(item:LabelItem,side:'l'|'r',charWidth=6.9,lineHeight=14):Box {
  const textWidth=item.text.length*charWidth,y1=item.y-lineHeight/2,y2=item.y+lineHeight/2;
  return side==='r'?{x1:item.x+item.r+3,x2:item.x+item.r+3+textWidth,y1,y2}:{x1:item.x-item.r-3-textWidth,x2:item.x-item.r-3,y1,y2};
}
/**
 * Elige a qué lado de cada círculo va el nombre (derecha o izquierda), hasta `max` nombres, empezando por los
 * primeros (vienen ordenados por importancia). Un nombre no puede pisar otro nombre, ni el centro de otro círculo,
 * ni salirse del mapa: si no entra de ningún lado, ese círculo queda sin nombre.
 */
export function placeLabels(items:LabelItem[],{width,height,max=8,charWidth=6.9,lineHeight=14}:{width:number;height:number;max?:number;charWidth?:number;lineHeight?:number}) {
  const placed:Box[]=[];
  const sides=new Map<string,'l'|'r'>();
  const overlaps=(box:Box,self:LabelItem)=>placed.some(other=>boxesOverlap(box,other))
    // Los círculos de las demás ciudades: se toma el 70 % del radio, así un borde apenas rozado no cuenta.
    ||items.some(other=>{
      if(other===self)return false;
      const reach=other.r*.7,nearX=Math.max(box.x1,Math.min(other.x,box.x2)),nearY=Math.max(box.y1,Math.min(other.y,box.y2));
      return (nearX-other.x)**2+(nearY-other.y)**2<reach*reach;
    });
  for(const item of items) {
    if(sides.size>=max)break;
    const right=labelBox(item,'r',charWidth,lineHeight),left=labelBox(item,'l',charWidth,lineHeight);
    const fits=(box:Box)=>box.x1>=0&&box.x2<=width&&box.y1>=0&&box.y2<=height&&!overlaps(box,item);
    const side=fits(right)?'r':fits(left)?'l':null;
    if(!side)continue;
    placed.push(side==='r'?right:left);
    sides.set(item.key,side);
  }
  return sides;
}
