'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, Eye, Mail, MessageCircle, Undo2 } from 'lucide-react';
import { fillRecoveryTemplate, whatsappLink } from '../../lib/abandoned-carts';
import { MESSAGE_MAX } from '../../lib/cart-messages';
import type { BuyerContact } from '../../lib/tiendanube';
import type { PeopleView } from '../../server/customers-view';
import { ProductPhoto } from './product-parts';
import { useSeesProfit } from '../../app/panel/shared';

// A quién escribirle para que vuelva a comprar y quiénes compraron más. Los nombres y teléfonos se le piden a Tiendanube
// cuando la persona los necesita: quedan solo en esta pantalla, hasta que se cierra.
type Row=PeopleView['best'][number];
type Via='whatsapp'|'email'|'otro';
type Contacts=Record<string,BuyerContact|'cargando'|'error'>;
type Money=(value:number)=>string;
const LOGOS:Record<string,string>={tiendanube:'/brands/tiendanube-icon.png',shopify:'/brands/shopify.svg'};
const NAMES:Record<string,string>={tiendanube:'Tiendanube',shopify:'Shopify'};
const PAGE=5,DAY=86_400_000;
function ago(value:string,now:number) {
  const days=Math.max(0,Math.floor((now-Date.parse(value))/DAY));
  return days===0?'hoy':days===1?'hace 1 día':days<60?`hace ${days} días`:`hace ${Math.round(days/30.4)} meses`;
}
export const fullDate=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',year:'numeric',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(value));
const shortDay=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(value));
const times=(orders:number)=>orders===1?'Compró 1 vez':`Compró ${orders} veces`;
const post=(path:string,body:object)=>fetch(`/api/insights/customers/${path}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});

export default function CustomerPeople({data,money,onReload}:{data:PeopleView;money:Money;onReload:()=>Promise<void>}) {
  const [contacts,setContacts]=useState<Contacts>({}),[names,setNames]=useState(false),[tab,setTab]=useState<'ahora'|'viejos'|'escritos'|'volvieron'>(data.write.nowCount||!data.write.oldCount?'ahora':'viejos');
  const [shown,setShown]=useState(PAGE),[bestShown,setBestShown]=useState(PAGE),[notice,setNotice]=useState(''),[message,setMessage]=useState(data.message),[now]=useState(()=>Date.now());
  const store=data.storeName,both=useMemo(()=>new Set(data.best.map(person=>person.provider)).size>1,[data.best]);
  const lists={ahora:data.write.now,viejos:data.write.old,escritos:data.written,volvieron:data.bought},rows=lists[tab];
  const totals={ahora:data.write.nowCount,viejos:data.write.oldCount,escritos:data.writtenCount,volvieron:data.boughtCount};

  async function load(people:Row[]) {
    const ids=[...new Set(people.filter(person=>person.provider==='tiendanube'&&(!contacts[person.orderId]||contacts[person.orderId]==='error')).map(person=>person.orderId))];
    if(!ids.length||!data.canContact)return;
    setContacts(current=>({...current,...Object.fromEntries(ids.map(id=>[id,'cargando' as const]))}));
    for(let index=0;index<ids.length;index+=10) {
      const part=ids.slice(index,index+10);
      let found:BuyerContact[]=[];
      try {const response=await post('contact',{orderIds:part});if(response.ok)found=(await response.json() as {contacts:BuyerContact[]}).contacts;} catch {/* quedan con error */}
      setContacts(current=>({...current,...Object.fromEntries(part.map(id=>[id,found.find(contact=>contact.orderId===id)||'error' as const]))}));
    }
  }
  const pick=(next:typeof tab)=>{setTab(next);setShown(PAGE);if(names)void load(lists[next].slice(0,PAGE));};
  const more=()=>{setShown(shown+PAGE*2);if(names)void load(rows.slice(0,shown+PAGE*2));};
  const showNames=()=>{setNames(true);void load([...rows.slice(0,shown),...data.best.slice(0,bestShown)]);};
  async function mark(person:Row,via:Via|null) {
    setNotice('');
    const ok=await post('contacted',{provider:person.provider,orderId:person.orderId,via}).then(response=>response.ok,()=>false);
    if(!ok){setNotice('No pudimos guardar la marca. Intentá de nuevo.');return;}
    await onReload();
  }

  const row=(person:Row,rank?:number)=><PersonRow key={`${person.provider}${person.orderId}`} person={person} rank={rank} contact={contacts[person.orderId]} now={now} store={store} message={message} money={money} canWrite={data.canContact} logo={both} onLoad={()=>void load([person])} onMark={via=>void mark(person,via)}/>;
  const {rhythm}=data,from=Math.round(rhythm.days*.85),until=rhythm.days*2,sample=data.write.now[0]||data.write.old[0]||data.best[0];
  const tabs:Array<[typeof tab,string]>=[['ahora','Es el momento'],['viejos','Hace mucho que no vuelven'],['escritos','Ya les escribiste'],['volvieron','Volvieron']];
  const canName=data.canContact&&data.connected.tiendanube&&data.best.some(person=>person.provider==='tiendanube');
  return <>
    <div className="p-op-cartGrid p-cl-grid">
      <div className="p-card p-reveal">
        <div className="p-cardHead p-cl-head"><div><h3>A quién escribirle</h3><span className="p-sub">{rhythm.known?`Tus clientes vuelven a los ${rhythm.days} días, más o menos. Escribirles justo antes ayuda a que no se olviden.`:`Todavía no sabemos cada cuánto vuelven tus clientes, así que usamos ${rhythm.days} días.`}</span></div>
          {canName&&!names&&<button type="button" className="p-btn p-small" onClick={showNames}><Eye className="p-i" aria-hidden="true"/><span>Ver los nombres</span></button>}</div>
        <div className="p-tabs p-ct-tabs" role="tablist" aria-label="Clientes">{tabs.map(([key,label])=><button key={key} type="button" role="tab" aria-selected={tab===key} className={tab===key?'p-on':undefined} onClick={()=>pick(key)}><span>{label}</span> <b>{totals[key]}</b></button>)}</div>
        {notice&&<p className="p-sub p-warnLine" role="alert">{notice}</p>}
        <p className="p-cl-tabNote">{tab==='ahora'?`Compraron por última vez hace entre ${from} y ${until} días. Primero, los que más veces te compraron.`:tab==='viejos'?`Pasaron más de ${until} días. Es más difícil que vuelvan: probá con los que más te compraron.`:tab==='escritos'?'Les escribiste y todavía no compraron. No te los volvemos a sugerir hasta que pasen 90 días.':data.boughtCount?`Compraron hasta 30 días después de tu mensaje: ${money(data.boughtTotal)} en total.`:'Acá aparecen los que compran hasta 30 días después de tu mensaje.'}</p>
        {rows.length?<ul className="p-cl-list">{rows.slice(0,shown).map(person=>row(person))}</ul>:<div className="p-empty">{tab==='ahora'?data.write.oldCount?'Hoy no hay nadie en su momento justo. Mirá los que hace mucho que no vuelven.':'Todavía no hay a quién escribirle: tus clientes te compraron hace poco.':tab==='viejos'?'No hay clientes que hace mucho no vuelven.':tab==='escritos'?'Todavía no le escribiste a nadie.':'Todavía no volvió nadie después de un mensaje tuyo.'}</div>}
        {rows.length>shown&&<button type="button" className="p-linkBtn" onClick={more}>{`Ver ${Math.min(PAGE*2,rows.length-shown)} más`}</button>}
        {!data.canContact&&<p className="p-op-how">Los datos de contacto los ven quienes pueden editar Ventas y clientes.</p>}
        {data.canContact&&data.connected.shopify&&<p className="p-op-how">Shopify no nos comparte el teléfono ni el mail del comprador: con «Abrir en Shopify» los ves en la venta.</p>}
      </div>
      <div className="p-op-cartSide">
        <CustomerMessage message={message} onChange={setMessage} canEdit={data.canContact} store={store} product={sample?.product||null} name={contactName(contacts[sample?.orderId||''])}/>
        <p className="p-op-how">El mensaje lo mandás vos: Rentia no le escribe a nadie. El nombre y el teléfono se los pedimos a tu tienda en el momento y no los guardamos.</p>
      </div>
    </div>
    <div className="p-card p-reveal" style={{margin:'16px 0'}}>
      <div className="p-cardHead p-cl-head"><div><h3>Tus mejores clientes</h3><span className="p-sub">{data.topShare===null?'Los que más te compraron en los últimos 12 meses.':`Los que más te compraron en los últimos 12 meses. Los 10 primeros son el ${Math.round(data.topShare*100)} % de lo que vendiste en tu tienda.`}</span></div>
        {canName&&!names&&<button type="button" className="p-btn p-small" onClick={showNames}><Eye className="p-i" aria-hidden="true"/><span>Ver los nombres</span></button>}</div>
      <ul className="p-cl-list p-cl-best">{data.best.slice(0,bestShown).map((person,index)=>row(person,index+1))}</ul>
      {data.best.length>bestShown&&<button type="button" className="p-linkBtn" onClick={()=>{setBestShown(bestShown+PAGE*2);if(names)void load(data.best.slice(0,bestShown+PAGE*2));}}>{`Ver ${Math.min(PAGE*2,data.best.length-bestShown)} más`}</button>}
    </div>
  </>;
}

const contactName=(contact:Contacts[string]|undefined)=>typeof contact==='object'?contact.name:null;

type RowProps={person:Row;rank?:number;contact:Contacts[string]|undefined;now:number;store:string;message:string;money:Money;canWrite:boolean;logo:boolean;onLoad:()=>void;onMark:(via:Via|null)=>void};
function PersonRow({person,rank,contact,now,store,message,money,canWrite,logo,onLoad,onMark}:RowProps) {
  const [open,setOpen]=useState(false),[asking,setAsking]=useState<Via|null>(null),seesProfit=useSeesProfit();
  const found=typeof contact==='object'?contact:null,name=found?.name||null,number=person.number||person.orderId;
  const written=person.mark,waiting=Boolean(written&&Date.parse(written.at)>Date.parse(person.lastAt)),text=fillRecoveryTemplate(message,{name,product:person.product,link:null,store});
  const whatsapp=found&&whatsappLink(found.phone,text),mail=found?.email?`mailto:${found.email}?subject=${encodeURIComponent(store)}&body=${encodeURIComponent(text)}`:null;
  const sale=person.link&&<a className="p-linkBtn" href={person.link} target="_blank" rel="noopener noreferrer"><span>{`Abrir en ${NAMES[person.provider]||'tu tienda'}`}</span><ArrowUpRight className="p-i" aria-hidden="true"/></a>;
  return <li className="p-ct-row p-cl-row">
    {rank?<b className="p-cl-rank">{rank}</b>:<ProductPhoto src={person.image}/>}
    <div className="p-ct-who">
      <b>{logo&&<img src={LOGOS[person.provider]} alt={NAMES[person.provider]||''}/>}{name?<span translate="no">{name}</span>:<span>{`Venta #${number}`}</span>}</b>
      <span>{person.product?<><span>Llevó</span> <span translate="no">{person.product}</span>{person.more>0&&<> <span>{`y ${person.more} más`}</span></>}</>:<span>{times(person.orders)}</span>}</span>
      <small><span>{`Última compra ${ago(person.lastAt,now)}`}</span>{person.product&&<> · <span>{times(person.orders)}</span></>}</small>
      {(person.outOfStock||person.bought||(written&&!waiting))&&<div className="p-ct-tags">
        {person.outOfStock&&!person.bought&&<span className="p-chip p-r">Lo que llevó está sin stock</span>}
        {person.bought&&<span className="p-chip p-g">{`Volvió después de tu mensaje: ${money(person.bought.total)} el ${shortDay(person.bought.at)}`}</span>}
        {written&&!waiting&&!person.bought&&<span className="p-chip p-n">{`Le escribiste el ${shortDay(written.at)}`}</span>}
      </div>}
    </div>
    <div className="p-ct-money"><b className="p-mono">{money(person.total)}</b>{!seesProfit?null:person.profit===null?<small>Falta cargar un costo</small>:<small className={person.profit>=0?'is-good':'is-bad'}>{person.profit>=0?`Te dejó ${money(person.profit)}`:`Perdiste ${money(-person.profit)}`}</small>}</div>
    {asking?<div className="p-ct-ask" role="group" aria-label="¿Se lo mandaste?"><b>¿Se lo mandaste?</b><button type="button" className="p-btn p-small p-primary" onClick={()=>{setAsking(null);setOpen(false);onMark(asking);}}>Sí, marcarlo</button><button type="button" className="p-btn p-small" onClick={()=>setAsking(null)}>No</button></div>
    :<div className="p-ct-act">
      {waiting&&written&&<><span className="p-ct-note">{`Le escribiste ${ago(written.at,now)}`}</span>{canWrite&&<button type="button" className="p-linkBtn" onClick={()=>onMark(null)}><Undo2 className="p-i" aria-hidden="true"/><span>Desmarcar</span></button>}</>}
      {!waiting&&canWrite&&(person.provider==='tiendanube'
        ?open?contact==='cargando'||!contact?<span className="p-ct-note" role="status">Buscando el contacto en tu tienda…</span>
          :contact==='error'?<><span className="p-ct-note">Tu tienda no nos respondió.</span><button type="button" className="p-btn p-small" onClick={onLoad}>Probar de nuevo</button>{sale}</>
          :<>{found!.marketing===false&&<span className="p-ct-note">No aceptó recibir promociones: mejor preguntale por su compra, sin ofertas.</span>}
            {whatsapp&&<a className="p-btn p-small p-ct-wa" href={whatsapp} target="_blank" rel="noopener noreferrer" onClick={()=>setAsking('whatsapp')}><MessageCircle className="p-i" aria-hidden="true"/><span>WhatsApp</span></a>}
            {mail&&<a className="p-btn p-small" href={mail} onClick={()=>setAsking('email')}><Mail className="p-i" aria-hidden="true"/><span>Mail</span></a>}
            {!whatsapp&&!mail&&<span className="p-ct-note">No dejó teléfono ni mail.</span>}{sale}</>
        :<button type="button" className="p-btn p-small" onClick={()=>{setOpen(true);if(!found)onLoad();}}><MessageCircle className="p-i" aria-hidden="true"/><span>Escribirle</span></button>
        :<>{sale}<button type="button" className="p-linkBtn" onClick={()=>setAsking('otro')}><Check className="p-i" aria-hidden="true"/><span>Ya le escribí</span></button></>)}
    </div>}
  </li>;
}

function CustomerMessage({message,onChange,canEdit,store,product,name}:{message:string;onChange:(message:string)=>void;canEdit:boolean;store:string;product:string|null;name:string|null}) {
  const [state,setState]=useState<'idle'|'saving'|'saved'|'error'>('idle'),timer=useRef<number|null>(null);
  useEffect(()=>()=>{if(timer.current)window.clearTimeout(timer.current);},[]);
  // Se guarda solo, un momento después de dejar de escribir.
  const change=(next:string)=>{
    onChange(next);setState('saving');
    if(timer.current)window.clearTimeout(timer.current);
    timer.current=window.setTimeout(()=>{void post('settings',{message:next}).then(async response=>{if(!response.ok)throw new Error();if(!next.trim())onChange((await response.json() as {message:string}).message);setState('saved');}).catch(()=>setState('error'));},900);
  };
  return <div className="p-card p-op-msg p-reveal">
    <div className="p-ct-msgHead"><h3>Tu mensaje</h3><small role="status">{state==='saving'?'Guardando…':state==='saved'?'Guardado':state==='error'?'No se pudo guardar':''}</small></div>
    <textarea value={message} readOnly={!canEdit} onChange={event=>change(event.target.value)} aria-label="Texto del mensaje" maxLength={MESSAGE_MAX} rows={5} translate="no"/>
    <p className="p-op-small"><span>Se completan solos:</span> <span translate="no">{'{nombre} {producto} {tienda}'}</span></p>
    <span className="p-op-small">Así le llega:</span>
    <div className="p-op-bubble" translate="no">{fillRecoveryTemplate(message,{name:name||'Ana',product,link:null,store})}</div>
  </div>;
}
