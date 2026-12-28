'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import '../../app/panel/area-cuenta.css';

// Hoja de "Descargar PDF" de Informes: blanca y limpia, para mandar al contador o al socio. En pantalla
// no se ve; al imprimir sale solo esta hoja (sin menú, barra de arriba, botón de Renti ni fondo oscuro).
// Va fuera del panel (portal en <body>) para que la regla de impresión pueda esconder todo lo demás.
const noSubscription=()=>()=>undefined;
export type ReportPrintData={
  title:string;period:string;channel:string;compared:string|null;
  hero:{label:string;value:string;detail:string;past?:string};
  kpis:Array<{label:string;value:string;past?:string}>;
  kept:string|null;notes:string[];
  lines:Array<{label:string;value:string;share:string;past?:string;total:boolean;negative:boolean}>;
  channels:Array<{label:string;orders:number;revenue:string;costs:string;left:string;negative:boolean}>;
  // Lo que se resta después de los canales para llegar a la ganancia; el último renglón es el total.
  after:Array<{label:string;value:string;negative:boolean}>;
  products:Array<{name:string;units:number;margin:string;left:string;negative:boolean}>;
  campaigns:Array<{name:string;platform:string;spend:string;left:string;negative:boolean}>;
};

// Moneda en la que el panel muestra los números (la misma que elegiste arriba).
const CURRENCY_LINE:Record<string,string>={ARS:'Números en pesos',USD:'Números en dólares',EUR:'Números en euros'};
const tone=(negative:boolean,base='p-cd-r')=>`${base}${negative?' p-cd-neg':''}`;

export default function ReportPrintSheet({data,storeName,currency}:{data:ReportPrintData;storeName?:string;currency?:string}) {
  const client=useSyncExternalStore(noSubscription,()=>true,()=>false);
  const [host]=useState<HTMLElement|null>(()=>{if(typeof document==='undefined')return null;const element=document.createElement('div');element.className='p-cd-printRoot';return element;});
  useEffect(()=>{if(!host)return;document.body.appendChild(host);return()=>{host.remove();};},[host]);
  if(!client||!host)return null;
  const today=new Intl.DateTimeFormat('es-AR',{dateStyle:'short'}).format(new Date());
  // "Tu tienda" es el nombre provisorio mientras carga la cuenta: en la hoja no suma.
  const store=storeName&&storeName.trim()&&storeName!=='Tu tienda'?storeName.trim():null;
  const currencyLine=currency?CURRENCY_LINE[currency]:undefined;
  return createPortal(<div className="p-cd-sheet">
    <div className="p-cd-sheetTop">
      <div><div className="p-cd-brand"><i/>Rentia</div><h3>{data.title}</h3><small>{store&&<><span translate="no">{store}</span> · </>}<span>{data.period}</span> · <span>{data.channel}</span></small></div>
      <small className="p-cd-sheetMeta">Hecho el {today}{currencyLine&&<><br/>{currencyLine}</>}</small>
    </div>
    {/* Una pérdida va en rojo, igual que en el panel. */}
    <div className="p-cd-sheetKpis">
      <div><span>{data.hero.label}</span><b className={/^[−-]/.test(data.hero.value)?'p-cd-neg':undefined}>{data.hero.value}</b><span>{data.hero.detail}</span>{data.hero.past&&<span>{`Antes: ${data.hero.past}`}</span>}</div>
      {data.kpis.map(kpi=><div key={kpi.label}><span>{kpi.label}</span><b>{kpi.value}</b>{kpi.past&&<span>{`Antes: ${kpi.past}`}</span>}</div>)}
      <div><span>Te quedó de lo vendido</span><b>{data.kept||'—'}</b></div>
    </div>
    {data.compared&&<p className="p-cd-sheetNote">{`«Antes» es ${data.compared}.`}</p>}
    {data.notes.length>0&&<div className="p-cd-sheetWarn"><b>Tené en cuenta</b><ul>{data.notes.map(note=><li key={note}>{note}</li>)}</ul></div>}
    <h4>A dónde fue la plata</h4>
    <table><thead><tr><th>Concepto</th><th className="p-cd-r">Monto</th><th className="p-cd-r">% de lo vendido</th>{data.compared&&<th className="p-cd-r">Período anterior</th>}</tr></thead>
      <tbody>{data.lines.map(line=><tr key={line.label} className={line.total?'p-cd-total':undefined}><td>{line.label}</td><td className={tone(line.negative)}>{line.value}</td><td className="p-cd-r">{line.share}</td>{data.compared&&<td className="p-cd-r">{line.past}</td>}</tr>)}</tbody>
    </table>
    {data.channels.length>0&&<>
      <h4>Qué dejó cada canal</h4>
      <table><thead><tr><th>Canal</th><th className="p-cd-r">Órdenes</th><th className="p-cd-r">Facturación</th><th className="p-cd-r">Costos</th><th className="p-cd-r">Lo que dejó</th></tr></thead>
        <tbody>{data.channels.map(row=><tr key={row.label}><td>{row.label}</td><td className="p-cd-r">{row.orders.toLocaleString('es-AR')}</td><td className="p-cd-r">{row.revenue}</td><td className="p-cd-r">{row.costs}</td><td className={tone(row.negative)}>{row.left}</td></tr>)}
          {data.after.map((row,index)=><tr key={row.label} className={index===data.after.length-1?'p-cd-total':undefined}><td colSpan={4}>{row.label}</td><td className={tone(row.negative)}>{row.value}</td></tr>)}</tbody>
      </table>
    </>}
    {data.products.length>0&&<>
      <h4>Productos que más dejaron (antes de publicidad)</h4>
      <table><thead><tr><th>Producto</th><th className="p-cd-r">Unidades</th><th className="p-cd-r">Margen</th><th className="p-cd-r">Lo que dejó</th></tr></thead>
        <tbody>{data.products.map((row,index)=><tr key={index}><td translate="no">{row.name}</td><td className="p-cd-r">{row.units.toLocaleString('es-AR')}</td><td className="p-cd-r">{row.margin}</td><td className={tone(row.negative)}>{row.left}</td></tr>)}</tbody>
      </table>
    </>}
    {data.campaigns.length>0&&<>
      <h4>Campañas que más dejaron (después de pagar la publicidad)</h4>
      <table><thead><tr><th>Campaña</th><th>Plataforma</th><th className="p-cd-r">Inversión</th><th className="p-cd-r">Ganancia estimada</th></tr></thead>
        <tbody>{data.campaigns.map((row,index)=><tr key={index}><td translate="no">{row.name}</td><td>{row.platform}</td><td className="p-cd-r">{row.spend}</td><td className={tone(row.negative)}>{row.left}</td></tr>)}</tbody>
      </table>
    </>}
    <div className="p-cd-sheetFoot"><span>Rentia · la ganancia real de tu tienda</span><span>{data.title}</span></div>
  </div>,host);
}
