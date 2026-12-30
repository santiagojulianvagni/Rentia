'use client';

// Pantalla que se puede tocar de la página "Carritos abandonados". Datos ilustrativos. Sigue al panel
// (components/panel/abandoned-carts.tsx, cart-list.tsx y cart-message.tsx): a quién escribirle por orden de urgencia,
// el mensaje editable, hasta dónde llegó cada persona y quién compró después. El mensaje lo manda la tienda.
import './carritos-abandonados.css';
import { useState } from 'react';
import { Check, Mail, MessageCircle, Undo2 } from 'lucide-react';

type Tab='pending'|'contacted'|'bought'|'none';
type Cart={id:string;name:string;product:string;units:number;total:number;left:number;ago:string;group:'De hoy'|'Esta semana'|'De hace más de 7 días';reached:string;phone:boolean;tries?:number};
const CARTS:Cart[]=[
  {id:'c1',name:'Lucía M.',product:'Kit rutina de noche y 1 más',units:2,total:48800,left:16800,ago:'hace 2 h',group:'De hoy',reached:'Llegó hasta elegir cómo pagar.',phone:true,tries:2},
  {id:'c2',name:'Martina G.',product:'Sérum vitamina C',units:1,total:24800,left:12120,ago:'hace 5 h',group:'De hoy',reached:'Eligió el envío ($\u00a05.900) y no siguió al pago.',phone:false},
  {id:'c3',name:'Sofía R.',product:'Kit rutina de noche',units:1,total:38900,left:14900,ago:'hace 2 días',group:'Esta semana',reached:'Eligió el envío ($\u00a05.900) y no siguió al pago.',phone:true},
  {id:'c4',name:'Camila P.',product:'Crema niacinamida y 2 más',units:3,total:63200,left:30080,ago:'hace 9 días',group:'De hace más de 7 días',reached:'Dejó sus datos y no eligió envío.',phone:true},
];
const GROUPS=['De hoy','Esta semana','De hace más de 7 días'] as const;
// El mes completo (últimos 30 días): 64 carritos sin pagar y 412 ventas pagas de la tienda.
const OPEN=64,VALUE=2140000,PAID=412,PENDING=49,WRITTEN=9,NONE=6,BOUGHT=9,PENDING_VALUE=1655000;
const STEPS=[['Dejaron sus datos y no eligieron envío',9],['Eligieron el envío y no el pago',34],['Llegaron a elegir cómo pagar',15]] as const;
const TOP=[['Kit rutina de noche',622400,14],['Sérum vitamina C',297600,11],['Protector solar FPS 50',193700,9]] as const;
const TEMPLATE='¡Hola {nombre}! Vi que te quedó {producto} en el carrito de {tienda}. ¿Te ayudo a terminar la compra? {link}';
const COUPON=10;
const money=(value:number)=>`$\u00a0${Math.round(value).toLocaleString('es-AR')}`;

export default function AbandonedCartsDemo() {
  const [tab,setTab]=useState<Tab>('pending');
  const [asking,setAsking]=useState<string|null>(null);
  const [marks,setMarks]=useState<string[]>([]);
  const [text,setText]=useState(TEMPLATE);
  const [coupon,setCoupon]=useState(false);
  const messageFor=(cart:Cart)=>`${text.replaceAll('{nombre}',cart.name.split(' ')[0]).replaceAll('{producto}',cart.product).replaceAll('{tienda}','Tu Tienda').replaceAll('{link}','tutienda.com.ar/carrito')}${coupon&&cart.group==='De hace más de 7 días'?` Te dejo un ${COUPON} % con el código VUELVE10.`:''}`;
  const tabs:[Tab,string,number][]=[['pending','Para escribirles',PENDING-marks.length],['contacted','Ya les escribiste',WRITTEN+marks.length],['bought','Compraron',BOUGHT],['none','Sin contacto',NONE]];
  const row=(cart:Cart)=>{
    const written=marks.includes(cart.id),old=coupon&&cart.group==='De hace más de 7 días';
    return <li key={cart.id}>
      <div>
        <span className="caWho">{cart.name}{cart.tries&&<i className="pnState p">Lo intentó {cart.tries} veces</i>}{old&&<i className="pnState a">Va con cupón de {COUPON} %</i>}</span>
        {cart.product} · {cart.units===1?'1 unidad':`${cart.units} unidades`}
        <small className="caMeta">{cart.reached}</small>
      </div>
      <div className="caMoney"><b>{money(cart.total)}</b><small>Te quedan {money(cart.left-(old?cart.total*COUPON/100:0))}</small><small className="caMeta">{cart.ago}</small></div>
      {asking===cart.id?<div className="caSent" role="group" aria-label="¿Se lo mandaste?"><b>Se abre tu {cart.phone?'WhatsApp':'mail'} con el mensaje listo. Lo mandás vos:</b><p className="caMsg">{messageFor(cart)}</p>
          <span className="caActions"><button type="button" className="main" onClick={()=>{setMarks(list=>[...list,cart.id]);setAsking(null);}}>Sí, se lo mandé</button><button type="button" onClick={()=>setAsking(null)}>No</button></span></div>
        :<span className="caActions">{written?<><small className="caMeta">Le escribiste recién {cart.phone?'por WhatsApp':'por mail'}</small><button type="button" onClick={()=>setMarks(list=>list.filter(id=>id!==cart.id))}><Undo2 aria-hidden="true"/>Desmarcar</button></>
          :<>{cart.phone&&<button type="button" className="main" onClick={()=>setAsking(cart.id)}><MessageCircle aria-hidden="true"/>WhatsApp</button>}<button type="button" onClick={()=>setAsking(cart.id)}><Mail aria-hidden="true"/>Mail</button></>}</span>}
    </li>;
  };
  const pending=CARTS.filter(cart=>!marks.includes(cart.id)),contacted=CARTS.filter(cart=>marks.includes(cart.id));
  return <div className="pnDemo">
    <div className="pnDemoBar"><b>Carritos abandonados</b><span>Últimos 30 días</span></div>
    <div className="caKpis">
      <div className="c"><small>Para escribirles</small><b>{PENDING-marks.length} personas</b><span>{money(PENDING_VALUE-contacted.reduce((sum,cart)=>sum+cart.total,0))} en sus carritos</span></div>
      <div className="r"><small>Plata sin cobrar</small><b>{money(VALUE)}</b><span>Si compraran todos, te quedarían {money(842000)}</span></div>
      <div className="g"><small>Recuperado con tus mensajes</small><b>{money(214300)}</b><span>Otras 3 compraron sin mensaje: {money(96500)}</span></div>
      <div><small>Tasa de abandono</small><b>{Math.round(OPEN/(OPEN+PAID)*100)} %</b><span>Período anterior: 16 %</span></div>
    </div>
    <div className="caGrid">
      <section className="caBox" aria-label="A quién escribirle">
        <h3>A quién escribirle</h3>
        <div className="caTabs" role="tablist" aria-label="Carritos">{tabs.map(([key,label,count])=><button key={key} type="button" role="tab" aria-selected={tab===key} className={tab===key?'on':''} onClick={()=>{setTab(key);setAsking(null);}}>{label} <b>{count}</b></button>)}</div>
        {tab==='pending'&&(pending.length?GROUPS.map(group=>{const list=pending.filter(cart=>cart.group===group);return list.length>0&&<div key={group}><h4>{group}</h4>{group==='De hoy'&&<p className="caMeta">Cuanto antes les escribas, más chances.</p>}<ul className="caList">{list.map(row)}</ul></div>;}):<p className="caEmpty">Listo: les escribiste a todos los de este ejemplo.</p>)}
        {tab==='contacted'&&(contacted.length?<ul className="caList">{contacted.map(row)}</ul>:<p className="caEmpty">Tocá WhatsApp o Mail en un carrito y lo ves acá. A los 2 días, si no compró, Rentia te propone insistir una sola vez más.</p>)}
        {tab==='bought'&&<><ul className="caList">{([['Valentina D.','Compró al día siguiente','$\u00a077.800',true],['Agustina L.','Compró a las 3 horas','$\u00a031.400',true],['Paula T.','Compró a los 2 días','$\u00a038.900',false]] as const).map(([name,when,total,mine])=><li key={name}><div><span className="caWho"><Check aria-hidden="true"/>{name}<i className={`pnState ${mine?'g':'p'}`}>{mine?'Compró después de tu mensaje':'Compró sin mensaje'}</i></span>{when}</div><div className="caMoney"><b>{total}</b></div></li>)}</ul><p className="caMeta">Contamos una compra solo si la hizo la misma persona, con el mismo mail o teléfono.</p></>}
        {tab==='none'&&<><ul className="caList"><li><div><span className="caWho">Protector solar FPS 50</span>2 unidades<small className="caMeta">Shopify no comparte el mail ni el teléfono del comprador, así que solo ves qué dejó.</small></div><div className="caMoney"><b>{money(33800)}</b></div></li></ul></>}
      </section>
      <div className="caSide">
        <section className="caBox"><h3>Tu mensaje</h3><textarea value={text} onChange={event=>setText(event.target.value)} rows={5} maxLength={600} aria-label="Texto del mensaje"/>
          <small className="caMeta">Se completan solos: {'{nombre} {producto} {link} {tienda}'}</small>
          <label className="caSwitch"><input type="checkbox" checked={coupon} onChange={event=>setCoupon(event.target.checked)}/>Sumar un cupón a los de más de 7 días</label></section>
        <section className="caBox"><h3>Dónde se frenan</h3>{STEPS.map(([label,count])=><div className="caStep" key={label}><span>{label}</span><b>{count}</b><i><u style={{width:`${count/58*100}%`}}/></i></div>)}<p className="caMeta">La mayoría se frena después de ver el envío: revisá cuánto cuesta y cuánto tarda.</p></section>
        <section className="caBox"><h3>Qué dejan en el carrito</h3>{TOP.map(([name,value,carts])=><div className="caStep r" key={name}><span>{name}</span><b>{money(value)}</b><i><u style={{width:`${value/TOP[0][1]*100}%`}}/></i><small className="caMeta">En {carts} carritos</small></div>)}</section>
      </div>
    </div>
    <small className="pnNote">Vista ilustrativa con datos de ejemplo: cambiá el mensaje, sumá un cupón o escribile a alguien. Rentia no le escribe a nadie por su cuenta.</small>
  </div>;
}
