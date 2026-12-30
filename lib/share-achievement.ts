// Contenido de la imagen para compartir un logro: título, número grande y hasta dos datos más.
// Sin "Mostrar montos" solo van porcentajes, cantidades y fechas, nunca plata.

import type { ShareContent, ShareStat } from '../components/panel/share-card';
import type { AchievementEvent } from './achievement-history';
import type { SalesDay } from './mascot';

export type StarProduct={name:string;units:number;profit:number;image:string|null};
export type ShareExtras={product?:StarProduct|null;provinces?:number|null};
export type ShareLang='es'|'en'|'pt';

const DAY=24*60*60*1000;
const LOCALE:Record<ShareLang,string>={es:'es-AR',en:'en-US',pt:'pt-BR'};
const time=(date:string)=>Date.parse(`${date}T00:00:00Z`);
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
const shift=(date:string,days:number)=>iso(time(date)+days*DAY);
const mondayOf=(date:string)=>{const value=time(date);return iso(value-((new Date(value).getUTCDay()+6)%7)*DAY);};
const lastDay=(month:string)=>{const [year,index]=month.split('-').map(Number);return iso(Date.UTC(year,index,0));};

// Rango de días de un logro, sin pasar de hoy.
export function achievementRange(event:Pick<AchievementEvent,'kind'|'date'>&{value?:number},today:string):{start:string;end:string} {
  const cap=(end:string)=>end>today?today:end;
  if(event.kind==='week'){const start=mondayOf(event.date);return {start,end:cap(shift(start,6))};}
  if(event.kind==='month'||event.kind==='profit'||event.kind==='goal'){const month=event.date.slice(0,7);return {start:`${month}-01`,end:cap(lastDay(month))};}
  if(event.kind==='streak')return {start:shift(event.date,-((event.value||1)-1)),end:event.date};
  if(event.kind==='growth')return {start:shift(mondayOf(event.date),-7*((event.value||1)-1)),end:event.date};
  return {start:event.date,end:event.date};
}

// El período de un logro, en palabras: «mayo de 2026», «11 al 17 de mayo de 2026» o «12 de mayo de 2026».
export function achievementPeriod(event:Pick<AchievementEvent,'kind'|'date'>&{value?:number},today:string,lang:ShareLang='es'):string {
  const format=(options:Intl.DateTimeFormatOptions,date:string)=>new Intl.DateTimeFormat(LOCALE[lang],{...options,timeZone:'UTC'}).format(new Date(time(date)));
  if(event.kind==='month'||event.kind==='profit'||event.kind==='goal')return format({month:'long',year:'numeric'},event.date);
  if(event.kind!=='week'&&event.kind!=='streak'&&event.kind!=='growth')return format({day:'numeric',month:'long',year:'numeric'},event.date);
  const start=achievementRange(event,today).start,end=event.kind==='week'?shift(start,6):event.date;
  const same=start.slice(0,7)===end.slice(0,7),year=start.slice(0,4)===end.slice(0,4);
  if(lang==='en')return `${format({day:'numeric',month:'long',...(year?{}:{year:'numeric'})},start)} to ${format({day:'numeric',month:'long',year:'numeric'},end)}`;
  const from=same?String(Number(start.slice(8))):format({day:'numeric',month:'long',...(year?{}:{year:'numeric'})},start);
  return `${from} ${lang==='pt'?'a':'al'} ${format({day:'numeric',month:'long',year:'numeric'},end)}`;
}

const TEXT={
  es:{fresh:'NUEVO RÉCORD',mine:'MI RÉCORD',old:'RÉCORD',goalTag:'NUEVO LOGRO',
    day:['Mi mejor día de ventas','Un día récord'],week:['Mi mejor semana','Una semana récord'],sales:['Mi día con más ventas','Un día récord'],
    month:[(m:string)=>`${m}, mi mejor mes`,(m:string)=>`${m}, un mes récord`],profit:[(m:string)=>`${m}, el mes que más gané`,(m:string)=>`${m}, récord de ganancia`],
    record:'Récord',before:(v:string)=>`Mi récord anterior era de ${v}`,more:'más que mi récord anterior',
    yearDay:'Contra hace un año',yearWeek:(y:string)=>`Contra la misma semana de ${y}`,yearMonth:(m:string,y:string)=>`Contra ${m} de ${y}`,
    salesLabel:'Ventas',sale:['venta','ventas'],sold:['vendido','vendidos'],profitOf:(v:string)=>`${v} de ganancia`,
    streak:'Racha de ventas',days:['día','días'],streakSub:'seguidos con al menos una venta',inStreak:'En la racha',bestDay:'Mejor día de la racha',
    goal:'Meta cumplida',goalSub:'desde mi primera venta',took:'Lo logré en',months:['mes','meses'],soldIn:'Vendí en',provinces:['provincia','provincias'],
    monthGoal:(m:string)=>`Cumplí mi meta de ${m}`,monthGoalSub:'de mi meta de ventas del mes',monthGoalMoney:'era mi meta de ventas del mes',reached:'Llegué el',
    growth:'Creciendo sin parar',weeks:['semana','semanas'],growthSub:'seguidas vendiendo más que la anterior',growthStat:'Crecimiento en la racha',lastWeek:'Última semana',
    footer:'Medido con Rentia',profitFooter:'Ganancia real medida con Rentia'},
  en:{fresh:'NEW RECORD',mine:'MY RECORD',old:'RECORD',goalTag:'NEW ACHIEVEMENT',
    day:['My best sales day','A record day'],week:['My best week','A record week'],sales:['My day with the most sales','A record day'],
    month:[(m:string)=>`${m}, my best month`,(m:string)=>`${m}, a record month`],profit:[(m:string)=>`${m}, my most profitable month`,(m:string)=>`${m}, a profit record`],
    record:'Record',before:(v:string)=>`My previous record was ${v}`,more:'more than my previous record',
    yearDay:'Versus a year ago',yearWeek:(y:string)=>`Versus the same week of ${y}`,yearMonth:(m:string,y:string)=>`Versus ${m} ${y}`,
    salesLabel:'Sales',sale:['sale','sales'],sold:['sold','sold'],profitOf:(v:string)=>`${v} in profit`,
    streak:'Sales streak',days:['day','days'],streakSub:'in a row with at least one sale',inStreak:'In the streak',bestDay:'Best day of the streak',
    goal:'Goal reached',goalSub:'since my first sale',took:'It took me',months:['month','months'],soldIn:'I sold in',provinces:['province','provinces'],
    monthGoal:(m:string)=>`I reached my ${m} goal`,monthGoalSub:'of my sales goal for the month',monthGoalMoney:'was my sales goal for the month',reached:'Reached on',
    growth:'Growing nonstop',weeks:['week','weeks'],growthSub:'in a row selling more than the one before',growthStat:'Growth in the streak',lastWeek:'Last week',
    footer:'Measured with Rentia',profitFooter:'Real profit measured with Rentia'},
  pt:{fresh:'NOVO RECORDE',mine:'MEU RECORDE',old:'RECORDE',goalTag:'NOVA CONQUISTA',
    day:['Meu melhor dia de vendas','Um dia recorde'],week:['Minha melhor semana','Uma semana recorde'],sales:['Meu dia com mais vendas','Um dia recorde'],
    month:[(m:string)=>`${m}, meu melhor mês`,(m:string)=>`${m}, um mês recorde`],profit:[(m:string)=>`${m}, o mês em que mais lucrei`,(m:string)=>`${m}, recorde de lucro`],
    record:'Recorde',before:(v:string)=>`Meu recorde anterior era de ${v}`,more:'a mais que meu recorde anterior',
    yearDay:'Contra um ano atrás',yearWeek:(y:string)=>`Contra a mesma semana de ${y}`,yearMonth:(m:string,y:string)=>`Contra ${m} de ${y}`,
    salesLabel:'Vendas',sale:['venda','vendas'],sold:['vendido','vendidos'],profitOf:(v:string)=>`${v} de lucro`,
    streak:'Sequência de vendas',days:['dia','dias'],streakSub:'seguidos com pelo menos uma venda',inStreak:'Na sequência',bestDay:'Melhor dia da sequência',
    goal:'Meta cumprida',goalSub:'desde a minha primeira venda',took:'Consegui em',months:['mês','meses'],soldIn:'Vendi em',provinces:['província','províncias'],
    monthGoal:(m:string)=>`Cumpri minha meta de ${m}`,monthGoalSub:'da minha meta de vendas do mês',monthGoalMoney:'era minha meta de vendas do mês',reached:'Cheguei em',
    growth:'Crescendo sem parar',weeks:['semana','semanas'],growthSub:'seguidas vendendo mais que a anterior',growthStat:'Crescimento na sequência',lastWeek:'Última semana',
    footer:'Medido com o Rentia',profitFooter:'Lucro real medido com o Rentia'},
};

const sumRange=(days:SalesDay[],start:string,end:string,key:'orders'|'revenue')=>days.reduce((total,day)=>day.date>=start&&day.date<=end?total+day[key]:total,0);

export function achievementShare(event:AchievementEvent,days:SalesDay[],today:string,money:(value:number)=>string,extras:ShareExtras={},lang:ShareLang='es'):ShareContent {
  const x=TEXT[lang],locale=LOCALE[lang];
  const n=(value:number)=>value.toLocaleString(locale);
  const pct=(value:number)=>`${value>=0?'+':'−'}${n(Math.abs(Math.round(value)))}${lang==='en'?'%':' %'}`;
  const plural=(value:number,words:string[])=>`${n(value)} ${value===1?words[0]:words[1]}`;
  const capital=(text:string)=>text.charAt(0).toLocaleUpperCase(locale)+text.slice(1);
  const dayMonth=(date:string)=>new Intl.DateTimeFormat(locale,{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(time(date)));
  const monthName=(month:string)=>new Intl.DateTimeFormat(locale,{month:'long',timeZone:'UTC'}).format(new Date(time(`${month}-01`)));

  const stats:ShareStat[]=[],{start,end}=achievementRange(event,today);
  // Un récord que ya se superó no se comparte como «mi mejor…».
  const which=event.superseded?1:0;
  let tag=event.superseded?x.old:time(today)-time(end)>30*DAY?x.mine:x.fresh,title='',value='',privateValue='',subtitle='',privateSubtitle='';
  let product:NonNullable<ShareContent['achievement']>['product']=null;
  const both=(label:string,text:string)=>stats.push({label,value:text,privateValue:text});

  if(event.kind==='day'||event.kind==='week'||event.kind==='month'||event.kind==='profit'||event.kind==='sales'){
    const month=capital(monthName(event.date.slice(0,7)));
    title=event.kind==='month'||event.kind==='profit'?x[event.kind][which](month):x[event.kind][which];
    const growth=event.previous?(event.value-event.previous)/event.previous*100:null;
    if(event.kind==='sales'){value=privateValue=plural(event.value,x.sale);subtitle=privateSubtitle=event.previous?x.before(n(event.previous)):'';}
    else {
      value=money(event.value);subtitle=event.previous?x.before(money(event.previous)):'';
      // Sin montos y sin marca anterior no hay porcentaje: se dice que es récord, nunca la plata.
      privateValue=growth!==null?pct(growth):x.record;privateSubtitle=growth!==null?x.more:'';
    }
    // Contra el mismo período del año anterior (52 semanas antes, así cae el mismo día de la semana). La ganancia no se compara así.
    const monthly=event.kind==='month',lastStart=monthly?`${Number(start.slice(0,4))-1}${start.slice(4)}`:shift(start,-364);
    const lastEnd=monthly?(end===lastDay(end.slice(0,7))?lastDay(lastStart.slice(0,7)):`${Number(end.slice(0,4))-1}${end.slice(4)}`):shift(end,-364);
    const lastYear=event.kind==='profit'||event.kind==='sales'?0:sumRange(days,lastStart,lastEnd,'revenue');
    if(lastYear>0){
      const year=lastStart.slice(0,4);
      both(event.kind==='day'?x.yearDay:event.kind==='week'?x.yearWeek(year):x.yearMonth(monthName(lastStart.slice(0,7)),year),pct((sumRange(days,start,end,'revenue')-lastYear)/lastYear*100));
    }
    else if(event.kind!=='sales')both(x.salesLabel,plural(sumRange(days,start,end,'orders'),x.sale));
    if(extras.product)product={name:extras.product.name,image:extras.product.image,detail:`${plural(extras.product.units,x.sold)} · ${x.profitOf(money(extras.product.profit))}`,privateDetail:plural(extras.product.units,x.sold)};
  }
  else if(event.kind==='streak'){
    title=x.streak;value=privateValue=plural(event.value,x.days);subtitle=privateSubtitle=x.streakSub;
    both(x.inStreak,plural(sumRange(days,start,event.date,'orders'),x.sale));
    const best=days.filter(day=>day.date>=start&&day.date<=event.date).reduce<SalesDay|null>((a,b)=>!a||b.revenue>a.revenue?b:a,null);
    if(best)stats.push({label:x.bestDay,value:money(best.revenue),privateValue:capital(dayMonth(best.date))});
  }
  else if(event.kind==='orders'){
    tag=x.goalTag;title=x.goal;value=privateValue=plural(event.value,x.sale);subtitle=privateSubtitle=x.goalSub;
    const first=days.find(day=>day.orders>0)?.date;
    if(first){
      const elapsed=Math.max(1,Math.round((time(event.date)-time(first))/DAY)),months=Math.round(elapsed/30.44);
      both(x.took,months>=2?plural(months,x.months):plural(elapsed,x.days));
    }
    if(extras.provinces&&extras.provinces>1)both(x.soldIn,plural(extras.provinces,x.provinces));
  }
  else if(event.kind==='goal'){
    tag=x.goalTag;title=x.monthGoal(monthName(event.date.slice(0,7)));
    value=money(event.value);subtitle=x.monthGoalMoney;privateValue=lang==='en'?'100%':'100 %';privateSubtitle=x.monthGoalSub;
    both(x.reached,dayMonth(event.date));
    both(x.salesLabel,plural(sumRange(days,start,end,'orders'),x.sale));
  }
  else {
    title=x.growth;value=privateValue=plural(event.value,x.weeks);subtitle=privateSubtitle=x.growthSub;
    // event.date es el domingo de la última semana de la racha.
    const lastMonday=mondayOf(event.date),baseMonday=shift(lastMonday,-7*event.value);
    const last=sumRange(days,lastMonday,event.date,'revenue'),base=sumRange(days,baseMonday,shift(baseMonday,6),'revenue');
    if(base>0)both(x.growthStat,pct((last-base)/base*100));
    both(x.lastWeek,plural(sumRange(days,lastMonday,event.date,'orders'),x.sale));
  }

  return {eyebrow:tag,title,value,privateValue,period:capital(achievementPeriod(event,today,lang)),stats:stats.slice(0,product?1:2),image:product?.image||null,footer:event.kind==='profit'?x.profitFooter:x.footer,lang,achievement:{tag,subtitle,privateSubtitle,product}};
}
