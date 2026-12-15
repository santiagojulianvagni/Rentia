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
