'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarRange, Coins, Flame, Flag, Share2, ShoppingBag, Sun, Target, TrendingUp, Trophy, type LucideIcon } from 'lucide-react';
import { Mascot, useSalesRecords } from './mascot';
import ShareDialog, { type ShareContent } from './share-card';
import { buildAchievementShare } from './achievement-share';
import { achievementHistory, type AchievementEvent, type AchievementKind, type RecordKind } from '../../lib/achievement-history';
import { ACHIEVEMENT_COPY, achievementLine, achievementValue, plural } from '../../lib/achievement-text';
import { achievementPeriod, type ShareLang } from '../../lib/share-achievement';
import { monthRange, recentMonths } from '../../lib/income-statement';
import { todayInArgentina } from '../../lib/mascot';
import '../../app/panel/area-logros.css';

const LOCALE:Record<ShareLang,string>={es:'es-AR',en:'en-US',pt:'pt-BR'};
const ICONS:Record<AchievementKind,LucideIcon>={day:Sun,sales:ShoppingBag,week:CalendarRange,month:Trophy,profit:Coins,orders:Target,goal:Flag,streak:Flame,growth:TrendingUp};
const RECORDS:RecordKind[]=['month','profit','week','day','sales','streak'];
const capital=(text:string)=>text.charAt(0).toUpperCase()+text.slice(1);

type MonthResult={month:string;profit:number;gaps:number;taxes:boolean};
type Payload={metrics:{profit:number};quality?:{totalOrders:number;completeOrders:number;taxesUnconfirmed?:boolean}};

// La ganancia de cada mes terminado con ventas, con la misma cuenta que el Estado de resultados. De a cuatro pedidos por vez.
async function monthProfits(months:string[],today:string):Promise<MonthResult[]> {
  const out:MonthResult[]=[],queue=[...months];
  await Promise.all(Array.from({length:4},async()=>{
    for(let month=queue.shift();month;month=queue.shift()){
      const {start,end}=monthRange(month,today),response=await fetch(`/api/dashboard?start=${start}&end=${end}`,{cache:'no-store'});
      if(!response.ok)throw new Error('month_failed');
      const {metrics,quality}=await response.json() as Payload;
      out.push({month,profit:Number(metrics.profit)||0,gaps:quality?Math.max(0,quality.totalOrders-quality.completeOrders):0,taxes:Boolean(quality?.taxesUnconfirmed)});
    }
  }));
  return out;
}

export default function AchievementsPage({storeName,money,language,canManage,onNavigate}:{storeName:string;money:(value:number)=>string;language:string;canManage:boolean;onNavigate:(section:string)=>void}) {
  const source=useSalesRecords('',true);
  const lang=(language in ACHIEVEMENT_COPY?language:'es') as ShareLang,copy=ACHIEVEMENT_COPY[lang],locale=LOCALE[lang];
  const [today,setToday]=useState<string|null>(null);
  const [profits,setProfits]=useState<MonthResult[]|'failed'|null>(null);
  const [share,setShare]=useState<ShareContent|null>(null);
  const [preparing,setPreparing]=useState<string|null>(null);
  const [all,setAll]=useState(false);
  useEffect(()=>{queueMicrotask(()=>setToday(todayInArgentina()));},[]);
  useEffect(()=>{
    if(!source||!today)return;
    const sold=new Set(source.days.filter(day=>day.revenue>0).map(day=>day.date.slice(0,7)));
    let alive=true;
    monthProfits(recentMonths(today.slice(0,7),13).slice(1).filter(month=>sold.has(month)),today).then(list=>{if(alive)setProfits(list);}).catch(()=>{if(alive)setProfits('failed');});
    return ()=>{alive=false;};
  },[source,today]);
  const data=useMemo(()=>source&&today?achievementHistory(source.days,today,{goals:source.goals,profits:Array.isArray(profits)?profits:[]}):null,[source,today,profits]);

  const head=<div className="p-head"><div><div className="p-eyebrow">{copy.eyebrow}</div><h1>{copy.title} <em>{copy.titleEm}</em></h1><p>{copy.lead}</p></div></div>;
  if(!source||!today||!data)return <div translate="no">{head}<div className="p-card p-empty">{copy.loading}</div></div>;
  if(!data.firstSale)return <div translate="no">{head}<div className="p-card p-lo-none"><Mascot pose="saluda" size={84}/><p>{copy.none}</p></div></div>;

  const n=(value:number)=>value.toLocaleString(locale);
  const monthName=(month:string)=>new Intl.DateTimeFormat(locale,{month:'long',timeZone:'UTC'}).format(new Date(`${month}-15T00:00:00Z`));
  const monthYear=(month:string)=>new Intl.DateTimeFormat(locale,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${month}-15T00:00:00Z`));
  // La imagen trae datos extra (producto estrella, provincias) que se piden al tocar Compartir.
  const shareEvent=async(event:AchievementEvent)=>{setPreparing(event.id);try{setShare(await buildAchievementShare(event,source.days,today,money,lang));}finally{setPreparing(null);}};
  const shareButton=(event:AchievementEvent)=><button type="button" className="p-btn p-small p-lo-share" onClick={()=>void shareEvent(event)} disabled={preparing!==null} title={copy.share} aria-label={copy.share}>{preparing===event.id?'…':<Share2 className="p-i" aria-hidden="true"/>}</button>;

  const best=data.records.profit,bestMonth=Array.isArray(profits)?profits.find(item=>item.month===best?.id.slice(7)):undefined;
  const card=(kind:RecordKind)=>{
    const event=data.records[kind],Icon=ICONS[kind];
    if(!event&&kind!=='profit')return null;
    const note=kind!=='profit'?event?.ongoing?copy.ongoing:null:profits===null?null:bestMonth?.gaps?bestMonth.gaps===1?copy.profitGapOne:copy.profitGap(n(bestMonth.gaps)):bestMonth?.taxes?copy.profitTax:event?copy.profitNote:null;
    return <div key={kind} className={`p-card p-lo-record p-lo-${kind}`}>
      <header><span className="p-lo-icon"><Icon className="p-i" aria-hidden="true"/></span><small>{copy.kinds[kind]}</small>{event&&shareButton(event)}</header>
      {event?<><b className="p-mono">{achievementValue(event,lang,money)}</b><span>{capital(achievementPeriod(event,today,lang))}</span></>
        :<p>{profits===null?copy.profitLoading:profits==='failed'?copy.profitFail:copy.profitNone}</p>}
      {note&&<em>{note}</em>}
    </div>;
  };

  const step=(key:string,Icon:LucideIcon,title:string,detail:string,progress:number|null,action?:React.ReactNode)=><li key={key}>
    <span className="p-lo-icon"><Icon className="p-i" aria-hidden="true"/></span>
    <div><b>{title}</b><small>{detail}</small>{progress!==null&&<div className="p-lo-bar" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress*100)}><i style={{width:`${Math.round(progress*100)}%`}}/></div>}</div>{action}
  </li>;
  const race=data.monthRace,streak=data.streakNow,month=today.slice(0,7),goal=source.goals.find(item=>item.month===month&&item.active),next=data.next;
  const pace=!next?.days||next.days>730?'':` ${next.days===1?copy.soon:next.days<=60?copy.inDays(n(next.days)):copy.inMonths(n(Math.round(next.days/30.44)))}`;
  const old=data.events.filter(event=>event.superseded).length;
  const groups=new Map<string,AchievementEvent[]>();
  for(const event of data.events)if(all||!event.superseded){const key=event.date.slice(0,7);groups.set(key,[...(groups.get(key)||[]),event]);}

  return <div className="p-lo" translate="no">
    {head}
    <div className="p-lo-top">
      <div className="p-card p-lo-hero p-reveal"><Mascot pose="festeja" size={104}/><div><b className="p-mono">{n(data.totalOrders)}</b><span>{copy.total}</span><small>{copy.since(monthYear(data.firstSale.slice(0,7)))}</small></div></div>
      <div className="p-card p-lo-next p-reveal"><h3>{copy.next}</h3><ul>
        {race&&step('race',Trophy,race.beaten?copy.raceDone(capital(monthName(race.month))):copy.raceTitle(monthName(race.month)),race.beaten?copy.raceWon(money(race.current),monthYear(race.bestMonth)):copy.race(money(race.current),money(race.remaining),monthYear(race.bestMonth)),race.progress)}
        {goal?step('goal',Flag,copy.goalTitle(monthName(month),money(goal.amount)),goal.reachedOn?copy.goalDone:copy.goal(money(goal.revenue),money(Math.max(0,goal.amount-goal.revenue))),Math.min(1,goal.revenue/goal.amount))
          :step('goal',Flag,copy.goalNone(monthName(month)),copy.goalNoneHint,null,canManage?<button type="button" className="p-btn p-small" onClick={()=>onNavigate('resumen')}>{copy.goalSet}</button>:undefined)}
        {next?step('sales',Target,copy.salesTitle(n(next.goal)),`${next.remaining===1?copy.salesLeftOne:copy.salesLeft(n(next.remaining))}${pace}`,next.progress):step('sales',Target,copy.salesAll,'',1)}
        {streak&&(streak.days>0?step('streak',Flame,streak.days===1?copy.streakOne:copy.streakTitle(plural(streak.days,copy.day,lang)),streak.days>=streak.best?copy.streakBest:copy.streak(plural(streak.best,copy.day,lang)),streak.days/streak.best):streak.best>1?step('streak',Flame,copy.streakNone,copy.streak(plural(streak.best,copy.day,lang)),0):null)}
      </ul></div>
    </div>
    <h2 className="p-lo-title">{copy.records}</h2>
    <div className="p-lo-records">{RECORDS.map(card)}</div>
    {data.events.length>0&&<>
      <div className="p-lo-title p-lo-historyHead"><h2>{copy.history}</h2>{old>0&&<button type="button" className="p-btn p-small" aria-expanded={all} onClick={()=>setAll(value=>!value)}>{all?copy.hideOld:old===1?copy.showOldOne:copy.showOld(n(old))}</button>}</div>
      {[...groups.entries()].map(([key,events])=><section key={key} className="p-lo-month">
        <h3>{capital(monthYear(key))}</h3>
        <ul>{events.map(event=>{const Icon=ICONS[event.kind],text=achievementLine(event,today,lang,money);return <li key={event.id} className={event.superseded?'is-old':''}>
          <span className="p-lo-icon"><Icon className="p-i" aria-hidden="true"/></span>
          <div><b>{text.title}{event.superseded&&<span className="p-chip p-n">{copy.superseded}</span>}{event.ongoing&&<span className="p-chip p-g">{copy.ongoing}</span>}</b><small>{capital(achievementPeriod(event,today,lang))}</small>{text.detail&&<small>{text.detail}</small>}</div>
          <b className="p-mono">{achievementValue(event,lang,money)}</b>
          {shareButton(event)}
        </li>;})}</ul>
      </section>)}
    </>}
    {share&&<ShareDialog content={share} storeName={storeName} onClose={()=>setShare(null)}/>}
  </div>;
}
