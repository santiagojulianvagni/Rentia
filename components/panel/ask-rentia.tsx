'use client';

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, X } from 'lucide-react';
import { Mascot } from './mascot';

// "Preguntale a Renti": el chat con IA sobre los números de la tienda. Responde con los mismos
// números del panel. Cada plan tiene un cupo de preguntas por día; si la IA todavía no está
// conectada, solo los dueños de Rentia ven el chat, como "próximamente".
const SUGGESTIONS=['¿Qué producto me deja más plata este mes?','¿Por qué bajó la ganancia?','¿Qué campaña debería pausar?','¿Llego al punto de equilibrio este mes?'];
const SOON='Esta te la voy a poder responder muy pronto, con tus números reales. Estamos terminando de entrenarme.';

type Message={from:'you'|'rentia';text:string;error?:boolean};
type Status={available:boolean;visible:boolean;limit:number;remaining:number};

const ERRORS:Record<string,string>={
  daily_limit:'Llegaste a las preguntas de hoy de tu plan. Mañana seguimos.',
  too_fast:'Dame unos segundos entre pregunta y pregunta.',
  paused:'Estoy descansando un rato. Probá de nuevo más tarde.',
  question_too_long:'La pregunta es muy larga: acortala un poco.',
  forbidden:'No tenés permiso para ver todos los números de la tienda. Pedile acceso a quien la administra.',
};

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

// hidden: con el menú lateral del celular abierto, el botón no tapa el menú.
export default function AskRentia({hidden=false}:{hidden?:boolean}) {
  const [status,setStatus]=useState<Status|null>(null);
  const [open,setOpen]=useState(false);
  const [draft,setDraft]=useState('');
  const [busy,setBusy]=useState(false);
  const [messages,setMessages]=useState<Message[]>([]);
  const end=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!open)return;
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false);};
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[open]);
  useEffect(()=>{end.current?.scrollIntoView({block:'end'});},[messages,busy]);
  useEffect(()=>{fetch('/api/assistant',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(data=>{ if(data&&typeof data.visible==='boolean') setStatus(data as Status); }).catch(()=>{});},[]);
  if(!status?.visible)return null;
  const live=status.available;
  const outOfQuestions=live&&status.remaining<=0;

  async function ask(text:string) {
    const question=text.trim();
    if(!question||busy)return;
    setDraft('');
    if(!live){ setMessages(current=>[...current,{from:'you',text:question},{from:'rentia',text:SOON}]); return; }
    // La conversación previa (sin los errores) le da contexto a la pregunta nueva.
    const history=messages.filter(message=>!message.error).map(message=>({role:message.from==='you'?'user':'assistant',text:message.text}));
    setMessages(current=>[...current,{from:'you',text:question}]);
    setBusy(true);
    try {
      const response=await fetch('/api/assistant',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question,history,lang:(document.documentElement.lang||'es').slice(0,2)})});
      const data=await response.json().catch(()=>null) as {answer?:string;remaining?:number;error?:string}|null;
      if(response.ok&&data?.answer){
        setMessages(current=>[...current,{from:'rentia',text:data.answer!}]);
        if(typeof data.remaining==='number') setStatus(current=>current&&{...current,remaining:data.remaining!});
      } else {
        if(data?.error==='daily_limit') setStatus(current=>current&&{...current,remaining:0});
        setMessages(current=>[...current,{from:'rentia',text:ERRORS[data?.error||'']||'Se me trabó algo al mirar tus números. Probá de nuevo en un rato.',error:true}]);
      }
    } catch {
      setMessages(current=>[...current,{from:'rentia',text:'No pude conectarme. Revisá tu conexión y probá de nuevo.',error:true}]);
    } finally { setBusy(false); }
  }

  const avatar=<span className="p-askAvatar p-sm"><Mascot pose="saluda" size={20}/></span>;
  return <>
    {!open&&!hidden&&<button type="button" className="p-askFab" onClick={()=>setOpen(true)} aria-label="Preguntale a Renti">
      <Mascot pose="saluda" size={40}/><span className="p-askLabel">Preguntale a Renti</span>
    </button>}
    {open&&<>
      <button type="button" className="p-askScrim" onClick={()=>setOpen(false)} aria-label="Cerrar el chat"/>
      <section className="p-ask" role="dialog" aria-label="Preguntale a Renti">
        <header className="p-askHead">
          <span className="p-askAvatar"><Mascot pose="saluda" size={30}/></span>
          <div><b>Preguntale a Renti</b><small>Responde con tus números reales</small></div>
          {!live&&<span className="p-chip p-a">Próximamente</span>}
          <button type="button" className="p-askClose" onClick={()=>setOpen(false)} aria-label="Cerrar"><X size={18} aria-hidden="true"/></button>
        </header>
        <div className="p-askBody">
          {live
            ?<div className="p-askMsg p-rentia">{avatar}<p>¡Hola! Soy Renti. Preguntame lo que quieras sobre tu tienda: qué producto te deja más plata, por qué bajó la ganancia o qué campaña conviene pausar. Te respondo con tus ventas, costos y campañas.</p></div>
            :<>
              <div className="p-askMsg p-rentia">{avatar}<p>¡Hola! Soy Renti. Muy pronto vas a poder preguntarme lo que quieras sobre tu tienda: qué producto te deja más plata, por qué bajó la ganancia o qué campaña conviene pausar. Te respondo con tus ventas, costos y campañas, y te llevo a la sección donde verlo.</p></div>
              <div className="p-askExample" aria-label="Ejemplo de respuesta">
                <small>ASÍ VA A RESPONDER</small>
                <div className="p-askMsg p-you"><p>¿Qué producto me deja más plata este mes?</p></div>
                <div className="p-askMsg p-rentia">{avatar}<p>Tu producto más rentable es el que más ganancia te dejó después de costos, envíos, comisiones y publicidad. Te muestro los tres primeros, cuánto deja cada venta y si a alguno le falta cargar el costo.</p></div>
              </div>
            </>}
          {messages.map((message,index)=><div key={index} className={`p-askMsg ${message.from==='you'?'p-you':'p-rentia'}${message.error?' p-askErr':''}`}>
            {message.from==='rentia'&&avatar}
            {message.from==='rentia'&&live&&!message.error?<div className="p-askRich" translate="no">{richText(message.text)}</div>:<p>{message.text}</p>}
          </div>)}
          {busy&&<div className="p-askMsg p-rentia">{avatar}<p className="p-askTyping"><i/><i/><i/>Mirando tus números…</p></div>}
          <div ref={end}/>
        </div>
        {!messages.length&&!outOfQuestions&&<div className="p-askChips">{SUGGESTIONS.map(text=><button type="button" key={text} onClick={()=>void ask(text)}>{text}</button>)}</div>}
        <form className="p-askForm" onSubmit={event=>{event.preventDefault();void ask(draft);}}>
          <input value={draft} onChange={event=>setDraft(event.target.value)} placeholder="Preguntá sobre tus ventas, costos o campañas" aria-label="Tu pregunta" maxLength={500} disabled={busy||outOfQuestions}/>
          <button type="submit" aria-label="Enviar" disabled={busy||!draft.trim()||outOfQuestions}><ArrowUp size={18} aria-hidden="true"/></button>
        </form>
        <p className="p-askFoot">{live?(outOfQuestions?'Ya usaste las preguntas de hoy. Mañana seguimos.':`Te quedan ${status.remaining} de ${status.limit} preguntas hoy.`):'Disponible muy pronto en todos los planes.'}</p>
      </section>
    </>}
  </>;
}
