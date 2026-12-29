// Ritmo de venta: los últimos 30 días contra los 90 y los que se frenaron de golpe (por ejemplo, porque se pararon
// los anuncios). El pedido se sigue calculando con 30 días; esto avisa cuándo ese número puede engañar.
import {argentinaDay} from './local-date';
import {mergeLinkedStock,type PackRow} from './stock-packs';
import type {StockLink} from './inventory-plan';

export type PaceRow={units90:number;units365:number;last:string|null};
export type StockPace=Record<string,PaceRow>;
const EMPTY:PaceRow={units90:0,units365:0,last:null};

// Un producto suma lo que vendieron sus packs y publicaciones, por las unidades que usa cada uno.
export function paceByProduct<T extends PackRow>(rows:T[],links:StockLink[],pace:StockPace) {
  const of=(id:number)=>pace[String(id)]||EMPTY,units=(key:'units90'|'units365')=>mergeLinkedStock(rows.map(row=>({...row,units_sold:of(row.variant_id)[key]})),links);
  const year=new Map(units('units365').map(row=>[row.variant_id,Number(row.units_sold)||0]));
  return new Map(units('units90').map(row=>[row.variant_id,{units90:Number(row.units_sold)||0,units365:year.get(row.variant_id)||0,last:[row.variant_id,...row.linkedStock.map(item=>item.variantId)].map(id=>of(id).last||'').sort().at(-1)||null}]));
}

export const daysSince=(at:string,today:string)=>Math.max(0,Math.round((Date.parse(`${today}T00:00:00Z`)-Date.parse(`${argentinaDay(at)}T00:00:00Z`))/86_400_000));

// freno: hace días que no se vende, y al ritmo que venía ya tendría que haber vendido 4 o más (no es casualidad).
// sube / baja: cambió más de un 40 % contra los dos meses anteriores, con 10 ventas o más para comparar.
export type PaceNote={kind:'freno';days:number}|{kind:'sube'|'baja';before:number;now:number};
const STOP_DAYS=5,STOP_UNITS=4,MIN_UNITS=10,CHANGE=.4;
export function paceNote(units30:number,pace:PaceRow|undefined,today:string):PaceNote|null {
  if(!pace)return null;
  if(units30>0&&pace.last) {
    const quiet=daysSince(pace.last,today),selling=30-quiet;
    if(quiet>=STOP_DAYS&&selling>0&&units30/selling*quiet>=STOP_UNITS)return {kind:'freno',days:quiet};
  }
  const before=Math.max(0,pace.units90-units30)/60,now=units30/30;
  if(pace.units90<MIN_UNITS||!(before>0)||!(now>0))return null;
  return now>=before*(1+CHANGE)?{kind:'sube',before,now}:now<=before*(1-CHANGE)?{kind:'baja',before,now}:null;
}
