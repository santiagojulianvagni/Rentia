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
