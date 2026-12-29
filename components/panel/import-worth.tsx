'use client';

import { importWorth } from '../../lib/import-worth';
import { importTotals, lineCosts, type ImportRecord } from '../../lib/imports';
import { lineName, type ImportProduct, type ImportSale, type Money } from './import-shared';
import { count } from './product-parts';
import { durText } from './stock-text';

const STATE={conviene:['Conviene','p-done'],lento:['Traés de más','is-late'],justo:['Muy justo','is-late'],pierde:['Perdés plata','is-bad']} as const;

// ¿Conviene traerlo? Lo que deja cada venta con este costo, cuánto dura y cuándo se recupera la plata.
export default function ImportWorth({item,usdRate,products,sales,adRate,money}:{item:ImportRecord;usdRate:number|null;products:Map<number,ImportProduct>;sales:Map<number,ImportSale>;adRate:number;money:Money}) {
  const costs=lineCosts(item,usdRate),totals=importTotals(item,usdRate),general=[...sales.values()].find(sale=>sale.costs)?.costs;
  return <div className="p-im-worth">{item.lines.map((line,index)=>{
    const sale=line.variantId!==null?sales.get(line.variantId):undefined,price=line.variantId!==null?sale?.price??null:line.sellPrice??null,cost=costs[index],perDay=line.variantId!==null?sale?.perDay||0:(line.perMonth||0)/30;
    const spend=totals.totalArs===null?null:totals.totalArs*cost.share;
    const worth=importWorth({unit:cost.unitArs,spend,units:cost.good,price,costs:sale?.costs||general||null,adRate,perDay,stock:sale?.stock||0});
    const name=lineName(line,item,products);
    if(!worth)return <section key={index}><header><b translate="no">{name}</b></header><p>{cost.unitArs===null?'Cargá los pagos para saber cuánto te sale cada unidad.':!price?line.variantId===null?'Editá la importación y poné a cuánto lo venderías para saber si conviene.':'Este producto no tiene precio en tu tienda.':'Todavía no tenés ventas para calcular comisiones y envío.'}</p></section>;
    const [label,tone]=STATE[worth.state],stock=sale?.stock||0;
    return <section key={index}>
      <header><b translate="no">{name}</b><span className={`p-importStatus ${tone}`}>{label}</span></header>
      <dl>
        <div><dt>{sale?.average?'Lo vendés a, en promedio':line.variantId===null?'Lo venderías a':'Precio publicado'}</dt><dd className="p-mono">{money(price!)}</dd></div>
        <div><dt>Costo puesto acá</dt><dd className="p-mono">{money(-cost.unitArs!)}</dd></div>
        <div><dt>Comisiones, impuestos y envío</dt><dd className="p-mono">{money(-(worth.fees+worth.shipping))}</dd></div>
        <div className="is-sum"><dt>Te deja cada venta</dt><dd className={`p-mono ${worth.perSale>0?'p-pos':'p-neg'}`}>{money(worth.perSale)}</dd></div>
        {adRate>0&&<div><dt>{`Con tu publicidad de hoy (${Math.round(adRate*100)} % de lo vendido)`}</dt><dd className={`p-mono ${worth.afterAds>0?'':'p-neg'}`}>{money(worth.afterAds)}</dd></div>}
      </dl>
      <ul>
        <li>{worth.lasts===null?line.variantId===null?'Poné cuántas venderías por mes para saber cuánto te dura.':'No se vendió en los últimos 90 días: no podemos calcular cuánto te dura.':stock>0?`Con las ${count(stock)} que ya tenés, te alcanza para ${durText(worth.lasts)}.`:`Te alcanza para ${durText(worth.lasts)}.`}</li>
        {worth.enough!==null&&<li className="p-im-warn">{worth.enough>0?`Para seis meses te alcanza con traer ${count(worth.enough)}.`:'Con lo que ya tenés te alcanza para más de seis meses.'}</li>}
        {worth.recoverUnits!==null?<li>{worth.recoverDays!==null?`Recuperás los ${money(spend!)} después de vender ${count(worth.recoverUnits)}: en ${durText(worth.recoverDays)}, a tu ritmo.`:`Recuperás los ${money(spend!)} después de vender ${count(worth.recoverUnits)}.`}</li>:<li className="p-im-bad">{`Ni vendiendo las ${count(cost.good)} recuperás los ${money(spend||0)} que ponés.`}</li>}
      </ul>
    </section>;
  })}</div>;
}
