'use client';

import { useState, type ReactNode } from 'react';
import { Check, Mail, MessageCircle, Undo2 } from 'lucide-react';
import { cartAgeGroup, cartProvider, fillRecoveryTemplate, recoveryLabel, shortName, whatsappLink } from '../../lib/abandoned-carts';
import { INSIST_DAYS, MAX_MESSAGES, type CartMessages } from '../../lib/cart-messages';
import { cartOutOfStock, cartProfit, type CartNumbers } from '../../lib/cart-profit';
import type { CartsView } from '../../server/carts-view';
import { useSeesProfit } from '../../app/panel/shared';

// La lista de Carritos: a quién escribirle, a quién insistirle, quiénes compraron y los que no dejaron contacto.
export type OpenCart=CartsView['recent'][number];
export type Via='whatsapp'|'email'|'telefono'|'otro';
const VIA:Record<Via,string>={whatsapp:'por WhatsApp',email:'por mail',telefono:'por teléfono',otro:'por otro medio'};
const LOGOS={tiendanube:'/brands/tiendanube-icon.png',shopify:'/brands/shopify.svg'};
const PAGE=10,DAY=86_400_000;
const shortDay=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(value));
export function ago(value:string,now:number) {
  const minutes=Math.max(0,Math.round((now-Date.parse(value))/60000));
  if(minutes<60)return minutes<=1?'recién':`hace ${minutes} min`;
  const hours=Math.floor(minutes/60);
  if(hours<24)return `hace ${hours} h`;
  const days=Math.floor(hours/24);
  return days===1?'hace 1 día':`hace ${days} días`;
}
export const productOf=(cart:Pick<OpenCart,'items'>)=>cart.items.length?cart.items.length>1?`${cart.items[0].name} y ${cart.items.length-1} más`:cart.items[0].name:null;
const unitsOf=(units:number)=>units===1?'1 unidad':`${units} unidades`;
// El cupón es solo para los carritos de más de 7 días.
export const couponFor=(cart:Pick<OpenCart,'createdAt'>,messages:CartMessages,now:number)=>messages.coupon.on&&messages.coupon.code&&cartAgeGroup(cart.createdAt,now)==='viejos'?{code:messages.coupon.code,percent:messages.coupon.percent}:null;
export const messageFor=(cart:OpenCart,messages:CartMessages,kind:'first'|'second',store:string,now:number)=>fillRecoveryTemplate(messages[kind],{name:cart.contact?.name||null,product:productOf(cart),link:cart.contact?.recoveryUrl||null,store,coupon:couponFor(cart,messages,now)});

function reachedText(cart:OpenCart,money:(value:number)=>string) {
  if(cart.waitingOrder)return `Hizo la orden #${cart.waitingOrder} y todavía no la pagó.`;
  if(cart.reached==='pago')return 'Llegó hasta elegir cómo pagar.';
  if(cart.reached==='envio')return cart.shippingCost?`Eligió el envío (${money(cart.shippingCost)}) y no siguió al pago.`:'Eligió el envío y no siguió al pago.';
  if(cart.reached==='datos')return 'Dejó sus datos y no eligió envío.';
  return null;
}

type RowProps={cart:OpenCart;now:number;store:string;messages:CartMessages;numbers:CartNumbers;money:(value:number)=>string;canWrite:boolean;logo:boolean;onMark:(cart:OpenCart,via:Via|null)=>void};
function CartRow({cart,now,store,messages,numbers,money,canWrite,logo,onMark}:RowProps) {
  const [asking,setAsking]=useState<Via|null>(null),seesProfit=useSeesProfit();
  const who=shortName(cart.contact?.name||null),product=productOf(cart),written=Boolean(cart.contactedAt),count=cart.contactCount||0;
  const wait=written&&now-Date.parse(cart.contactedAt!)<INSIST_DAYS*DAY,canSend=canWrite&&cart.canContact&&!cart.waitingOrder&&(!written||(!wait&&count<MAX_MESSAGES));
  const message=messageFor(cart,messages,written?'second':'first',store,now),whatsapp=whatsappLink(cart.contact?.phone||null,message);
  const coupon=couponFor(cart,messages,now),profit=seesProfit?cartProfit(cart,numbers,coupon?.percent||0):null,missing=cartOutOfStock(cart,numbers),reached=reachedText(cart,money);
  const mail=cart.contact?.email?`mailto:${cart.contact.email}?subject=${encodeURIComponent(`Tu carrito en ${store}`)}&body=${encodeURIComponent(message)}`:null;
  return <li className={`p-ct-row ${!written&&cartAgeGroup(cart.createdAt,now)==='hoy'&&cart.canContact?'is-new':''}`}>
    <div className="p-ct-who">
      <b>{logo&&<img src={LOGOS[cartProvider(cart)]} alt={cartProvider(cart)==='shopify'?'Shopify':'Tiendanube'}/>}<span translate={who?'no':undefined}>{who||product||'Carrito'}</span></b>
      <span>{who&&product?`${product} · `:''}<span>{unitsOf(cart.units)}</span></span>
      {reached&&<small>{reached}</small>}
      {(cart.tries>1||cart.writtenBefore||missing.length>0||coupon)&&<div className="p-ct-tags">
        {missing.length>0&&<span className="p-chip p-r">Sin stock: no le escribas todavía</span>}
        {cart.tries>1&&<span className="p-chip p-c">{`Lo intentó ${cart.tries} veces`}</span>}
        {cart.writtenBefore&&<span className="p-chip p-n">{`Ya le escribiste el ${shortDay(cart.writtenBefore)}`}</span>}
        {coupon&&<span className="p-chip p-a">{`Va con cupón de ${coupon.percent} %`}</span>}
      </div>}
    </div>
    <div className="p-ct-money"><b className="p-mono">{money(cart.total)}</b>{profit!==null&&<small className={profit>=0?'is-good':'is-bad'}>{profit>=0?`Te quedan ${money(profit)}`:`Perdés ${money(-profit)}`}</small>}<small>{ago(cart.createdAt,now)}</small></div>
    {asking?<div className="p-ct-ask" role="group" aria-label="¿Se lo mandaste?"><b>¿Se lo mandaste?</b><button type="button" className="p-btn p-small p-primary" onClick={()=>{setAsking(null);onMark(cart,asking);}}>Sí, marcarlo</button><button type="button" className="p-btn p-small" onClick={()=>setAsking(null)}>No</button></div>
      :<div className="p-ct-act">
        {written&&<span className="p-ct-note">{count>1?`Le escribiste ${count} veces, la última ${ago(cart.contactedAt!,now)}`:cart.contactedBy==='Vos'?`Le escribiste ${ago(cart.contactedAt!,now)} ${VIA[(cart.contactedVia||'otro') as Via]}`:`Le escribieron ${ago(cart.contactedAt!,now)} ${VIA[(cart.contactedVia||'otro') as Via]}`}</span>}
        {canSend&&whatsapp&&<a className={`p-btn p-small ${missing.length?'':'p-ct-wa'}`} href={whatsapp} target="_blank" rel="noopener noreferrer" onClick={()=>setAsking('whatsapp')}><MessageCircle className="p-i" aria-hidden="true"/><span>{written?'Insistir por WhatsApp':'WhatsApp'}</span></a>}
        {canSend&&mail&&<a className="p-btn p-small" href={mail} onClick={()=>setAsking('email')}><Mail className="p-i" aria-hidden="true"/><span>{written&&!whatsapp?'Insistir por mail':'Mail'}</span></a>}
        {canSend&&!written&&<button type="button" className="p-linkBtn" onClick={()=>onMark(cart,'otro')}>Ya le escribí</button>}
        {canWrite&&written&&<button type="button" className="p-linkBtn" onClick={()=>onMark(cart,null)}><Undo2 className="p-i" aria-hidden="true"/><span>Desmarcar</span></button>}
      </div>}
  </li>;
}

function Group({title,note,carts,row}:{title:string;note?:string;carts:OpenCart[];row:(cart:OpenCart)=>ReactNode}) {
  const [shown,setShown]=useState(PAGE);
  if(!carts.length)return null;
  return <section className="p-ct-group"><h4><span>{title}</span> <b>{carts.length}</b></h4>{note&&<p>{note}</p>}
    <ul>{carts.slice(0,shown).map(row)}</ul>
    {carts.length>shown&&<button type="button" className="p-linkBtn" onClick={()=>setShown(value=>value+PAGE*2)}>{`Ver ${Math.min(PAGE*2,carts.length-shown)} más`}</button>}
  </section>;
}

type Tab='pending'|'contacted'|'bought'|'none';
export default function CartList({data,now,messages,numbers,money,onMark}:{data:CartsView;now:number;messages:CartMessages;numbers:CartNumbers;money:(value:number)=>string;onMark:(cart:OpenCart,via:Via|null)=>void}) {
  const [tab,setTab]=useState<Tab>('pending');
  const open=data.recent,reachable=open.filter(cart=>cart.canContact),pending=reachable.filter(cart=>!cart.contactedAt),contacted=reachable.filter(cart=>cart.contactedAt),none=open.filter(cart=>!cart.canContact);
  const both=new Set([...open,...data.bought].map(cart=>cartProvider(cart))).size>1;
  const group=(kind:'hoy'|'semana'|'viejos')=>pending.filter(cart=>!cart.waitingOrder&&cartAgeGroup(cart.createdAt,now)===kind);
  const insist=contacted.filter(cart=>!cart.waitingOrder&&(cart.contactCount||0)<MAX_MESSAGES&&now-Date.parse(cart.contactedAt!)>=INSIST_DAYS*DAY),others=contacted.filter(cart=>!insist.includes(cart));
  const row=(cart:OpenCart)=><CartRow key={cart.externalId} cart={cart} now={now} store={data.storeName} messages={messages} numbers={numbers} money={money} canWrite={data.canSeeContacts} logo={both} onMark={onMark}/>;
  const tabs:Array<[Tab,string,number]>=[['pending','Para escribirles',data.pendingContact],['contacted','Ya les escribiste',data.contacted],['bought','Compraron',data.recovered],...(data.unreachable?[['none','Sin contacto',data.unreachable] as [Tab,string,number]]:[])];
  return <div className="p-card p-reveal">
    <div className="p-cardHead" style={{marginBottom:10}}><div><h3>A quién escribirle</h3><span className="p-sub">{data.canSeeContacts?'Tocá WhatsApp o Mail y se abre con el mensaje listo. Lo mandás vos: Rentia no le escribe a nadie.':'Los datos de contacto los ven quienes pueden editar Ventas y clientes.'}</span></div></div>
    <div className="p-tabs p-ct-tabs" role="tablist" aria-label="Carritos">{tabs.map(([key,label,count])=><button key={key} type="button" role="tab" aria-selected={tab===key} className={tab===key?'p-on':undefined} onClick={()=>setTab(key)}><span>{label}</span> <b>{count}</b></button>)}</div>
    {tab==='pending'&&(pending.length?<>
      <Group title="De hoy" note="Cuanto antes les escribas, más chances." carts={group('hoy')} row={row}/>
      <Group title="Esta semana" carts={group('semana')} row={row}/>
      <Group title="De hace más de 7 días" note={messages.coupon.on&&messages.coupon.code?undefined:'Tienen menos chances: podés sumarles un cupón en el mensaje.'} carts={group('viejos')} row={row}/>
      <Group title="Les falta pagar la orden" note="No les hables del carrito: ya hicieron la orden y solo falta el pago." carts={pending.filter(cart=>cart.waitingOrder)} row={row}/>
    </>:<div className="p-empty">No queda nadie por contactar en este período.</div>)}
    {tab==='contacted'&&(contacted.length?<>
      <Group title="Para insistir" note="Les escribiste hace 2 días o más y no compraron. Un segundo mensaje alcanza: más ya molesta." carts={insist} row={row}/>
      <Group title="Esperando respuesta" carts={others} row={row}/>
    </>:<div className="p-empty">Todavía no contactaste a nadie en este período.</div>)}
    {tab==='bought'&&<>
      {data.bought.length?<ul className="p-ct-bought">{data.bought.map(cart=>{const who=shortName(cart.contact?.name||null),product=productOf(cart);return <li key={cart.externalId} className="p-ct-row is-bought">
        <div className="p-ct-who"><b><Check className="p-i" aria-hidden="true"/><span translate={who?'no':undefined}>{who||product||'Carrito'}</span></b><span>{recoveryLabel(cart.createdAt,cart.recovery)}</span><div className="p-ct-tags"><span className={`p-chip ${cart.byMessage?'p-g':'p-n'}`}>{cart.byMessage?'Compró después de tu mensaje':'Compró sin mensaje'}</span></div></div>
        <div className="p-ct-money"><b className="p-mono">{money(cart.recovery.amount)}</b></div>
      </li>;})}</ul>:<div className="p-empty">Ninguna persona de este período volvió a comprar todavía.</div>}
      <p className="p-op-how">Contamos una compra solo si la hizo la misma persona, con el mismo mail o teléfono. Es de tu mensaje si pagó hasta 14 días después de que le escribiste.</p>
    </>}
    {tab==='none'&&<><p className="p-op-how">{none.some(cart=>cartProvider(cart)==='shopify')?'Shopify no comparte el mail ni el teléfono del comprador, así que solo vemos qué dejaron.':'No tienen un contacto guardado: no lo dejaron o ya pasaron los 90 días y lo borramos.'}</p><Group title="Sin datos para escribirles" carts={none} row={row}/></>}
  </div>;
}
