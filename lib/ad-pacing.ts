// Ritmo de gasto publicitario: cuánto se gastó hoy, ayer y en promedio por día, contra el
// presupuesto diario activo, y avisos simples para la "lectura rápida" de Publicidad.
// Puro y sin red: recibe el gasto por campaña y día que ya guarda Rentia.

export type CampaignDaySpend={campaign:string;date:string;spend:number};
export type PacingCampaign={id:string;name:string;active:boolean;dailyBudget:number;spend:number;roas:number|null;streak?:number};

// Presupuesto diario de una campaña: el suyo o, si lo tiene en los conjuntos, la suma de los activos.
export const campaignDailyBudget=(row:{daily_budget?:unknown;adset_daily_budget?:unknown})=>Number(row.daily_budget||0)>0?Number(row.daily_budget):Number(row.adset_daily_budget||0);
export const campaignIsActive=(row:{effective_status?:unknown;status?:unknown})=>String(row.effective_status||row.status||'').toUpperCase()==='ACTIVE';

// Día de hoy (YYYY-MM-DD) en la zona horaria de la cuenta publicitaria, que es la que usa Meta para sus días.
export function dayInZone(timeZone:string|null|undefined,now=new Date()) {
  try {return new Intl.DateTimeFormat('en-CA',{timeZone:timeZone||'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
  catch {return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
}
export type PacingNote={tone:'positive'|'warning'|'negative';campaign?:string;text:string};

const DAY=86400000;
export function shiftDay(day:string,delta:number) {
  return new Date(Date.parse(`${day}T00:00:00Z`)+delta*DAY).toISOString().slice(0,10);
}
const round=(value:number)=>Math.round(value*100)/100;

// today: día actual en la zona de la cuenta (YYYY-MM-DD). window: días completos para el promedio.
// activeIds: campañas activas hoy. El uso del presupuesto compara su gasto de los últimos días
// (recent) contra su presupuesto: el gasto de campañas ya pausadas no cuenta. La proyección del mes
// también usa los últimos días, que reflejan el ritmo de hoy mejor que el promedio de 30.
export function spendPacing({rows,today,activeBudget,window=30,activeIds,recent=7}:{rows:CampaignDaySpend[];today:string;activeBudget:number;window?:number;activeIds?:string[];recent?:number}) {
  const byDate=new Map<string,number>();
  for (const row of rows) byDate.set(row.date,(byDate.get(row.date)||0)+Math.max(0,Number(row.spend)||0));
  const yesterday=shiftDay(today,-1);
  const dates=[...byDate.keys()].filter(day=>day<today).sort();
  // El promedio arranca en el primer día con datos (una cuenta nueva no promedia días sin publicidad previa).
  const first=dates[0];
  const start=first?(first>shiftDay(today,-window)?first:shiftDay(today,-window)):null;
  const days:number[]=[];
  if (start) for (let day=start;day<=yesterday;day=shiftDay(day,1)) days.push(byDate.get(day)||0);
  const average=days.length?days.reduce((a,b)=>a+b,0)/days.length:0;
  const todaySpend=byDate.get(today)||0,yesterdaySpend=byDate.get(yesterday)||0;
  const month=today.slice(0,7),dayOfMonth=Number(today.slice(8,10));
  const daysInMonth=new Date(Date.UTC(Number(today.slice(0,4)),Number(today.slice(5,7)),0)).getUTCDate();
  let beforeToday=0;
  for (const [day,spend] of byDate) if (day.startsWith(month)&&day<today) beforeToday+=spend;
  // Últimos días completos (hasta `recent`, sin pasar del primer día con datos).
  const recentDays=Math.min(recent,days.length),recentStart=shiftDay(today,-recentDays);
  const recentAverage=recentDays?days.slice(-recentDays).reduce((a,b)=>a+b,0)/recentDays:0;
  const active=activeIds?new Set(activeIds):null;
  let activeSpend=0;
  if (active) for (const row of rows) if (active.has(row.campaign)&&row.date>=recentStart&&row.date<today) activeSpend+=Math.max(0,Number(row.spend)||0);
  const activeAverage=active?(recentDays?activeSpend/recentDays:0):recentAverage;
  return {
    today:round(todaySpend),
    yesterday:round(yesterdaySpend),
    average:round(average),
    min:days.length?round(Math.min(...days)):0,
    max:days.length?round(Math.max(...days)):0,
    days:days.length,
    vsAverage:average>0?yesterdaySpend/average-1:null,
    activeBudget:round(activeBudget),
    recentDays,
    recentAverage:round(recentAverage),
    budgetUse:activeBudget>0&&recentDays?activeAverage/activeBudget:null,
    monthToDate:round(beforeToday+todaySpend),
    // El resto del mes al ritmo de los últimos días, contando hoy como un día así si todavía va por debajo.
    projection:days.length?round(beforeToday+Math.max(todaySpend,recentAverage)+recentAverage*(daysInMonth-dayOfMonth)):null,
  };
}

// Gasto total por día, del día "window" para atrás hasta hoy, con ceros en los días sin gasto: para el gráfico.
export function dailySeries(rows:CampaignDaySpend[],today:string,window=30) {
  const byDate=new Map<string,number>();
  for (const row of rows) byDate.set(row.date,(byDate.get(row.date)||0)+Math.max(0,Number(row.spend)||0));
  const out:Array<{date:string;spend:number}>=[];
  for (let day=shiftDay(today,-window);day<=today;day=shiftDay(day,1)) out.push({date:day,spend:round(byDate.get(day)||0)});
  return out;
}

// Gasto promedio por día de cada campaña en los mismos días completos que usa spendPacing (days).
export function campaignAverages(rows:CampaignDaySpend[],today:string,days:number) {
  const out:Record<string,number>={};
  if (!(days>0)) return out;
  const start=shiftDay(today,-days);
  for (const row of rows) if (row.date>=start&&row.date<today) out[row.campaign]=(out[row.campaign]||0)+Math.max(0,Number(row.spend)||0);
  for (const key of Object.keys(out)) out[key]=round(out[key]/days);
  return out;
}

// Días seguidos (terminando ayer) en que una campaña gastó más de 10 % por encima de su presupuesto diario.
export function overBudgetStreak(rows:CampaignDaySpend[],campaign:string,dailyBudget:number,today:string) {
  if (!(dailyBudget>0)) return 0;
  const spend=new Map(rows.filter(row=>row.campaign===campaign).map(row=>[row.date,Number(row.spend)||0]));
  let streak=0;
  for (let day=shiftDay(today,-1);(spend.get(day)||0)>dailyBudget*1.1;day=shiftDay(day,-1)) streak++;
  return streak;
}

// La racha puede venir ya calculada en cada campaña (el servidor la manda así para no enviar el gasto
// día por día al navegador); si no, se calcula con rows.
export function pacingNotes({pace,campaigns,rows=[],today,breakEvenRoas,platform='Meta'}:{pace:Pick<ReturnType<typeof spendPacing>,'budgetUse'>;campaigns:PacingCampaign[];rows?:CampaignDaySpend[];today:string;breakEvenRoas:number|null;platform?:string}) {
  const notes:PacingNote[]=[];
  if (pace.budgetUse!==null) {
    const use=Math.round(pace.budgetUse*100);
    if (use<85) notes.push({tone:'warning',text:`Tus campañas activas vienen gastando ${use}% de su presupuesto diario: ${platform} no llega a gastar todo lo que tenés asignado.`});
    else if (use<=110) notes.push({tone:'positive',text:`Tus campañas activas vienen gastando ${use}% de su presupuesto diario: el gasto va al ritmo que configuraste.`});
    else notes.push({tone:'warning',text:`Tus campañas activas vienen gastando ${use}% de su presupuesto diario: ${platform} puede pasarse algunos días para compensar los flojos.`});
  }
  for (const campaign of campaigns.filter(row=>row.active)) {
    const streak=campaign.streak??overBudgetStreak(rows,campaign.id,campaign.dailyBudget,today);
    if (streak>=3) notes.push({tone:'warning',campaign:campaign.name,text:`gastó ${streak} días seguidos más que su presupuesto diario.`});
  }
  if (breakEvenRoas&&breakEvenRoas>0) {
    const losing=campaigns.filter(row=>row.active&&row.spend>0&&row.roas!==null&&row.roas<breakEvenRoas).sort((a,b)=>b.spend-a.spend);
    for (const campaign of losing.slice(0,2)) notes.push({tone:'negative',campaign:campaign.name,text:`está activa y pierde plata: ROAS ${campaign.roas!.toFixed(2).replace('.',',')}x con equilibrio en ${breakEvenRoas.toFixed(2).replace('.',',')}x.`});
  }
  return notes.slice(0,4);
}
