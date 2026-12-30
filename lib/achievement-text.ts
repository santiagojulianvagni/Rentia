// Textos de «Mis logros» en los tres idiomas del panel.
import type { AchievementEvent, RecordKind } from './achievement-history';
import { achievementPeriod, type ShareLang } from './share-achievement';

const LOCALE:Record<ShareLang,string>={es:'es-AR',en:'en-US',pt:'pt-BR'};
type Words=[string,string];

export const ACHIEVEMENT_COPY={
  es:{eyebrow:'TU CUENTA',title:'Mis',titleEm:'logros',lead:'Los récords de tu tienda y lo que te falta para el próximo.',loading:'Buscando tus logros…',none:'Todavía no hay logros. Aparecen con tus primeras ventas.',
    records:'Tus récords de hoy',next:'Lo próximo',history:'Tu historia',share:'Compartir',
    kinds:{day:'Mejor día',week:'Mejor semana',month:'Mejor mes',profit:'El mes que más ganaste',sales:'Día con más ventas',streak:'Racha más larga'},
    sale:['venta','ventas'] as Words,day:['día','días'] as Words,week:['semana','semanas'] as Words,since:(m:string)=>`Desde ${m}`,total:'Ventas en total',
    ongoing:'Sigue en curso',superseded:'Superado',showOld:(n:string)=>`Ver los ${n} que ya superaste`,showOldOne:'Ver el que ya superaste',hideOld:'Ocultar los superados',
    profitNote:'De los últimos 12 meses, sin contar el mes en curso.',profitLoading:'Calculando…',profitNone:'Todavía no hay un mes terminado con ganancia.',profitFail:'No pudimos calcularlo. Probá de nuevo más tarde.',profitGap:(n:string)=>`En ese mes hay ${n} ventas con costos sin cargar: puede ser menos.`,profitGapOne:'En ese mes hay una venta con costos sin cargar: puede ser menos.',profitTax:'Falta confirmar tus impuestos: puede ser menos.',
    raceTitle:(m:string)=>`Que ${m} sea tu mejor mes`,raceDone:(m:string)=>`${m} ya es tu mejor mes`,race:(now:string,left:string,best:string)=>`Llevás ${now}. Te faltan ${left} para superar a ${best}.`,raceWon:(now:string,best:string)=>`Llevás ${now}. Superaste a ${best}.`,
    goalTitle:(m:string,v:string)=>`Tu meta de ${m}: ${v}`,goal:(now:string,left:string)=>`Llevás ${now}. Te faltan ${left}.`,goalDone:'¡Meta cumplida! Ya quedó en tu historia.',goalNone:(m:string)=>`Todavía no pusiste una meta para ${m}`,goalNoneHint:'Si la cumplís, queda como logro.',goalSet:'Ponerla en el Dashboard',
    salesTitle:(n:string)=>`Llegar a las ${n} ventas`,salesLeft:(n:string)=>`Te faltan ${n}.`,salesLeftOne:'Te falta una.',inDays:(n:string)=>`A este ritmo, en unos ${n} días.`,soon:'A este ritmo, en un día.',inMonths:(n:string)=>`A este ritmo, en unos ${n} meses.`,salesAll:'Llegaste a todas las metas de ventas. ¡Impresionante!',
    streakOne:'Un día con ventas',streakTitle:(n:string)=>`${n} seguidos vendiendo`,streakNone:'Hoy no hay una racha en curso',streak:(best:string)=>`Tu récord es de ${best}.`,streakBest:'¡Es tu racha más larga!',
    beat:(v:string,when:string)=>`Superó ${v} ${/^\d/.test(when)?'del':'de'} ${when}`,
    titles:{day:'Mejor día de ventas',week:'Mejor semana',month:'Mejor mes',profit:'Más ganancia en un mes',sales:'Más ventas en un día'},
    orders:(n:string)=>`Llegaste a las ${n} ventas`,ordersDetail:'Contando todas las ventas cobradas',goalEvent:'Cumpliste tu meta del mes',goalDetail:(when:string)=>`Llegaste el ${when}`,
    streakEvent:(n:string)=>`${n} seguidos vendiendo`,streakDetail:'Al menos una venta todos los días',growth:(n:string)=>`${n} seguidas creciendo`,growthDetail:'Cada semana vendiste más que la anterior'},
  en:{eyebrow:'YOUR ACCOUNT',title:'My',titleEm:'achievements',lead:'Your store’s records and what’s left for the next one.',loading:'Looking for your achievements…',none:'No achievements yet. They show up with your first sales.',
    records:'Your records today',next:'Coming up',history:'Your story',share:'Share',
    kinds:{day:'Best day',week:'Best week',month:'Best month',profit:'Your most profitable month',sales:'Day with the most sales',streak:'Longest streak'},
    sale:['sale','sales'] as Words,day:['day','days'] as Words,week:['week','weeks'] as Words,since:(m:string)=>`Since ${m}`,total:'Total sales',
    ongoing:'Still going',superseded:'Beaten',showOld:(n:string)=>`See the ${n} you already beat`,showOldOne:'See the one you already beat',hideOld:'Hide beaten ones',
    profitNote:'From the last 12 months, not counting the current one.',profitLoading:'Calculating…',profitNone:'There isn’t a finished month with profit yet.',profitFail:'We couldn’t calculate it. Try again later.',profitGap:(n:string)=>`${n} sales in that month are missing costs: it could be less.`,profitGapOne:'One sale in that month is missing costs: it could be less.',profitTax:'Your taxes still need confirming: it could be less.',
    raceTitle:(m:string)=>`Make ${m} your best month`,raceDone:(m:string)=>`${m} is already your best month`,race:(now:string,left:string,best:string)=>`You have ${now}. ${left} left to beat ${best}.`,raceWon:(now:string,best:string)=>`You have ${now}. You beat ${best}.`,
    goalTitle:(m:string,v:string)=>`Your ${m} goal: ${v}`,goal:(now:string,left:string)=>`You have ${now}. ${left} left.`,goalDone:'Goal reached! It’s already in your story.',goalNone:(m:string)=>`You haven’t set a goal for ${m} yet`,goalNoneHint:'If you reach it, it counts as an achievement.',goalSet:'Set it on the Dashboard',
    salesTitle:(n:string)=>`Reach ${n} sales`,salesLeft:(n:string)=>`${n} left.`,salesLeftOne:'One left.',inDays:(n:string)=>`At this pace, in about ${n} days.`,soon:'At this pace, in one day.',inMonths:(n:string)=>`At this pace, in about ${n} months.`,salesAll:'You reached every sales goal. Impressive!',
    streakOne:'One day with sales',streakTitle:(n:string)=>`${n} in a row with sales`,streakNone:'No streak going today',streak:(best:string)=>`Your record is ${best}.`,streakBest:'It’s your longest streak!',
    beat:(v:string,when:string)=>`Beat ${v} from ${when}`,
    titles:{day:'Best sales day',week:'Best week',month:'Best month',profit:'Most profit in a month',sales:'Most sales in a day'},
    orders:(n:string)=>`You reached ${n} sales`,ordersDetail:'Counting every paid sale',goalEvent:'You reached your monthly goal',goalDetail:(when:string)=>`Reached on ${when}`,
    streakEvent:(n:string)=>`${n} in a row with sales`,streakDetail:'At least one sale every day',growth:(n:string)=>`${n} in a row growing`,growthDetail:'Each week you sold more than the one before'},
  pt:{eyebrow:'SUA CONTA',title:'Minhas',titleEm:'conquistas',lead:'Os recordes da sua loja e o que falta para o próximo.',loading:'Buscando suas conquistas…',none:'Ainda não há conquistas. Elas aparecem com suas primeiras vendas.',
    records:'Seus recordes de hoje',next:'O próximo',history:'Sua história',share:'Compartilhar',
    kinds:{day:'Melhor dia',week:'Melhor semana',month:'Melhor mês',profit:'O mês em que você mais lucrou',sales:'Dia com mais vendas',streak:'Maior sequência'},
    sale:['venda','vendas'] as Words,day:['dia','dias'] as Words,week:['semana','semanas'] as Words,since:(m:string)=>`Desde ${m}`,total:'Vendas no total',
    ongoing:'Ainda em curso',superseded:'Superado',showOld:(n:string)=>`Ver os ${n} que você já superou`,showOldOne:'Ver o que você já superou',hideOld:'Ocultar os superados',
    profitNote:'Dos últimos 12 meses, sem contar o mês em curso.',profitLoading:'Calculando…',profitNone:'Ainda não há um mês encerrado com lucro.',profitFail:'Não conseguimos calcular. Tente de novo mais tarde.',profitGap:(n:string)=>`Nesse mês há ${n} vendas sem custos cadastrados: pode ser menos.`,profitGapOne:'Nesse mês há uma venda sem custos cadastrados: pode ser menos.',profitTax:'Falta confirmar seus impostos: pode ser menos.',
    raceTitle:(m:string)=>`Fazer de ${m} seu melhor mês`,raceDone:(m:string)=>`${m} já é seu melhor mês`,race:(now:string,left:string,best:string)=>`Você tem ${now}. Faltam ${left} para superar ${best}.`,raceWon:(now:string,best:string)=>`Você tem ${now}. Superou ${best}.`,
    goalTitle:(m:string,v:string)=>`Sua meta de ${m}: ${v}`,goal:(now:string,left:string)=>`Você tem ${now}. Faltam ${left}.`,goalDone:'Meta cumprida! Já está na sua história.',goalNone:(m:string)=>`Você ainda não definiu uma meta para ${m}`,goalNoneHint:'Se cumprir, ela vira uma conquista.',goalSet:'Definir no Dashboard',
    salesTitle:(n:string)=>`Chegar a ${n} vendas`,salesLeft:(n:string)=>`Faltam ${n}.`,salesLeftOne:'Falta uma.',inDays:(n:string)=>`Nesse ritmo, em uns ${n} dias.`,soon:'Nesse ritmo, em um dia.',inMonths:(n:string)=>`Nesse ritmo, em uns ${n} meses.`,salesAll:'Você alcançou todas as metas de vendas. Impressionante!',
    streakOne:'Um dia com vendas',streakTitle:(n:string)=>`${n} seguidos vendendo`,streakNone:'Hoje não há uma sequência em curso',streak:(best:string)=>`Seu recorde é de ${best}.`,streakBest:'É a sua maior sequência!',
    beat:(v:string,when:string)=>`Superou ${v} de ${when}`,
    titles:{day:'Melhor dia de vendas',week:'Melhor semana',month:'Melhor mês',profit:'Mais lucro em um mês',sales:'Mais vendas em um dia'},
    orders:(n:string)=>`Você chegou a ${n} vendas`,ordersDetail:'Contando todas as vendas pagas',goalEvent:'Você cumpriu sua meta do mês',goalDetail:(when:string)=>`Chegou em ${when}`,
    streakEvent:(n:string)=>`${n} seguidos vendendo`,streakDetail:'Pelo menos uma venda por dia',growth:(n:string)=>`${n} seguidas crescendo`,growthDetail:'Cada semana você vendeu mais que na anterior'},
};
export type AchievementCopy=typeof ACHIEVEMENT_COPY.es;

export const plural=(value:number,words:Words,lang:ShareLang)=>`${value.toLocaleString(LOCALE[lang])} ${value===1?words[0]:words[1]}`;

// El número de un logro: plata, ventas, días o semanas.
export function achievementValue(event:Pick<AchievementEvent,'kind'|'value'>,lang:ShareLang,money:(value:number)=>string) {
  const copy=ACHIEVEMENT_COPY[lang];
  if(event.kind==='sales'||event.kind==='orders')return plural(event.value,copy.sale,lang);
  if(event.kind==='streak')return plural(event.value,copy.day,lang);
  if(event.kind==='growth')return plural(event.value,copy.week,lang);
  return money(event.value);
}

// El período de la marca anterior, con las mismas palabras que la nueva.
const previousPeriod=(event:AchievementEvent,today:string,lang:ShareLang)=>achievementPeriod({kind:event.kind,date:event.previousDate!.length===7?`${event.previousDate}-01`:event.previousDate!},today,lang);

export function achievementLine(event:AchievementEvent,today:string,lang:ShareLang,money:(value:number)=>string):{title:string;detail:string} {
  const copy=ACHIEVEMENT_COPY[lang],n=event.value.toLocaleString(LOCALE[lang]);
  switch(event.kind){
    case 'orders':return {title:copy.orders(n),detail:copy.ordersDetail};
    case 'goal':return {title:copy.goalEvent,detail:copy.goalDetail(new Intl.DateTimeFormat(LOCALE[lang],{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${event.date}T00:00:00Z`)))};
    case 'streak':return {title:copy.streakEvent(plural(event.value,copy.day,lang)),detail:copy.streakDetail};
    case 'growth':return {title:copy.growth(plural(event.value,copy.week,lang)),detail:copy.growthDetail};
    default:return {title:copy.titles[event.kind as Exclude<RecordKind,'streak'>],detail:event.previous===null?'':copy.beat(achievementValue({kind:event.kind,value:event.previous},lang,money),previousPeriod(event,today,lang))};
  }
}
