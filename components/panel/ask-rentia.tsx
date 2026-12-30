'use client';

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, ChevronLeft, Lock, Megaphone, MessageSquare, Package, Plus, Trash2, TrendingUp, Wallet, X } from 'lucide-react';
import { argentinaDay } from '../../lib/local-date';
import { loadDictionary, translateText } from '../../lib/ui-translate';
import { Mascot } from './mascot';
import RentiSwitch from './renti-switch';
import '../../app/panel/area-cuenta.css';

// "Preguntale a Renti": el chat con IA sobre los números de la tienda. Responde con los mismos
// números del panel. Cada plan tiene un cupo de preguntas por día; si la IA todavía no está
// conectada, solo los dueños de Rentia ven el chat, como "próximamente".
// Con la IA conectada, cada persona tiene su lista de chats guardados (privados: solo los ve ella).
const SUGGESTIONS=['¿Qué producto me deja más plata este mes?','¿Por qué bajó la ganancia?','¿Qué campaña debería pausar?','¿Llego al punto de equilibrio este mes?'];
const SOON='Esta te la voy a poder responder muy pronto, con tus números reales. Estamos terminando de entrenarme.';

type Topic='rentabilidad'|'publicidad'|'productos'|'caja';
const TOPICS:{id:Topic;name:string;icon:typeof TrendingUp;questions:string[]}[]=[
  {id:'rentabilidad',name:'Rentabilidad',icon:TrendingUp,questions:['¿Por qué bajó mi ganancia?','¿Cuál es mi punto de equilibrio?']},
  {id:'publicidad',name:'Publicidad',icon:Megaphone,questions:['¿Qué campaña conviene pausar?','¿Cuánto me deja cada $1 en Meta?']},
  {id:'productos',name:'Productos',icon:Package,questions:['¿Qué producto me deja más plata?','¿A cuál le falta cargar el costo?']},
  {id:'caja',name:'Caja',icon:Wallet,questions:['¿Llego a pagar a fin de mes?','¿Cuánta plata tengo disponible?']},
];
const topicName=(topic:Topic|null|undefined)=>TOPICS.find(item=>item.id===topic)?.name||null;

type Message={from:'you'|'rentia';text:string;error?:boolean};
type Status={available:boolean;visible:boolean;limit:number;remaining:number;disabled?:true;canSwitch?:true};
type ChatSummary={id:string;title:string;topic:Topic|null;updatedAt:string};

const ERRORS:Record<string,string>={
  daily_limit:'Llegaste a las preguntas de hoy de tu plan. Mañana seguimos.',
  too_fast:'Dame unos segundos entre pregunta y pregunta.',
  paused:'Estoy descansando un rato. Probá de nuevo más tarde.',
  question_too_long:'La pregunta es muy larga: acortala un poco.',
  forbidden:'No tenés permiso para ver todos los números de la tienda. Pedile acceso a quien la administra.',
  disabled:'Renti está apagado en esta tienda. Lo puede prender el propietario o un administrador.',
  chat_full:'Este chat ya está lleno. Empezá un chat nuevo para seguir preguntando.',
  chat_not_found:'No encontramos este chat. Empezá uno nuevo.',
};
const NOT_SAVED='Esta respuesta no quedó guardada en el chat. Si querés tenerla, copiala.';

// Grupos y hora de la lista, en hora de Argentina.
const WEEKDAYS=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
const MONTHS=['ene','feb','mar','abr','may','jun','jul','ago','sept','oct','nov','dic'];
const GROUPS=['Hoy','Ayer','Esta semana','Antes'] as const;
function when(updatedAt:string,now:Date) {
  const day=argentinaDay(updatedAt),today=argentinaDay(now.toISOString());
  const days=Math.round((Date.parse(`${today}T00:00:00Z`)-Date.parse(`${day}T00:00:00Z`))/864e5);
  if (days<=0) return {group:GROUPS[0],label:new Date(Date.parse(updatedAt)-3*3600e3).toISOString().slice(11,16)};
  if (days===1) return {group:GROUPS[1],label:'Ayer'};
  const date=new Date(`${day}T12:00:00Z`);
  if (days<7) return {group:GROUPS[2],label:WEEKDAYS[date.getUTCDay()]};
  return {group:GROUPS[3],label:`${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}${day.slice(0,4)!==today.slice(0,4)?` ${day.slice(0,4)}`:''}`};
}

// Respuesta en texto con **negritas** y listas con guiones, sin HTML.
function richText(text:string):ReactNode {
  const inline=(line:string)=>line.split(/(\*\*[^*]+\*\*)/g).map((part,index)=>part.startsWith('**')&&part.endsWith('**')&&part.length>4?<b key={index}>{part.slice(2,-2)}</b>:<Fragment key={index}>{part}</Fragment>);
  const blocks:ReactNode[]=[];let list:string[]=[];
  const flush=()=>{ if(list.length){ blocks.push(<ul key={`l${blocks.length}`}>{list.map((item,index)=><li key={index}>{inline(item)}</li>)}</ul>); list=[]; } };
  for (const raw of text.split('\n')) {
    const line=raw.trim();
    if (/^[-•*]\s+/.test(line)) { list.push(line.replace(/^[-•*]\s+/,'')); continue; }
    flush();
    if (line) blocks.push(<p key={`p${blocks.length}`}>{inline(line.replace(/^#+\s*/,''))}</p>);
  }
  flush();
  return blocks;
}

// El botón flotante se achica a la carita de Renti cuando llegás al final de la pantalla (donde están
// los botones de guardar) o cuando tiene un botón o un link justo debajo, para no taparlo.
const FAB_CONTROLS='button,a[href],input,select,textarea,[role="button"],[role="radio"],[role="tab"]';
function useFabCompact(active:boolean) {
  const [compact,setCompact]=useState(false);
  useEffect(()=>{
    if(!active)return;
    let frame=0;
    const check=()=>{
      frame=0;
      const doc=document.documentElement,height=window.innerHeight,width=window.innerWidth;
      if(width<=640){setCompact(false);return;}
      const nearEnd=window.scrollY+height>=doc.scrollHeight-150;
      // Zona que ocupa el botón grande (abajo a la derecha): si hay un control debajo, se achica.
      // Se mira arriba, al medio y abajo del botón: un control tapado a medias también cuenta.
      const rows=[height-22-6,height-22-24,height-22-42],points=[width-22-24,width-22-110,width-22-190];
      const covered=rows.some(y=>points.some(x=>document.elementsFromPoint(x,y).some(element=>!element.closest('.p-askFab')&&Boolean(element.closest(FAB_CONTROLS)))));
      setCompact(nearEnd||covered);
    };
    const schedule=()=>{if(!frame)frame=window.requestAnimationFrame(check);};
    schedule();
    window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);
    const observer=new ResizeObserver(schedule);observer.observe(document.body);
    return()=>{window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);observer.disconnect();if(frame)window.cancelAnimationFrame(frame);};
  },[active]);
  return compact;
}

// En el celular el botón se corre mientras bajás leyendo y vuelve apenas subís, para no tapar números ni botones.
function useFabAway(active:boolean) {
  const [away,setAway]=useState(false);
  useEffect(()=>{
    if(!active)return;
    let last=window.scrollY;
    const onScroll=()=>{
      const now=Math.max(0,window.scrollY);
      if(window.innerWidth>640||now<40){last=now;setAway(false);return;}
      // Movimientos mínimos del dedo no cuentan.
      if(Math.abs(now-last)<10)return;
      setAway(now>last);last=now;
    };
    window.addEventListener('scroll',onScroll,{passive:true});window.addEventListener('resize',onScroll);
    return()=>{window.removeEventListener('scroll',onScroll);window.removeEventListener('resize',onScroll);};
  },[active]);
  return away;
}

const panelLanguage=()=>(document.documentElement.lang||'es').slice(0,2);
// Texto fijo de Rentia en el idioma del panel (para lo que no pasa por el traductor de la pantalla).
async function inPanelLanguage(text:string) {
  const lang=panelLanguage();
  if(lang!=='en'&&lang!=='pt')return text;
  return loadDictionary(lang).then(dictionary=>translateText(dictionary,text)||text).catch(()=>text);
}

// hidden: con el menú lateral del celular abierto, el botón no tapa el menú.
export default function AskRentia({hidden=false}:{hidden?:boolean}) {
  const [status,setStatus]=useState<Status|null>(null);
  const [open,setOpen]=useState(false);
  const compact=useFabCompact(!open&&!hidden);
  const away=useFabAway(!open&&!hidden);
  const [draft,setDraft]=useState('');
  const [busy,setBusy]=useState(false);
  const [messages,setMessages]=useState<Message[]>([]);
  // Historial (solo con la IA conectada): la lista, el chat abierto (null = chat nuevo) y sus estados.
  const [chats,setChats]=useState<ChatSummary[]|null>(null);
  const [listError,setListError]=useState('');
  const [activeId,setActiveId]=useState<string|null>(null);
  const [chatState,setChatState]=useState<'ready'|'loading'|'error'>('ready');
  const [listOpen,setListOpen]=useState(false);
  // Al cerrar, la próxima vez abre en la conversación (en el celular la lista tapa el botón de cerrar).
  const closeDialog=()=>{setOpen(false);setListOpen(false);};
  // Cambia cada vez que se abre otro chat: una respuesta que llega tarde no se mete en otro chat.
  const view=useRef(0);
  const end=useRef<HTMLDivElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const newButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);setListOpen(false);}};
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[open]);
  useEffect(()=>{end.current?.scrollIntoView({block:'end'});},[messages,busy]);
  useEffect(()=>{
    const load=()=>fetch('/api/assistant',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(data=>{ if(data&&typeof data.visible==='boolean') setStatus(data as Status); }).catch(()=>{});
    void load();
    // Si lo prenden o lo apagan, el chat cambia sin recargar.
    window.addEventListener('rentia:ai-switch',load);
    return ()=>window.removeEventListener('rentia:ai-switch',load);
  },[]);
  const live=Boolean(status?.available);
  // Al abrir: se trae la lista y se abre el último chat usado (o un chat nuevo si no hay ninguno).
  useEffect(()=>{
    if(!open||!live)return;
    let cancelled=false;
    void loadList().then(list=>{
      if(cancelled||!list)return;
      if(activeId&&list.some(chat=>chat.id===activeId))return;
      if(list.length) void openChat(list[0].id); else startNew(false);
    });
    return ()=>{cancelled=true;};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[open,live]);
  // En el celular, al abrir la lista el foco va a «Nuevo chat».
  useEffect(()=>{ if(open&&listOpen) newButton.current?.focus(); },[open,listOpen]);
  if(!status?.visible)return null;
  const outOfQuestions=live&&status.remaining<=0;
  const active=chats?.find(chat=>chat.id===activeId)||null;

  async function loadList() {
    setListError('');
    try {
      const response=await fetch('/api/assistant/chats',{cache:'no-store'});
      const data=await response.json().catch(()=>null) as {chats?:ChatSummary[]}|null;
      if(!response.ok||!Array.isArray(data?.chats)) throw new Error('list');
      setChats(data.chats);
      return data.chats;
    } catch { setListError('No pudimos cargar tus chats.'); setChats(current=>current||[]); return null; }
  }

  // userAction: lo pidió la persona (botón «Nuevo chat»): cierra la lista y pone el foco en la pregunta.
  function startNew(userAction=true) {
    view.current++;
    setActiveId(null);setMessages([]);setChatState('ready');
    if(userAction){ setListOpen(false); input.current?.focus(); }
  }

  async function openChat(id:string) {
    const current=++view.current;
    setActiveId(id);setMessages([]);setChatState('loading');setListOpen(false);
    try {
      const response=await fetch(`/api/assistant/chats/${encodeURIComponent(id)}`,{cache:'no-store'});
      if(view.current!==current)return;
      if(response.status===404){ setChats(list=>list&&list.filter(chat=>chat.id!==id)); startNew(false); return; }
      const data=await response.json().catch(()=>null) as {messages?:{from:'you'|'rentia';text:string}[]}|null;
      if(!response.ok||!Array.isArray(data?.messages)) throw new Error('chat');
      setMessages(data.messages.map(message=>({from:message.from,text:message.text})));
      setChatState('ready');
    } catch { if(view.current===current) setChatState('error'); }
  }

  // Las preguntas sugeridas se mandan como se ven, en el idioma del panel.
  async function askSuggested(text:string,topic?:Topic) { await ask(await inPanelLanguage(text),topic); }

  async function removeChat(chat:ChatSummary) {
    // El aviso del navegador no pasa por el traductor de la pantalla: se traduce acá.
    if(!window.confirm(await inPanelLanguage('¿Borrar este chat? No se puede recuperar.')))return;
    setListError('');
    try {
      const response=await fetch(`/api/assistant/chats/${encodeURIComponent(chat.id)}`,{method:'DELETE'});
      if(!response.ok&&response.status!==404) throw new Error('delete');
      setChats(list=>list&&list.filter(item=>item.id!==chat.id));
      if(chat.id===activeId) startNew(false);
    } catch { setListError('No pudimos borrar el chat. Probá de nuevo.'); }
  }

  async function ask(text:string,topic?:Topic) {
    const question=text.trim();
    if(!question||busy)return;
    setDraft('');
    if(!live){ setMessages(current=>[...current,{from:'you',text:question},{from:'rentia',text:SOON}]); return; }
    // La conversación previa la lee el servidor del chat guardado: acá solo va qué chat es.
    const current=view.current,chatId=activeId;
    setMessages(list=>[...list,{from:'you',text:question}]);
    setBusy(true);
    const show=(message:Message)=>{ if(view.current===current) setMessages(list=>[...list,message]); };
    try {
      const response=await fetch('/api/assistant',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question,chatId,topic:chatId?undefined:topic,lang:panelLanguage()})});
      const data=await response.json().catch(()=>null) as {answer?:string;remaining?:number;error?:string;chatId?:string|null;title?:string|null;saved?:boolean}|null;
      if(response.ok&&data?.answer){
        show({from:'rentia',text:data.answer});
        // Llegó la respuesta pero no quedó guardada (el chat se llenó o se borró mientras tanto).
        if(data.saved===false) show({from:'rentia',text:NOT_SAVED,error:true});
        if(typeof data.remaining==='number') setStatus(state=>state&&{...state,remaining:data.remaining!});
        if(data.chatId){
          const saved:ChatSummary={id:data.chatId,title:data.title||question,topic:chatId?(active?.topic??null):(topic??null),updatedAt:new Date().toISOString()};
          setChats(list=>[saved,...(list||[]).filter(chat=>chat.id!==saved.id)]);
          if(view.current===current&&!chatId) setActiveId(saved.id);
        }
      } else {
        if(data?.error==='daily_limit') setStatus(state=>state&&{...state,remaining:0});
        show({from:'rentia',text:ERRORS[data?.error||'']||'Se me trabó algo al mirar tus números. Probá de nuevo en un rato.',error:true});
      }
    } catch {
      show({from:'rentia',text:'No pude conectarme. Revisá tu conexión y probá de nuevo.',error:true});
    } finally { setBusy(false); }
  }

  const avatar=<span className="p-askAvatar p-sm"><Mascot pose="saluda" size={20}/></span>;
  const thread=<>
    {messages.map((message,index)=><div key={index} className={`p-askMsg ${message.from==='you'?'p-you':'p-rentia'}${message.error?' p-askErr':''}`}>
      {message.from==='rentia'&&avatar}
      {message.from==='rentia'&&live&&!message.error?<div className="p-askRich" translate="no">{richText(message.text)}</div>:<p translate={live&&message.from==='you'?'no':undefined}>{message.text}</p>}
    </div>)}
    {busy&&<div className="p-askMsg p-rentia">{avatar}<p className="p-askTyping"><i/><i/><i/>Mirando tus números…</p></div>}
    <div ref={end}/>
  </>;
  const blocked=busy||outOfQuestions||(live&&chatState!=='ready');
  const form=<form className="p-askForm" onSubmit={event=>{event.preventDefault();void ask(draft);}}>
    <input ref={input} value={draft} onChange={event=>setDraft(event.target.value)} placeholder={live&&activeId?'Seguí preguntando en este chat':'Preguntá sobre tus ventas, costos o campañas'} aria-label="Tu pregunta" maxLength={500} disabled={blocked}/>
    <button type="submit" aria-label="Enviar" disabled={blocked||!draft.trim()}><ArrowUp size={18} aria-hidden="true"/></button>
  </form>;
  const foot=<p className="p-askFoot">{live?(outOfQuestions?'Ya usaste las preguntas de hoy. Mañana seguimos.':`Te quedan ${status.remaining} de ${status.limit} preguntas hoy.`):'Disponible muy pronto en todos los planes.'}</p>;
  const footer=live&&status.canSwitch?<div className="p-askFootRow">{foot}<RentiSwitch enabled/></div>:foot;
  const close=<button type="button" className="p-askClose" onClick={closeDialog} aria-label="Cerrar"><X size={18} aria-hidden="true"/></button>;

  // Con la IA conectada: la lista de chats a la izquierda y la conversación a la derecha. En el
  // celular se ve una cosa por vez: la flecha abre la lista.
  const now=new Date();
  const groups=GROUPS.map(group=>({group,items:(chats||[]).map(chat=>({chat,...when(chat.updatedAt,now)})).filter(item=>item.group===group)})).filter(item=>item.items.length);
  const activeTopic=topicName(active?.topic);
  const liveDialog=<section className="p-ask p-askWide" role="dialog" aria-label="Preguntale a Renti">
    <aside className={`p-askList${listOpen?' p-open':''}`} aria-label="Tus chats">
      <button ref={newButton} type="button" className="p-askNew" onClick={()=>startNew()}><Plus size={16} aria-hidden="true"/>Nuevo chat</button>
      <div className="p-askListScroll">
        {chats===null&&!listError&&<p className="p-askNote">Cargando tus chats…</p>}
        {listError&&<p className="p-askNote p-askNoteErr" role="alert">{listError} <button type="button" onClick={()=>void loadList()}>Reintentar</button></p>}
        {chats&&!chats.length&&!listError&&<p className="p-askNote">Todavía no tenés chats. Hacé una pregunta y queda guardada acá.</p>}
        {groups.map(({group,items})=><div key={group} role="group" aria-label={group}>
          <small className="p-askListGroup">{group}</small>
          {items.map(({chat,label})=><div key={chat.id} className={`p-askListItem${chat.id===activeId?' p-on':''}`}>
            <button type="button" onClick={()=>void openChat(chat.id)} aria-current={chat.id===activeId?'true':undefined}>
              <MessageSquare size={14} aria-hidden="true"/>
              <span><b translate="no">{chat.title}</b><em>{topicName(chat.topic)&&<><span>{topicName(chat.topic)}</span> · </>}<span>{label}</span></em></span>
            </button>
            <button type="button" className="p-askListDel" aria-label="Borrar chat" title="Borrar chat" onClick={()=>void removeChat(chat)}><Trash2 size={14} aria-hidden="true"/></button>
          </div>)}
        </div>)}
      </div>
      <p className="p-askListPrivate"><Lock size={12} aria-hidden="true"/>Tus chats son privados: solo los ves vos. Se borran solos a los 90 días sin usarse.</p>
    </aside>
    <div className="p-askMain">
      <header className="p-askHead">
        <button type="button" className="p-askBack" onClick={()=>setListOpen(true)} aria-label="Ver chats"><ChevronLeft size={18} aria-hidden="true"/></button>
        <span className="p-askAvatar"><Mascot pose="saluda" size={30}/></span>
        <div>
          {active?<b translate="no">{active.title}</b>:<b>Nuevo chat</b>}
          <small>{activeTopic?<><span>{activeTopic}</span> · <span>responde con tus números reales</span></>:'Responde con tus números reales'}</small>
        </div>
        {close}
      </header>
      <div className="p-askBody">
        {chatState==='loading'&&<p className="p-askNote">Cargando el chat…</p>}
        {chatState==='error'&&<p className="p-askNote p-askNoteErr" role="alert">No pudimos abrir este chat. <button type="button" onClick={()=>{ if(activeId) void openChat(activeId); }}>Reintentar</button></p>}
        {chatState==='ready'&&!activeId&&!messages.length&&<>
          <div className="p-askMsg p-rentia">{avatar}<p>¡Hola! ¿Sobre qué querés que miremos tus números? Elegí un tema o escribí tu pregunta.</p></div>
          <div className="p-askTopics">{TOPICS.map(topic=><div key={topic.id} className="p-askTopic">
            <b><topic.icon size={15} aria-hidden="true"/>{topic.name}</b>
            {topic.questions.map(question=><button type="button" key={question} disabled={busy||outOfQuestions} onClick={()=>void askSuggested(question,topic.id)}>{question}</button>)}
          </div>)}</div>
        </>}
        {chatState==='ready'&&thread}
      </div>
      {form}
      {footer}
    </div>
  </section>;

  return <>
    {!open&&!hidden&&<button type="button" className={`p-askFab ${compact?'p-cd-fabSmall':''} ${away?'p-askAway':''}`} title={compact?'Preguntale a Renti':undefined} onClick={()=>setOpen(true)} aria-label="Preguntale a Renti">
      <Mascot pose="saluda" size={40}/><span className="p-askLabel">Preguntale a Renti</span>
    </button>}
    {open&&<>
      <button type="button" className="p-askScrim" onClick={closeDialog} aria-label="Cerrar el chat"/>
      {live?liveDialog:status.disabled?<section className="p-ask p-askShort" role="dialog" aria-label="Preguntale a Renti">
        <header className="p-askHead"><span className="p-askAvatar"><Mascot pose="saluda" size={30}/></span><div><b>Renti</b><small>Responde con tus números reales</small></div>{close}</header>
        <RentiSwitch enabled={false}/>
      </section>:<section className="p-ask" role="dialog" aria-label="Preguntale a Renti">
        <header className="p-askHead">
          <span className="p-askAvatar"><Mascot pose="saluda" size={30}/></span>
          <div><b>Preguntale a Renti</b><small>Responde con tus números reales</small></div>
          <span className="p-chip p-a">Próximamente</span>
          {close}
        </header>
        <div className="p-askBody">
          <div className="p-askMsg p-rentia">{avatar}<p>¡Hola! Soy Renti. Muy pronto vas a poder preguntarme lo que quieras sobre tu tienda: qué producto te deja más plata, por qué bajó la ganancia o qué campaña conviene pausar. Te respondo con tus ventas, costos y campañas, y te llevo a la sección donde verlo.</p></div>
          <div className="p-askExample" aria-label="Ejemplo de respuesta">
            <small>ASÍ VA A RESPONDER</small>
            <div className="p-askMsg p-you"><p>¿Qué producto me deja más plata este mes?</p></div>
            <div className="p-askMsg p-rentia">{avatar}<p>Tu producto más rentable es el que más ganancia te dejó después de costos, envíos, comisiones y publicidad. Te muestro los tres primeros, cuánto deja cada venta y si a alguno le falta cargar el costo.</p></div>
          </div>
          {thread}
        </div>
        {!messages.length&&<div className="p-askChips">{SUGGESTIONS.map(text=><button type="button" key={text} onClick={()=>void askSuggested(text)}>{text}</button>)}</div>}
        {form}
        {foot}
      </section>}
    </>}
  </>;
}
