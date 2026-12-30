'use client';

import { useContext, useEffect, useRef, useState } from 'react';
import { Share2, X } from 'lucide-react';
import { MASCOT_ART, type MascotPose } from './mascot-art';
import { dailyGreeting, liveRecords, recordText, todayInArgentina, type Greeting, type Lang, type LiveRecord, type Piece, type SalesDay } from '../../lib/mascot';
import type { ShareContent } from './share-card';
import { buildAchievementShare } from './achievement-share';
import type { GoalReached } from '../../lib/achievement-history';
import { PanelDemoContext } from './demo-mode';

// El dibujo es fijo y propio (no viene de datos de nadie), por eso se puede insertar tal cual.
// Con label, los lectores de pantalla lo nombran ("Renti"); sin label es decorativo.
export function Mascot({pose,size,className='',label}:{pose:MascotPose;size:number;className?:string;label?:string}) {
  return <span className={`p-mascot ${className}`} style={{width:size,height:size*1.25}} {...label?{role:'img','aria-label':label}:{'aria-hidden':true}} dangerouslySetInnerHTML={{__html:MASCOT_ART[pose]}}/>;
}

// Un solo pedido del historial, compartido por el saludo y el festejo.
export type SalesRecords={days:SalesDay[];goals:Array<GoalReached&{active:boolean;revenue:number}>};
let historyRequest:Promise<SalesRecords>|null=null;
let historyKey='';
// refreshKey: la última venta que muestra el panel. Cuando entra una nueva, el historial se vuelve a pedir.
export const useSalesHistory=(refreshKey='')=>useSalesRecords(refreshKey)?.days??null;
// Además de las ventas por día, las metas que se puso la tienda. fresh: se vuelve a pedir al abrir la pantalla.
export function useSalesRecords(refreshKey='',fresh=false) {
  const [records,setRecords]=useState<SalesRecords|null>(null);
  // En la demo de la página principal no hay cuenta: sin historial no aparecen el saludo ni el festejo.
  const demo=useContext(PanelDemoContext);
  useEffect(()=>{
    if(demo)return;
    if(refreshKey&&historyKey&&refreshKey!==historyKey)historyRequest=null;
    if(refreshKey)historyKey=refreshKey;
    if(fresh)historyRequest=null;
    historyRequest??=fetch('/api/insights/records',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(data=>({days:Array.isArray(data?.days)?data.days as SalesDay[]:[],goals:Array.isArray(data?.goals)?data.goals as SalesRecords['goals']:[]})).catch(()=>{historyRequest=null;return {days:[],goals:[]};});
    let alive=true;
    historyRequest.then(value=>{if(alive)setRecords(value);});
    return ()=>{alive=false;};
  },[demo,refreshKey,fresh]);
  return records;
}

// Lo que se guarda en el navegador es solo una comodidad: si falla, el cangurito vuelve a aparecer.
const store={
  get:(key:string)=>{try{return window.localStorage.getItem(key);}catch{return null;}},
  set:(key:string,value:string)=>{try{window.localStorage.setItem(key,value);}catch{/* sin almacenamiento */}},
};
const SEEN_KEY='rentia-records-seen';
const seenRecords=()=>{try{return new Set<string>(JSON.parse(store.get(SEEN_KEY)||'[]'));}catch{return new Set<string>();}};

function Pieces({pieces}:{pieces:Piece[]}) {
  return <>{pieces.map((piece,index)=>piece.strong?<b key={index} className={piece.tone==='up'?'p-pos':piece.tone==='down'?'p-neg':undefined}>{piece.text}</b>:<span key={index}>{piece.text}</span>)}</>;
}

const INTRO_KEY='rentia-renti-intro';
const INTRO:Record<Lang,Piece[]>={
  es:[{text:'¡Hola! Soy '},{text:'Renti',strong:true},{text:'. Cada día te voy a contar cómo vienen tus ventas. '}],
  en:[{text:'Hi! I’m '},{text:'Renti',strong:true},{text:'. Every day I’ll tell you how your sales are going. '}],
  pt:[{text:'Oi! Eu sou o '},{text:'Renti',strong:true},{text:'. Todo dia vou te contar como estão suas vendas. '}],
};

// Saludo de Renti, el cangurito, debajo del "Buen día". Se cierra hasta el día siguiente.
export function MascotGreeting({lang,money,refreshKey}:{lang:Lang;money:(value:number)=>string;refreshKey?:string}) {
  const days=useSalesHistory(refreshKey);
  // La hora y la fecha se toman en el navegador, después de cargar, igual que el "Buen día".
  const [now,setNow]=useState<Date|null>(null);
  const [closed,setClosed]=useState(false);
  // La primera vez, Renti se presenta antes del saludo de siempre.
  const [intro,setIntro]=useState(false);
  useEffect(()=>{queueMicrotask(()=>{setNow(new Date());setIntro(!store.get(INTRO_KEY));});},[]);
  const today=now?todayInArgentina(now):'',key=`rentia-greeting-${today}`;
  const greeting:Greeting|null=days&&now&&!closed&&!store.get(key)?dailyGreeting(days,today,now.getHours(),lang,money):null;
  const introduced=Boolean(greeting&&intro);
  useEffect(()=>{if(introduced)store.set(INTRO_KEY,'1');},[introduced]);
  if(!greeting)return null;
  const close=()=>{store.set(key,'1');setClosed(true);};
  const label=lang==='en'?'Close':lang==='pt'?'Fechar':'Cerrar';
  return <div className="p-kGreet p-reveal" translate="no">
    <Mascot pose={greeting.pose} size={56} label="Renti"/>
    <div className="p-kBubble" role="status"><Pieces pieces={introduced?[...INTRO[lang],...greeting.pieces]:greeting.pieces}/><button type="button" onClick={close} aria-label={label}><X className="p-i" aria-hidden="true"/></button></div>
  </div>;
}

// Le pregunta al servidor si esta persona ya vio el festejo en otro aparato. Si no responde (o es «Ver como»), se festeja igual.
async function firstTime(id:string) {
  try{
    const response=await fetch('/api/account/celebrations',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id})});
    return response.ok?(await response.json()).show!==false:true;
  }catch{return true;}
}

// Festejo de un récord: aparece una sola vez por récord (mejor día, semana, mes o hito de ventas).
export function RecordCelebration({lang,money,onShare}:{lang:Lang;money:(value:number)=>string;onShare:(content:ShareContent)=>void}) {
  const days=useSalesHistory();
  const [record,setRecord]=useState<LiveRecord|null>(null);
  const [preparing,setPreparing]=useState(false);
  const chosen=useRef(false);
  useEffect(()=>{
    if(!days||chosen.current)return;
    chosen.current=true;
    const seen=seenRecords(),fresh=liveRecords(days,todayInArgentina()).filter(item=>!seen.has(item.id));
    // Se marca como visto al mostrarlo: si la persona no lo cierra, no se repite en la próxima visita ni en otro aparato.
    void (async()=>{
      for(const item of fresh){
        const show=await firstTime(item.id);
        seen.add(item.id);store.set(SEEN_KEY,JSON.stringify([...seen].slice(-60)));
        if(show){setRecord(item);return;}
      }
    })();
  },[days]);
  if(!record||!days)return null;
  const text=recordText(record,todayInArgentina(),lang,money);
  // Mismo diseño que en Mis logros: el récord se pasa como logro del historial.
  const share=async()=>{
    const today=todayInArgentina(),date=record.kind==='yesterday'?record.id.slice(4):today;
    const event={id:record.id,kind:record.kind==='yesterday'?'day' as const:record.kind,date,value:record.kind==='orders'?record.previous:record.value,previous:record.kind==='orders'?null:record.previous,previousDate:record.kind==='orders'?null:record.previousDate};
    setPreparing(true);
    try{onShare(await buildAchievementShare(event,days,today,money,lang));}finally{setPreparing(false);}
  };
  const confetti=Array.from({length:24},(_,index)=><i key={index} style={{left:`${(index*37)%100}%`,background:['#21D4C2','#3B8CF6','#7FE6DB','#ffffff'][index%4],animationDelay:`${(index%7)*.18}s`,animationDuration:`${1.8+(index%5)*.3}s`}}/>);
  return <div className="p-card p-record p-reveal" translate="no" role="status">
    <div className="p-recordConfetti" aria-hidden="true">{confetti}</div>
    <Mascot pose="festeja" size={104} className="p-kHop"/>
    <div className="p-recordBody">
      <span className="p-eyebrowS">{text.tag}</span>
      <h2>{text.title}</h2>
      <p><Pieces pieces={text.pieces}/></p>
      <div className="p-actions"><button type="button" className="p-btn p-primary" onClick={()=>setRecord(null)}>{lang==='en'?'Awesome!':lang==='pt'?'Que demais!':'¡Genial!'}</button><button type="button" className="p-btn" onClick={()=>void share()} disabled={preparing}><Share2 className="p-i" aria-hidden="true"/>{lang==='en'?'Share':lang==='pt'?'Compartilhar':'Compartir el logro'}</button></div>
    </div>
  </div>;
}

