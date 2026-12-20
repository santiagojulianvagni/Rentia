// Escala del eje vertical de los gráficos del panel: cuatro tramos con números redondos
// (0, 40k, 80k, 120k, 160k) y, si los datos son enteros (órdenes, unidades), nunca tramos
// de medio: así el eje no repite valores ("0 1 2 3 3").
const NICE=[1,1.5,2,2.5,3,4,5,6,8,10];

export function niceScale(maxValue:number,options:{ticks?:number;integer?:boolean}={}) {
  const ticks=options.ticks??4;
  const top=Number.isFinite(maxValue)&&maxValue>0?maxValue:1;
  const raw=top*1.04/ticks;
  const magnitude=10**Math.floor(Math.log10(raw));
  let step=(NICE.find(value=>value*magnitude>=raw-1e-12)??10)*magnitude;
  if(options.integer&&step<1)step=1;
  if(options.integer)step=Math.ceil(step);
  // Evita errores de coma flotante (0.30000000000000004).
  step=Number(step.toPrecision(12));
  return {max:step*ticks,step,values:Array.from({length:ticks+1},(_,index)=>Number((step*index).toPrecision(12)))};
}

// Eje con valores negativos (días con pérdida): la escala baja de $ 0 con el mismo tramo redondo,
// así la pérdida se dibuja debajo de la línea de cero en vez de quedar pegada a ella.
// Sin negativos devuelve exactamente lo mismo que niceScale. Una pérdida chica (menos de medio tramo) no
// baja el eje un tramo entero: la parte negativa queda proporcional a la pérdida (un 25 % más de aire, y
// como mínimo un 4 % del alto para que se vea), sin marcas negativas en el eje.
export const TINY_LOSS_SHARE=0.5;
export function signedScale(minValue:number,maxValue:number,options:{integer?:boolean}={}) {
  const low=Number.isFinite(minValue)?Math.min(0,minValue):0;
  if(low>=0){const scale=niceScale(maxValue,{integer:options.integer});return {top:scale.max,bottom:0,step:scale.step,values:scale.values};}
  const high=Number.isFinite(maxValue)?Math.max(0,maxValue):0;
  const raw=(high-low)*1.04/4;
  const magnitude=10**Math.floor(Math.log10(raw));
  let step=(NICE.find(value=>value*magnitude>=raw-1e-12)??10)*magnitude;
  if(options.integer)step=Math.max(1,Math.ceil(step));
  step=Number(step.toPrecision(12));
  const top=Math.max(step,Math.ceil(high/step-1e-9)*step);
  if(-low<step*TINY_LOSS_SHARE&&high>0) {
    const values:number[]=[];for(let index=0;index*step<=top+step*1e-9;index++)values.push(Number((index*step).toPrecision(12)));
    return {top:Number(top.toPrecision(12)),bottom:-Math.max(-low*1.25,top*0.04),step,values};
  }
  const bottom=Math.floor(low/step+1e-9)*step;
  const values:number[]=[];
  for(let index=0;bottom+index*step<=top+step*1e-9;index++)values.push(Number((bottom+index*step).toPrecision(12))||0);
  return {top:Number(top.toPrecision(12)),bottom:Number(bottom.toPrecision(12)),step,values};
}
