'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { shareOfSales } from '../../lib/plain-labels';
import '../../app/panel/area-cuenta.css';

// Hoja de "Imprimir / PDF" de Informes: blanca y limpia, para mandar al contador o al socio. En pantalla
// no se ve; al imprimir sale solo esta hoja (sin menú, barra de arriba, botón de Renti ni fondo oscuro).
// Va fuera del panel (portal en <body>) para que la regla de impresión pueda esconder todo lo demás.
type Kpi={label:string;value:string;detail?:string};
const noSubscription=()=>()=>undefined;
export type ReportPrintData={
  title:string;subtitle:string;
  hero:Kpi;kpis:Kpi[];
  revenue:number;costs:ReadonlyArray<readonly [string,number]>;
  products:Array<{name:string;units:number;margin:number;profit:number;currency:string}>;
};

// Moneda en la que el panel muestra los números (la misma que elegiste arriba).
const CURRENCY_LINE:Record<string,string>={ARS:'Números en pesos',USD:'Números en dólares',EUR:'Números en euros'};

export default function ReportPrintSheet({data,money,storeName,currency}:{data:ReportPrintData;money:(value:number,currency?:string)=>string;storeName?:string;currency?:string}) {
  const client=useSyncExternalStore(noSubscription,()=>true,()=>false);
  const [host]=useState<HTMLElement|null>(()=>{if(typeof document==='undefined')return null;const element=document.createElement('div');element.className='p-cd-printRoot';return element;});
  useEffect(()=>{if(!host)return;document.body.appendChild(host);return()=>{host.remove();};},[host]);
  if(!client||!host)return null;
  const today=new Intl.DateTimeFormat('es-AR',{dateStyle:'short'}).format(new Date());
  const pct=(value:number)=>`${value.toLocaleString('es-AR',{maximumFractionDigits:1})}%`;
  // "Tu tienda" es el nombre provisorio mientras carga la cuenta: en la hoja no suma.
  const store=storeName&&storeName.trim()&&storeName!=='Tu tienda'?storeName.trim():null;
  const currencyLine=currency?CURRENCY_LINE[currency]:undefined;
  return createPortal(<div className="p-cd-sheet">
    <div className="p-cd-sheetTop">
      <div><div className="p-cd-brand"><i/>Rentia</div><h3>{data.title}</h3><small>{store?`${store} · `:''}{data.subtitle}</small></div>
      <small className="p-cd-sheetMeta">Hecho el {today}{currencyLine&&<><br/>{currencyLine}</>}</small>
    </div>
    {/* Una pérdida (el monto ya viene con el signo menos) va en rojo, igual que en el panel. */}
    <div className="p-cd-sheetKpis">
      <div><span>{data.hero.label}</span><b className={/^[−-]/.test(data.hero.value)?'p-cd-neg':undefined}>{data.hero.value}</b>{data.hero.detail&&<span>{data.hero.detail}</span>}</div>
      {data.kpis.map(kpi=><div key={kpi.label}><span>{kpi.label}</span><b>{kpi.value}</b></div>)}
    </div>
    <h4>A dónde fue la plata</h4>
    <table><thead><tr><th>Concepto</th><th className="p-cd-r">Monto</th><th className="p-cd-r">% de lo vendido</th></tr></thead>
      <tbody>{data.costs.map(([label,value])=><tr key={label}><td>{label}</td><td className="p-cd-r">{money(value)}</td><td className="p-cd-r">{(()=>{const share=shareOfSales(value,data.revenue);return share===null?'—':pct(share);})()}</td></tr>)}</tbody>
    </table>
    {data.products.length>0&&<>
      <h4>Productos que más dejaron (antes de publicidad)</h4>
      <table><thead><tr><th>Producto</th><th className="p-cd-r">Unidades</th><th className="p-cd-r">Margen</th><th className="p-cd-r">Aporte</th></tr></thead>
        <tbody>{data.products.map(row=><tr key={row.name}><td>{row.name}</td><td className="p-cd-r">{row.units.toLocaleString('es-AR')}</td><td className="p-cd-r">{pct(row.margin)}</td><td className={`p-cd-r ${row.profit<0?'p-cd-neg':''}`}>{money(row.profit,row.currency)}</td></tr>)}</tbody>
      </table>
    </>}
    <div className="p-cd-sheetFoot"><span>Rentia · la ganancia real de tu tienda</span><span>{data.title}</span></div>
  </div>,host);
}
