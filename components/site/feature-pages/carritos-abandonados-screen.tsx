'use client';

// Pantalla que se puede tocar de la página "Carritos abandonados". Datos ilustrativos.
// Copia lo que hace el panel: monto y tasa de abandono, a quién escribirle (WhatsApp o email con
// el mensaje listo, que manda la persona, no Rentia), marca de contactado para todo el equipo y
// los productos que aparecen en más carritos.
import './carritos-abandonados.css';
import { useState } from 'react';
import { Mail, MessageCircle, Phone, Undo2 } from 'lucide-react';

type Contacted={by:string;via:string;ago:string};
type Cart={id:string;name:string|null;channel:'Tiendanube'|'Shopify';when:string;items:[string,number,number][];phone:boolean;email:boolean;contacted:Contacted|null};
const CARTS:Cart[]=[
  {id:'c1',name:'Lucía M.',channel:'Tiendanube',when:'Hoy 10:42',items:[['Kit rutina de noche',1,38900],['Agua micelar 400 ml',1,9900]],phone:true,email:true,contacted:null},
  {id:'c2',name:'Martina G.',channel:'Tiendanube',when:'Hoy 08:15',items:[['Sérum vitamina C',1,24800]],phone:false,email:true,contacted:null},
  {id:'c3',name:null,channel:'Shopify',when:'Hoy 01:30',items:[['Protector solar FPS 50',2,14900]],phone:false,email:false,contacted:null},
  {id:'c4',name:'Sofía R.',channel:'Tiendanube',when:'18 dic 22:07',items:[['Kit rutina de noche',1,38900]],phone:true,email:true,contacted:null},
  {id:'c5',name:'Camila P.',channel:'Tiendanube',when:'18 dic 19:51',items:[['Crema niacinamida',1,21500],['Sérum vitamina C',1,24800],['Protector solar FPS 50',1,14900]],phone:true,email:true,contacted:null},
  {id:'c6',name:'Valentina D.',channel:'Tiendanube',when:'17 dic 21:33',items:[['Kit rutina de noche',2,38900]],phone:true,email:true,contacted:{by:'Paula',via:'WhatsApp',ago:'hace 1 día'}},
  {id:'c7',name:'Agustina L.',channel:'Tiendanube',when:'16 dic 11:20',items:[['Agua micelar 400 ml',1,9900],['Crema niacinamida',1,21500]],phone:false,email:true,contacted:{by:'Vos',via:'email',ago:'hace 2 días'}},
];
// Del mes completo (últimos 30 días): 64 carritos sin pagar y 412 órdenes pagas de la tienda.
const OPEN_CARTS=64, OPEN_VALUE=2140000, PAID_ORDERS=412;
const OTHER_CONTACTED_OPEN=13, RECOVERED=6, RECOVERED_VALUE=214300;
const TOP:{name:string;carts:number;units:number;value:number}[]=[
  {name:'Kit rutina de noche',carts:14,units:16,value:622400},
  {name:'Sérum vitamina C',carts:11,units:12,value:297600},
  {name:'Protector solar FPS 50',carts:9,units:13,value:193700},
  {name:'Crema niacinamida',carts:8,units:9,value:193500},
  {name:'Agua micelar 400 ml',carts:6,units:8,value:79200},
];
// Plata en carritos abandonados por día, últimas dos semanas (miles de pesos).
const DAYS=[52,88,61,140,97,73,118,64,59,131,170,92,86,142];
const money=(value:number)=>`$\u00a0${Math.round(value).toLocaleString('es-AR')}`;
const totalOf=(cart:Cart)=>cart.items.reduce((sum,[,quantity,price])=>sum+quantity*price,0);
const unitsOf=(cart:Cart)=>cart.items.reduce((sum,[,quantity])=>sum+quantity,0);
const messageFor=(cart:Cart)=>`¡Hola ${cart.name?.split(' ')[0]}! Te escribimos de Tu Tienda. Vimos que dejaste productos en tu carrito. Podés terminar tu compra acá: `;

export default function AbandonedCartsDemo() {
  const [view,setView]=useState<'contact'|'products'>('contact');
  const [tab,setTab]=useState<'pending'|'contacted'>('pending');
  const [marks,setMarks]=useState<Record<string,Contacted|null>>(()=>Object.fromEntries(CARTS.map(cart=>[cart.id,cart.contacted])));
  const [sent,setSent]=useState<{cart:Cart;via:string}|null>(null);

  const contactedOpen=OTHER_CONTACTED_OPEN+CARTS.filter(cart=>marks[cart.id]).length;
  const pendingCount=OPEN_CARTS-contactedOpen;
  const list=CARTS.filter(cart=>tab==='pending'?!marks[cart.id]:Boolean(marks[cart.id]));
  const pendingVisible=CARTS.filter(cart=>!marks[cart.id]).length;
  const maxCarts=Math.max(...TOP.map(item=>item.carts));
  const maxDay=Math.max(...DAYS);

  function mark(cart:Cart,via:string|null) {
    setMarks(current=>({...current,[cart.id]:via?{by:'Vos',via,ago:'recién'}:null}));
    setSent(via==='WhatsApp'||via==='email'?{cart,via}:null);
  }

  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Carritos abandonados</b><span>Últimos 30 días</span>
      <div className="pnSeg">
        <button type="button" aria-pressed={view==='contact'} className={view==='contact'?'on':''} onClick={()=>setView('contact')}>A quién escribirle</button>
        <button type="button" aria-pressed={view==='products'} className={view==='products'?'on':''} onClick={()=>setView('products')}>Qué se abandona</button>
      </div>
    </div>

    <div className="caKpis">
      <div className="r"><small>Plata en carritos abandonados</small><b>{money(OPEN_VALUE)}</b><span>{OPEN_CARTS} carritos sin pagar</span></div>
      <div><small>Tasa de abandono</small><b>{Math.round(OPEN_CARTS/(OPEN_CARTS+PAID_ORDERS)*100)} %</b><span>De cada 100 compras que llegaron al checkout</span></div>
      <div><small>Falta contactar</small><b>{pendingCount}</b><span>{contactedOpen+RECOVERED} ya contactados</span></div>
      <div className="g"><small>Recuperados después del mensaje</small><b>{RECOVERED}</b><span>{money(RECOVERED_VALUE)} en ventas</span></div>
    </div>

    <p className="pnHurt"><b>Un producto se repite:</b> el Kit rutina de noche está en 14 de los 64 carritos ({money(622400)}). Antes de escribirle a cada comprador, revisá su precio, el costo de envío o sus fotos.</p>

    {view==='contact'?<>
      <div className="caTabs" role="tablist" aria-label="Carritos">
        <button type="button" role="tab" aria-selected={tab==='pending'} className={tab==='pending'?'on':''} onClick={()=>setTab('pending')}>Para contactar ({pendingVisible})</button>
        <button type="button" role="tab" aria-selected={tab==='contacted'} className={tab==='contacted'?'on':''} onClick={()=>setTab('contacted')}>Contactados ({CARTS.length-pendingVisible})</button>
      </div>
      {sent&&<div className="caSent" role="status">
        <b>Se abre tu {sent.via==='WhatsApp'?'WhatsApp':'mail'} con este mensaje, listo para enviar:</b>
        <p className="caMsg">{messageFor(sent.cart)}<u>tutienda.com.ar/checkout/…</u> Si tenés alguna duda, contanos.</p>
        <span>Lo mandás vos. El carrito quedó marcado como contactado para todo el equipo y pasó a “Contactados”.</span>
      </div>}
      {list.length?<ul className="caList">{list.map(cart=>{const contacted=marks[cart.id];return <li key={cart.id}>
        <div>
          <span className="caWho">{cart.name??'Comprador sin contacto'}{contacted?<i className="pnState g">Contactado por {contacted.by} vía {contacted.via} · {contacted.ago}</i>:cart.name?<i className="pnState a">Sin contactar</i>:<i className="pnState p">Sin datos de contacto</i>}</span>
          {cart.items.map(([name,quantity])=>quantity>1?`${name} ×${quantity}`:name).join(', ')}
          <small className="caMeta">{cart.when} · {unitsOf(cart)} {unitsOf(cart)===1?'unidad':'unidades'}</small>
          {cart.channel==='Shopify'&&<small className="caMeta">Shopify no comparte el contacto del comprador: ves el monto y los productos.</small>}
          <span className="caActions">
            {!contacted&&cart.phone&&<button type="button" onClick={()=>mark(cart,'WhatsApp')}><MessageCircle aria-hidden="true"/>WhatsApp</button>}
            {!contacted&&cart.email&&<button type="button" onClick={()=>mark(cart,'email')}><Mail aria-hidden="true"/>Email</button>}
            {!contacted&&<button type="button" onClick={()=>mark(cart,cart.phone?'teléfono':'otro medio')}><Phone aria-hidden="true"/>Ya lo contacté</button>}
            {contacted&&<button type="button" onClick={()=>mark(cart,null)}><Undo2 aria-hidden="true"/>Desmarcar</button>}
          </span>
        </div>
        <b>{money(totalOf(cart))}</b>
      </li>;})}</ul>
      :<p className="caEmpty">{tab==='pending'?'No queda nadie por contactar en esta lista.':'Todavía no contactaste a nadie.'}</p>}
    </>:<>
      <div className="caTop" role="table" aria-label="Productos en más carritos">
        <div className="caTopRow caTopHead" role="row">
          <span role="columnheader">Producto</span>
          <span role="columnheader">Carritos</span>
          <span role="columnheader">Unidades</span>
          <span role="columnheader">Importe</span>
        </div>
        {TOP.map(item=><div key={item.name} className="caTopRow" role="row">
          <span role="rowheader"><b>{item.name}</b><span className="caBar" aria-hidden="true"><i style={{width:`${item.carts/maxCarts*100}%`}}/></span></span>
          <span role="cell">{item.carts}</span>
          <span role="cell">{item.units}</span>
          <span role="cell">{money(item.value)}</span>
        </div>)}
      </div>
      <p className="caMeta" style={{marginTop:14}}>Plata en carritos abandonados por día, últimas dos semanas:</p>
      <div className="caDays" role="img" aria-label="Barras por día: el pico fue de 170 mil pesos">{DAYS.map((value,index)=><i key={index} style={{height:`${value/maxDay*100}%`}}/>)}</div>
      <div className="caDaysFoot"><span>6 dic</span><span>19 dic</span></div>
    </>}
    <small className="pnNote">Vista ilustrativa con datos de ejemplo. En Rentia, WhatsApp y Email abren tu app con el mensaje listo: Rentia no le escribe a nadie por su cuenta.</small>
  </div>;
}
