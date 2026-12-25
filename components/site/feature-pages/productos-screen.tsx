'use client';

// Pantalla que se puede tocar de la página "Productos y márgenes". Datos ilustrativos.
import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';

type Row={name:string;sku:string;channel:'Tiendanube'|'Mercado Libre';units:number;price:number;cost:number;shipping:number;commission:number;taxes:number;costMissing?:boolean};
const ROWS:Row[]=[
  {name:'Protector solar FPS 50',sku:'PS-50',channel:'Mercado Libre',units:640,price:14900,cost:7300,shipping:2600,commission:2240,taxes:450},
  {name:'Crema niacinamida',sku:'CN-01',channel:'Tiendanube',units:212,price:21500,cost:6800,shipping:1500,commission:1080,taxes:650},
  {name:'Sérum vitamina C',sku:'SV-30',channel:'Tiendanube',units:180,price:24800,cost:9200,shipping:1500,commission:1240,taxes:740},
  {name:'Kit hidratación',sku:'KH-03',channel:'Tiendanube',units:96,price:38900,cost:0,shipping:1800,commission:1950,taxes:1170,costMissing:true},
  {name:'Agua micelar 400 ml',sku:'AM-400',channel:'Mercado Libre',units:305,price:9900,cost:5200,shipping:2600,commission:1490,taxes:300},
];
const money=(value:number)=>`$\u00a0${Math.round(value).toLocaleString('es-AR')}`;
const profitOf=(row:Row)=>row.price-row.cost-row.shipping-row.commission-row.taxes;
const marginOf=(row:Row)=>profitOf(row)/row.price*100;
const stateOf=(row:Row)=>row.costMissing?['Falta el costo','p']:marginOf(row)>=30?['Buen margen','g']:marginOf(row)>=12?['Margen justo','a']:['Margen bajo','r'];

export default function ProductsDemo() {
  const [sort,setSort]=useState<'profit'|'units'|'margin'>('profit');
  const [channel,setChannel]=useState<'Todos'|'Tiendanube'|'Mercado Libre'>('Todos');
  const [open,setOpen]=useState('Protector solar FPS 50');
  const rows=useMemo(()=>ROWS.filter(row=>channel==='Todos'||row.channel===channel).sort((a,b)=>Number(Boolean(a.costMissing))-Number(Boolean(b.costMissing))||(sort==='units'?b.units-a.units:sort==='margin'?marginOf(b)-marginOf(a):profitOf(b)*b.units-profitOf(a)*a.units)),[sort,channel]);
  const detail=ROWS.find(row=>row.name===open);
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Productos y márgenes</b><span>Noviembre 2026</span>
      <div className="pnSeg">{(['Todos','Tiendanube','Mercado Libre'] as const).map(item=><button type="button" key={item} className={channel===item?'on':''} onClick={()=>setChannel(item)}>{item}</button>)}</div>
    </div>
    <p className="pnHurt"><b>El más vendido no es el que más deja:</b> el Protector solar vendió 640 unidades y te deja $&nbsp;2.310 por venta (15 %). La Crema niacinamida vende un tercio y deja casi 5 veces más por venta.</p>
    <div className="pnTable" role="table" aria-label="Productos de ejemplo">
      <div className="pnRow pnHead" role="row">
        <span>Producto</span>
        <button type="button" className={sort==='units'?'on':''} onClick={()=>setSort('units')}>Unidades</button>
        <span>Ganancia por venta*</span>
        <button type="button" className={sort==='margin'?'on':''} onClick={()=>setSort('margin')}>Margen</button>
        <button type="button" className={sort==='profit'?'on':''} onClick={()=>setSort('profit')}>Ganancia del mes</button>
        <span>Estado</span>
      </div>
      {rows.map(row=>{const [label,tone]=stateOf(row);return <div key={row.sku}>
        <button type="button" className={`pnRow${open===row.name?' open':''}`} onClick={()=>setOpen(open===row.name?'':row.name)} aria-expanded={open===row.name}>
          <span className="pnName"><ChevronDown aria-hidden="true"/><span><b>{row.name}</b><small>{row.sku} · {row.channel}</small></span></span>
          <span>{row.units}</span>
          <span>{row.costMissing?'—':money(profitOf(row))}</span>
          <span>{row.costMissing?'—':`${marginOf(row).toLocaleString('es-AR',{maximumFractionDigits:1})} %`}</span>
          <span className="pnStrong">{row.costMissing?'provisoria':money(profitOf(row)*row.units)}</span>
          <span><i className={`pnState ${tone}`}>{label}</i></span>
        </button>
        {open===row.name&&detail&&<div className="pnBreak">
          {detail.costMissing?<p>Este producto no tiene costo cargado: su ganancia es provisoria. Cargalo una vez en <b>Costo de productos</b> y se recalcula todo el historial.</p>:<>
            <span>Una venta de <b>{detail.name}</b>:</span>
            <ol>
              <li><span>Precio cobrado</span><b>{money(detail.price)}</b></li>
              <li><span>Costo del producto</span><b>− {money(detail.cost)}</b></li>
              <li><span>Envío</span><b>− {money(detail.shipping)}</b></li>
              <li><span>Comisión {detail.channel==='Mercado Libre'?'de Mercado Libre':'y medio de pago'}</span><b>− {money(detail.commission)}</b></li>
              <li><span>Impuestos</span><b>− {money(detail.taxes)}</b></li>
              <li className="pnTotal"><span>Te queda antes de publicidad</span><b>{money(profitOf(detail))} ({marginOf(detail).toLocaleString('es-AR',{maximumFractionDigits:1})} %)</b></li>
            </ol>
            <small>Para no perder plata con anuncios, este producto necesita vender al menos {(detail.price/profitOf(detail)).toLocaleString('es-AR',{maximumFractionDigits:1})} pesos por cada peso de publicidad (su ROAS de equilibrio).</small>
          </>}
        </div>}
      </div>;})}
    </div>
    <small className="pnNote">*Antes de publicidad. Vista ilustrativa con datos de ejemplo: tocá una fila para ver la cuenta de una venta.</small>
  </div>;
}
