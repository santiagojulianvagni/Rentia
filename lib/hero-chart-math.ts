// Cuentas del gráfico principal del panel (ganancia por canal + línea de ganancia real), separadas del
// componente para poder probarlas. Cada período trae la ganancia real y lo que ya se le restó.
export type HeroRealRow={profit:number;ads:number;fixed:number};

// Rango vertical: entra lo más alto de los colores, la línea y "antes de publicidad" (donde termina la raya
// amarilla). Si algún período da pérdida, la escala baja de cero.
export function heroRange(stackTops:number[],rows:Array<HeroRealRow|undefined>) {
  const real=rows.map(row=>row?.profit||0),before=rows.map(row=>row?row.profit+row.ads+row.fixed:0);
  const max=Math.max(1,...stackTops,...real,...before)*1.1;
  const min=real.some(value=>value<0)?Math.min(...real)*1.15:0;
  return {min,max};
}

// Raya amarilla: lo que se llevan la publicidad y los gastos fijos, desde la línea blanca hacia arriba.
// Mide exactamente "− Publicidad − Gastos fijos" del detalle, aunque los colores no lleguen a esa altura
// (un canal con más devoluciones que ganancia o ventas sin costos cargados).
export function deductionBar(row:HeroRealRow|undefined) {
  if(!row)return null;
  const taken=row.ads+row.fixed;
  return taken?{from:row.profit,to:row.profit+taken}:null;
}

// Hay gráfico si hay algo para dibujar (con un solo día se dibuja una barra en vez de una curva): colores de canales o una línea que no sea cero
// (por ejemplo, un período sin ventas pero con gastos fijos o publicidad: solo pérdidas).
export function hasHeroPlot(points:number,hasAreas:boolean,real:number[]) {
  return points>0&&(hasAreas||real.some(value=>value!==0));
}
