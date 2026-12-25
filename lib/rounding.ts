// Redondeo de un desglose para que cierre a mano: los renglones redondeados suman exactamente el
// total redondeado (método del mayor resto). Así "facturación − costos = ganancia" da justo, sin
// diferencias de $ 1. Si los renglones no explican el total (falta algo), se redondea cada uno normal.
export function roundParts(parts:number[],total:number):number[] {
  const target=Math.round(total);
  const floors=parts.map(value=>Math.floor(value));
  const missing=target-floors.reduce((sum,value)=>sum+value,0);
  const fractional=parts.map((value,index)=>({index,rest:value-floors[index]})).filter(item=>item.rest>1e-9).sort((a,b)=>b.rest-a.rest||a.index-b.index);
  if(missing<0||missing>fractional.length)return parts.map(value=>Math.round(value));
  const out=[...floors];
  for(const item of fractional.slice(0,missing))out[item.index]+=1;
  return out;
}

// Todo lo de abajo trabaja en la unidad que se ve en pantalla: 1 en pesos, el equivalente a un centavo si el
// panel muestra dólares o euros (useMoneyUnit). El "+0" evita que aparezca "-$ 0".
const clean=(value:number)=>Math.round(value*1e4)/1e4;
const whole=(value:number,unit:number)=>Math.round(clean(value/unit));

// Una cuenta "arranque − costos = resultado" lista para mostrar: arranque y resultado se redondean como siempre y
// los costos absorben la diferencia (menos de $ 1 cada uno). Si los costos no explican el resultado porque falta
// un dato, cada número se redondea por su lado: no se disimula una diferencia real.
// steady marca los costos que conviene no mover (cuando dos cuentas se ven lado a lado y comparten un costo): la
// diferencia va a los demás, y solo si no alcanza se reparte entre todos.
export function roundAccount(start:number,costs:number[],result:number,unit=1,steady:boolean[]=[]) {
  const from=whole(start,unit),to=whole(result,unit),parts=costs.map(value=>clean(value/unit));
  const closes=Math.abs(clean(start/unit)-clean(result/unit)-parts.reduce((sum,value)=>sum+value,0))<.5;
  let rounded=closes?roundParts(parts,from-to):parts.map(value=>Math.round(value));
  if(closes&&steady.some(Boolean)) {
    const fixed=parts.map((value,index)=>steady[index]?Math.round(value):0),rest=from-to-fixed.reduce((sum,value)=>sum+value,0);
    const loose=roundParts(parts.filter((_,index)=>!steady[index]),rest);
    if(loose.reduce((sum,value)=>sum+value,0)===rest)rounded=parts.map((_,index)=>steady[index]?fixed[index]:loose.shift()!);
  }
  return {start:from*unit+0,costs:rounded.map(value=>value*unit+0),result:to*unit+0};
}

// Renglones que tienen que sumar un número que ya está en pantalla (los productos de una orden y su "Productos").
export const roundInto=(parts:number[],shown:number,unit=1)=>roundParts(parts.map(value=>clean(value/unit)),clean(shown/unit)).map(value=>value*unit+0);

// "antes − publicidad = te quedó" de un período o de un producto: las dos ganancias quedan como en el resto del panel
// (el Dashboard muestra las mismas) y se acomoda la publicidad.
export function roundTotals(before:number,ads:number,unit=1) {
  const account=roundAccount(before,[ads],before-ads,unit);
  return {before:account.start,minus:account.costs[0],result:account.result};
}

// La misma cuenta, pero venta por venta: acá se ajusta el resultado, porque la publicidad es el mismo número en todas
// las ventas y tiene que verse igual en cada una.
export function roundMinus(before:number,minus:number,unit=1) {
  const from=whole(before,unit),less=whole(minus,unit);
  return {before:from*unit+0,minus:less*unit+0,result:(from-less)*unit+0};
}
