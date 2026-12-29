'use client';

import { useState } from 'react';
import { MIN_ELIGIBLE } from '../../lib/customer-people';
import { ProductPhoto } from './product-parts';
import type { PeopleView } from '../../server/customers-view';

// Con qué producto entran los clientes nuevos (y cuántos de ellos vuelven) y qué llevan los que ya te compraron.
type Data=PeopleView['products'];
const PAGE=5;
const ofHundred=(part:number,total:number)=>Math.round(part/total*100);

function List({rows,max}:{rows:Array<{name:string;image:string|null;value:number;text:string;note:string|null}>;max:number}) {
  const [all,setAll]=useState(false);
  return <><ul className="p-cl-prods">{rows.slice(0,all?rows.length:PAGE).map((row,index)=><li key={`${row.name}${index}`}>
    <ProductPhoto src={row.image}/>
    <div><b translate="no" title={row.name}>{row.name}</b><div className="p-barTrack"><i style={{width:`${max?row.value/max*100:0}%`}}/></div><small><span>{row.text}</span>{row.note&&<> · <span>{row.note}</span></>}</small></div>
  </li>)}</ul>{rows.length>PAGE&&<button type="button" className="p-linkBtn" onClick={()=>setAll(!all)}>{all?'Ver menos':`Ver ${rows.length-PAGE} más`}</button>}</>;
}

export default function CustomerProducts({data,since}:{data:Data;since:string}) {
  if(!data.entry.length&&!data.repeat.length)return null;
  const start=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${since}T12:00:00Z`));
  const {best,rate}=data;
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><h3>Qué compran</h3><span className="p-sub">{`Desde el ${start}, en tu tienda.`}</span></div></div>
    {best&&rate!==null&&<p className="p-cl-verdict"><span translate="no">{best.name}</span>: <span>{`de cada 100 que entran con este producto, vuelven ${ofHundred(best.back,best.eligible)}. En toda tu tienda vuelven ${Math.round(rate*100)}. Es un buen producto para tus anuncios.`}</span></p>}
    <div className="p-cl-worth">
      <section><h4>Con qué entran los nuevos</h4>
        <List max={data.entry[0]?.customers||0} rows={data.entry.map(row=>({name:row.name,image:row.image,value:row.customers,text:row.customers===1?'1 cliente':`${row.customers.toLocaleString('es-AR')} clientes`,note:row.eligible>=MIN_ELIGIBLE?row.back?`vuelven ${Math.max(1,ofHundred(row.back,row.eligible))} de cada 100`:'todavía no volvió ninguno':null}))}/>
      </section>
      <section><h4>Qué llevan los que vuelven</h4>
        {data.repeat.length?<List max={data.repeat[0].orders} rows={data.repeat.map(row=>({name:row.name,image:row.image,value:row.orders,text:row.orders===1?'1 compra':`${row.orders.toLocaleString('es-AR')} compras`,note:`${row.units.toLocaleString('es-AR')} ${row.units===1?'unidad':'unidades'}`}))}/>:<p className="p-sub">Todavía nadie volvió a comprar.</p>}
      </section>
    </div>
  </div>;
}
