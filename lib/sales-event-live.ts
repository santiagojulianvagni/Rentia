// Modo evento en vivo (Hot Sale, CyberMonday, Black Friday): las cuentas mientras pasa el evento y
// el resumen cuando termina. Todo en hora de Argentina (UTC−3, sin horario de verano). Puro y sin red.
//
// Reglas (cada número de la pantalla sale de acá):
// - Un día normal a cada hora: el promedio de esa hora en los mismos días de la semana de las 4 semanas
//   normales que ya usa Eventos (las 4 anteriores al evento, salteando la semana previa). Ej.: para un
//   lunes de Hot Sale, el promedio de las 21 h de los 4 lunes normales.
// - Lo planeado a esta hora: la meta repartida por hora como se reparten tus ventas en días normales
//   (sin historial, pareja: meta × horas pasadas ÷ horas del evento).
// - Proyección («si seguís así»): lo vendido + lo que falta del evento en días normales × cuántas veces lo
//   normal venís vendiendo. Sin historial, ritmo parejo. Recién desde 2 horas de evento.
// - Ritmo de la publicidad: gastado ÷ presupuesto contra horas pasadas ÷ horas del evento.
// - La publicidad rinde si ventas ÷ publicidad supera 1 ÷ margen antes de publicidad (el punto en que
//   la ganancia de las ventas paga los anuncios). «Podés subir» recién con 15 % de aire.
// - Stock: ritmo = unidades vendidas desde que empezó el evento ÷ días pasados (lib/inventory-plan.ts).
//   Se agota antes del final si stock ÷ ritmo es menos que lo que falta del evento.
// - Edición anterior: el evento más reciente con el mismo nombre sin el año («Hot Sale 2026» para
//   «Hot Sale 2027»). Si duró otra cantidad de días, se compara el promedio por día.
import { DEFAULT_PLAN, inventoryPlan } from './inventory-plan';
import { MIN_NORMAL_ORDERS, rangeDays, type EventMetrics, type EventRow, type EventVerdict } from './sales-events';

import { MIN_PREVIOUS_ORDERS } from './period-compare';

const HOUR=3_600_000,DAY=24*HOUR,OFFSET=3*HOUR;
export const MIN_PROJECTION_HOURS=2;
export const MIN_STOCK_HOURS=1;
export const MIN_ADS_HOURS=6;
export const MIN_ADS_ORDERS=10;
export const BANNER_DAYS_BEFORE=7;
export const REFRESH_MS=60_000;

export type HourSlot={day:string;hour:number;revenue:number;orders:number};
export type LiveEvent={id:number;name:string;start:string;end:string;goal:number|null;budget:number|null};

export const shiftDay=(day:string,days:number)=>new Date(Date.parse(`${day}T00:00:00Z`)+days*DAY).toISOString().slice(0,10);
export const weekdayOf=(day:string)=>new Date(`${day}T12:00:00Z`).getUTCDay();
export const argentinaDayStartMs=(day:string)=>Date.parse(`${day}T03:00:00.000Z`);
export function argentinaClock(now:number) {
  const local=new Date(now-OFFSET);
  return {day:local.toISOString().slice(0,10),hour:local.getUTCHours(),minute:local.getUTCMinutes()};
}
export function daysBetween(start:string,end:string) {
  const days:string[]=[];
  for(let day=start;day<=end;day=shiftDay(day,1))days.push(day);
  return days;
}

// Dónde está el evento ahora: horas pasadas (con fracción), día actual y cuánto falta para empezar.
export function eventClock(start:string,end:string,now:number) {
  const days=rangeDays(start,end),totalHours=days*24;
  const startMs=argentinaDayStartMs(start),endMs=argentinaDayStartMs(shiftDay(end,1));
  const status:'upcoming'|'live'|'finished'=now<startMs?'upcoming':now>=endMs?'finished':'live';
  const elapsedHours=Math.min(totalHours,Math.max(0,(now-startMs)/HOUR));
  const clock=argentinaClock(now);
  return {
    status,days,totalHours,elapsedHours,hoursLeft:totalHours-elapsedHours,
    dayIndex:status==='live'?Math.min(days,Math.floor(elapsedHours/24)+1):status==='finished'?days:0,
    today:clock.day,hour:clock.hour,minute:clock.minute,
    startsInDays:status==='upcoming'?rangeDays(clock.day,start)-1:0,
  };
}
export type EventClock=ReturnType<typeof eventClock>;

// Un día normal, por día de la semana (0 = domingo) y hora: ventas y órdenes promedio. normalDays son los
// días normales visibles; cada día cuenta aunque no haya vendido nada (un lunes sin ventas baja el promedio).
export function normalCurve(slots:HourSlot[],normalDays:string[]) {
  const counts=Array<number>(7).fill(0);
  for(const day of normalDays)counts[weekdayOf(day)]++;
  const valid=new Set(normalDays);
  let sample=0;
  const revenue=Array.from({length:7},()=>Array<number>(24).fill(0)),orders=Array.from({length:7},()=>Array<number>(24).fill(0));
  for(const slot of slots) {
    if(!valid.has(slot.day)||slot.hour<0||slot.hour>23)continue;
    const weekday=weekdayOf(slot.day);
    sample+=Number(slot.orders)||0;
    revenue[weekday][slot.hour]+=Number(slot.revenue)||0;orders[weekday][slot.hour]+=Number(slot.orders)||0;
  }
  const average=(table:number[][])=>table.map((hours,weekday)=>hours.map(value=>counts[weekday]?value/counts[weekday]:0));
  // sample: órdenes de los días normales. Con muy pocas no hay un «día normal»: ver reliableCurve.
  return {counts,revenue:average(revenue),orders:average(orders),sample};
}
export type NormalCurve=ReturnType<typeof normalCurve>;
// Con menos de 10 órdenes en las 4 semanas normales la curva no sirve (daría «50 veces lo normal»): queda en
// cero, y las cuentas usan el ritmo parejo, igual que sin historial.
export function reliableCurve(curve:NormalCurve):NormalCurve {
  if(curve.sample>=MIN_NORMAL_ORDERS)return curve;
  const zero=(table:number[][])=>table.map(hours=>hours.map(()=>0));
  return {...curve,revenue:zero(curve.revenue),orders:zero(curve.orders)};
}

// Ventas de días normales entre dos momentos del evento (horas desde el inicio, con fracción).
export function normalBetween(curve:NormalCurve,start:string,from:number,to:number) {
  let total=0;
  for(let index=Math.max(0,Math.floor(from));index<Math.ceil(to);index++) {
    const share=Math.min(to,index+1)-Math.max(from,index);
    if(share<=0)continue;
    total+=curve.revenue[weekdayOf(shiftDay(start,Math.floor(index/24)))][index%24]*share;
  }
  return total;
}

export const slotTotal=(slots:HourSlot[])=>slots.reduce((sum,slot)=>sum+(Number(slot.revenue)||0),0);

// Meta y proyección. sold: ventas del evento como las cuenta el panel; hourlySold: ventas de las órdenes
// por hora (las mismas, sin locales físicos sin hora), para comparar con un día normal.
export function liveForecast(input:{start:string;end:string;now:number;sold:number;hourlySold:number;curve:NormalCurve;goal:number|null}) {
  const clock=eventClock(input.start,input.end,input.now);
  const normalElapsed=normalBetween(input.curve,input.start,0,clock.elapsedHours);
  const normalTotal=normalBetween(input.curve,input.start,0,clock.totalHours);
  const withHistory=normalTotal>0;
  const expectedShare=withHistory?normalElapsed/normalTotal:clock.elapsedHours/clock.totalHours;
  const lift=withHistory&&normalElapsed>0?input.hourlySold/normalElapsed:null;
  let projection:number|null=null;
  if(clock.status==='finished')projection=input.sold;
  else if(clock.status==='live'&&clock.elapsedHours>=MIN_PROJECTION_HOURS)
    projection=lift!==null?input.sold+lift*(normalTotal-normalElapsed):input.sold/clock.elapsedHours*clock.totalHours;
  const goal=input.goal&&input.goal>0?input.goal:null;
  return {
    clock,normalElapsed,normalTotal,withHistory,expectedShare,lift,projection,
    goal:goal===null?null:{
      value:goal,share:input.sold/goal,expected:goal*expectedShare,ahead:input.sold-goal*expectedShare,
      reaches:projection===null?null:projection>=goal,missing:Math.max(0,goal-input.sold),
    },
  };
}

// Las 24 horas de un día del evento contra un día normal del mismo día de la semana.
// «Hoy contra un día normal»: lo vendido hasta ahora contra lo que vende un día normal hasta la misma
// hora y minuto. La hora en curso del día normal cuenta solo por los minutos que pasaron (a las 21:05,
// 5/60 de lo normal de 21 a 22 h). Sin hora (un día que ya terminó) se compara el día entero.
export function daySoFar(hours:{revenue:number;normal:number}[],hour:number|null,minute=0) {
  let sales=0,normal=0;
  hours.forEach((row,index)=>{
    if(hour===null||index<hour){sales+=row.revenue;normal+=row.normal;}
    else if(index===hour){sales+=row.revenue;normal+=row.normal*Math.min(60,Math.max(0,minute))/60;}
  });
  return {sales,normal,times:normal>0?sales/normal:null};
}

export function dayHours(slots:HourSlot[],day:string,curve:NormalCurve) {
  const weekday=weekdayOf(day);
  return Array.from({length:24},(_,hour)=>{
    const found=slots.filter(slot=>slot.day===day&&slot.hour===hour);
    return {hour,revenue:found.reduce((sum,slot)=>sum+slot.revenue,0),orders:found.reduce((sum,slot)=>sum+slot.orders,0),normal:curve.revenue[weekday][hour],normalOrders:curve.orders[weekday][hour]};
  });
}

// Última hora completa (la que terminó a la hora en punto) contra esa hora en un día normal.
export function lastHour(slots:HourSlot[],curve:NormalCurve,now:number) {
  const previous=argentinaClock(now-HOUR);
  const found=slots.filter(slot=>slot.day===previous.day&&slot.hour===previous.hour);
  const revenue=found.reduce((sum,slot)=>sum+slot.revenue,0),orders=found.reduce((sum,slot)=>sum+slot.orders,0);
  const normal=curve.revenue[weekdayOf(previous.day)][previous.hour];
  return {day:previous.day,hour:previous.hour,revenue,orders,normal,times:normal>0?revenue/normal:null};
}

// Publicidad: ritmo contra el presupuesto del evento y si las ventas la pagan.
export function adPace(input:{spent:number;budget:number|null;elapsedHours:number;totalHours:number}) {
  const timeShare=input.totalHours>0?Math.min(1,input.elapsedHours/input.totalHours):0;
  const budget=input.budget&&input.budget>0?input.budget:null;
  const spentShare=budget?input.spent/budget:null;
  const tone:'none'|'fast'|'slow'|'ok'=spentShare===null||timeShare<=0?'none':spentShare>timeShare+0.1?'fast':spentShare<timeShare-0.15?'slow':'ok';
  // Al ritmo de ahora, cuánto se termina gastando (recién con 5 % del evento pasado).
  const projected=timeShare>=0.05?input.spent/timeShare:null;
  return {timeShare,spentShare,tone,projected,left:budget===null?null:budget-input.spent};
}
export function adReturn(input:{revenue:number;profitBeforeAds:number;adSpend:number}) {
  const margin=input.revenue>0?input.profitBeforeAds/input.revenue:null;
  const breakEven=margin!==null&&margin>0?1/margin:null;
  const roas=input.adSpend>0?input.revenue/input.adSpend:null;
  const tone:'none'|'good'|'tight'|'bad'=roas===null||breakEven===null?'none':roas>=breakEven*1.15?'good':roas>=breakEven?'tight':'bad';
  return {margin,breakEven,roas,tone};
}

// Qué decir de la publicidad: en las primeras horas o con pocas ventas, un pedido más o menos cambia todo.
export function adAdvice(input:{tone:ReturnType<typeof adReturn>['tone'];pace:ReturnType<typeof adPace>['tone'];elapsedHours:number;orders:number;adSpend:number}):'none'|'wait'|'raise'|'good-fast'|'tight'|'bad' {
  if(input.adSpend<=0)return 'none';
  if(input.elapsedHours<MIN_ADS_HOURS||input.orders<MIN_ADS_ORDERS)return 'wait';
  return input.tone==='good'?(input.pace==='fast'?'good-fast':'raise'):input.tone;
}

// Productos que se quedan sin stock antes de que termine el evento, al ritmo del evento.
export type StockInput={name:string;sku:string|null;stock:number|null;unitsSold:number};
export function stockRisks(rows:StockInput[],clock:Pick<EventClock,'elapsedHours'|'hoursLeft'|'status'>,now:number) {
  if(clock.status!=='live'||clock.elapsedHours<MIN_STOCK_HOURS)return [];
  const paceDays=clock.elapsedHours/24;
  const risks:Array<StockInput&{rate:number;out:boolean;hoursToOut:number;at:number}>=[];
  for(const row of rows) {
    const plan=inventoryPlan({stock:row.stock,unitsSold:row.unitsSold,unitCost:0},DEFAULT_PLAN,paceDays);
    if(plan.stock===null||plan.rate<=0)continue;
    if(plan.status==='sin_stock'){risks.push({...row,rate:plan.rate,out:true,hoursToOut:0,at:now});continue;}
    const hours=plan.days===null?null:plan.days*24;
    if(hours!==null&&hours<clock.hoursLeft)risks.push({...row,rate:plan.rate,out:false,hoursToOut:hours,at:now+hours*HOUR});
  }
  return risks.sort((a,b)=>a.hoursToOut-b.hoursToOut||a.name.localeCompare(b.name));
}

// «hoy cerca de las 21 h», «mañana cerca de las 3 h», «el miércoles cerca de las 10 h».
const WEEKDAYS=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
export function whenLabel(at:number,now:number) {
  const target=argentinaClock(at),today=argentinaClock(now).day;
  const hour=`cerca de las ${target.hour} h`;
  if(target.day===today)return `hoy ${hour}`;
  if(target.day===shiftDay(today,1))return `mañana ${hour}`;
  return `el ${WEEKDAYS[weekdayOf(target.day)]} ${hour}`;
}

export function freshnessLabel(value:string|null,now:number) {
  const time=value?Date.parse(value):NaN;
  if(Number.isNaN(time))return null;
  const minutes=Math.max(0,Math.floor((now-time)/60_000));
  if(minutes<1)return 'Actualizado recién';
  if(minutes<60)return `Actualizado hace ${minutes} min`;
  const hours=Math.floor(minutes/60);
  if(hours<48)return `Actualizado hace ${hours} h`;
  return `Actualizado hace ${Math.floor(hours/24)} días`;
}

// Entrada del Dashboard: el evento en curso o el próximo que empieza dentro de 7 días.
export function eventForBanner<T extends {start:string;end:string}>(events:T[],now:number) {
  const withClock=events.map(event=>({event,clock:eventClock(event.start,event.end,now)}));
  const live=withClock.filter(item=>item.clock.status==='live').sort((a,b)=>a.event.start.localeCompare(b.event.start))[0];
  if(live)return live;
  return withClock.filter(item=>item.clock.status==='upcoming'&&item.clock.startsInDays<=BANNER_DAYS_BEFORE).sort((a,b)=>a.event.start.localeCompare(b.event.start))[0]||null;
}

// Fechas del calendario argentino. Son estimadas: la CACE confirma el Hot Sale y el CyberMonday cada año.
// Hot Sale: segundo lunes de mayo, 3 días. CyberMonday: primer lunes desde el 30 de octubre, 3 días.
// Black Friday: el viernes después del cuarto jueves de noviembre, hasta el domingo.
// Día de la Madre (tercer domingo de octubre) y del Padre (tercer domingo de junio): esa semana, de lunes a
// domingo. Navidad: del 10 al 24 de diciembre.
export const EVENT_PRESETS=[
  {key:'hotsale',name:'Hot Sale',hint:'Mayo · 3 días'},
  {key:'cybermonday',name:'CyberMonday',hint:'Fin de octubre o noviembre · 3 días'},
  {key:'blackfriday',name:'Black Friday',hint:'Noviembre · viernes a domingo'},
  {key:'madre',name:'Día de la Madre',hint:'Octubre · esa semana'},
  {key:'padre',name:'Día del Padre',hint:'Junio · esa semana'},
  {key:'navidad',name:'Navidad',hint:'10 al 24 de diciembre'},
] as const;
export type PresetKey=typeof EVENT_PRESETS[number]['key'];
const firstWeekdayFrom=(day:string,weekday:number)=>shiftDay(day,(weekday-weekdayOf(day)+7)%7);
function presetStart(key:PresetKey,year:number) {
  if(key==='hotsale')return shiftDay(firstWeekdayFrom(`${year}-05-01`,1),7);
  if(key==='cybermonday')return firstWeekdayFrom(`${year}-10-30`,1);
  if(key==='madre')return shiftDay(firstWeekdayFrom(`${year}-10-01`,0),8);
  if(key==='padre')return shiftDay(firstWeekdayFrom(`${year}-06-01`,0),8);
  if(key==='navidad')return `${year}-12-10`;
  return shiftDay(firstWeekdayFrom(`${year}-11-01`,4),22);
}
const PRESET_DAYS:Partial<Record<PresetKey,number>>={madre:7,padre:7,navidad:15};
export type PresetEdition={name:string;start:string;end:string};
function presetEdition(key:PresetKey,year:number):PresetEdition {
  const start=presetStart(key,year);
  return {name:`${EVENT_PRESETS.find(item=>item.key===key)!.name} ${year}`,start,end:shiftDay(start,(PRESET_DAYS[key]||3)-1)};
}
export function presetDates(key:PresetKey,today:string) {
  for(const year of [Number(today.slice(0,4)),Number(today.slice(0,4))+1]) {
    const edition=presetEdition(key,year);
    if(edition.end>=today)return edition;
  }
  throw new Error('preset');
}
// La última edición que terminó y la que viene (o está en curso), y cuál queda más cerca de hoy.
export function presetEditions(key:PresetKey,today:string) {
  const next=presetDates(key,today),last=presetEdition(key,Number(next.name.slice(-4))-1);
  const until=next.start<=today?0:rangeDays(today,next.start),since=rangeDays(last.end,today);
  return {last,next,closest:until<=since?next:last};
}

// Otros eventos que cayeron en las 4 semanas «normales»: los cargados por la tienda y los del calendario.
export function eventsInBaseline(baseline:{start:string;end:string},current:{id:number;name:string},events:Array<{id:number;name:string;start:string;end:string}>) {
  const years=[...new Set([baseline.start.slice(0,4),baseline.end.slice(0,4)])].map(Number);
  const calendar=years.flatMap(year=>(['hotsale','cybermonday','blackfriday'] as const).map(key=>presetEdition(key,year)));
  const found=new Map<string,string>();
  for(const item of [...events.filter(event=>event.id!==current.id),...calendar]) {
    const key=editionKey(item.name);
    if(item.start<=baseline.end&&item.end>=baseline.start&&key!==editionKey(current.name)&&!found.has(key))found.set(key,item.name);
  }
  return [...found.values()];
}

// Ediciones: mismo nombre sin años, acentos ni espacios («Cyber Monday 2025» = «CyberMonday 2026»).
export const editionKey=(name:string)=>name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/(^|\D)(19|20)\d{2}(?!\d)/g,'$1').replace(/[^a-z0-9]+/g,'');
export function previousEdition<T extends {id:number;name:string;start:string;end:string}>(events:T[],current:T) {
  const key=editionKey(current.name);
  if(!key)return null;
  return events.filter(event=>event.id!==current.id&&event.end<current.start&&editionKey(event.name)===key).sort((a,b)=>b.start.localeCompare(a.start))[0]||null;
}

const contribution=(m:EventMetrics)=>m.profit+m.fixedCosts;
const change=(current:number,base:number)=>base?((current-base)/Math.abs(base))*100:null;
export function compareEditions(input:{current:EventMetrics;previous:EventMetrics;currentDays:number;previousDays:number;previousName:string;money:(value:number)=>string}) {
  const {current,previous,money}=input;
  const factor=input.previousDays>0?input.currentDays/input.previousDays:0,scaled=input.previousDays!==input.currentDays;
  const before={revenue:previous.revenue*factor,orders:previous.orders*factor,profitBeforeAds:previous.profitBeforeAds*factor,totalAdSpend:previous.totalAdSpend*factor,contribution:contribution(previous)*factor};
  const now={revenue:current.revenue,orders:current.orders,profitBeforeAds:current.profitBeforeAds,totalAdSpend:current.totalAdSpend,contribution:contribution(current)};
  const margin=(profit:number,revenue:number)=>revenue?profit/revenue*100:null;
  const nowMargin=margin(now.profitBeforeAds,now.revenue),beforeMargin=margin(before.profitBeforeAds,before.revenue);
  const nowTicket=now.orders?now.revenue/now.orders:0,beforeTicket=before.orders?before.revenue/before.orders:0;
  const rows:EventRow[]=[
    {key:'revenue',label:'Ventas',event:now.revenue,normal:before.revenue,change:change(now.revenue,before.revenue),kind:'money'},
    {key:'orders',label:'Órdenes',event:now.orders,normal:before.orders,change:change(now.orders,before.orders),kind:'count'},
    {key:'ticket',label:'Ticket promedio',event:nowTicket,normal:beforeTicket,change:change(nowTicket,beforeTicket),kind:'money'},
    {key:'margin',label:'Margen antes de publicidad',event:nowMargin??0,normal:beforeMargin??0,change:nowMargin!==null&&beforeMargin!==null?nowMargin-beforeMargin:null,kind:'percent'},
    {key:'ads',label:'Publicidad',event:now.totalAdSpend,normal:before.totalAdSpend,change:change(now.totalAdSpend,before.totalAdSpend),kind:'money',neutral:true},
    {key:'profit',label:'Ganancia antes de gastos fijos',event:now.contribution,normal:before.contribution,change:change(now.contribution,before.contribution),kind:'money'},
  ];
  const extra=now.contribution-before.contribution;
  let verdict:EventVerdict;
  if(!previous.revenue&&!previous.orders)verdict={tone:'neutral',title:'Sin ventas en la edición anterior',text:`No hay ventas guardadas para ${input.previousName}.`};
  else if(previous.orders<MIN_PREVIOUS_ORDERS){
    for(const row of rows)row.change=null;
    verdict={tone:'neutral',title:`Muy pocas ventas en ${input.previousName}`,text:`Hubo solo ${previous.orders===1?'1 orden':`${previous.orders} órdenes`}: no alcanza para decir si este salió mejor o peor.`};
  }
  else if(Math.round(now.contribution)<0)verdict={tone:'bad',title:`Perdiste ${money(Math.abs(now.contribution))}`,text:`Después de costos y publicidad. En ${input.previousName} ${before.contribution<0?`habías perdido ${money(Math.abs(before.contribution))}`:`habías ganado ${money(before.contribution)}`}.`};
  else if(extra>0)verdict={tone:'good',title:`Ganaste ${money(extra)} más que en ${input.previousName}`,text:'Después de costos y publicidad, sin gastos fijos.'};
  else if(now.revenue>before.revenue)verdict={tone:'warn',title:`Vendiste más que en ${input.previousName}, pero ganaste ${money(Math.abs(extra))} menos`,text:'Los descuentos, las cuotas o la publicidad se llevaron la diferencia.'};
  else verdict={tone:'bad',title:`Ganaste ${money(Math.abs(extra))} menos que en ${input.previousName}`,text:'Después de costos y publicidad, sin gastos fijos.'};
  return {rows,verdict,extra,scaled};
}
