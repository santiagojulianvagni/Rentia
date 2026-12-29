'use client';

import { COST_KEYS, channelPrice, hasAds, per100, type ChangeKey, type ProductChange, type ProductChannel, type ProductGroup } from '../../lib/product-profit';
import { roundAccount, roundInto } from '../../lib/rounding';
import { salesChannelLabel } from '../../lib/sales-channels';
import { ChannelLogo, count, percent } from './product-parts';

const decimals=(value:number)=>value.toFixed(2).replace('.',',');
type Money=(value:number)=>string;
// Los costos, en el orden de la cuenta, con el color de su tramo en la barra.
const PARTS=[['product','Costo del producto','#3b8cff'],['commission','Comisión','#a78bfa'],['shipping','Envío','#f5c451'],['taxes','Impuestos','#e0709f'],['additional','Gastos adicionales','#8fa3b5'],['ads','Publicidad','#ff8a4c']] as const;
// Cada motivo, según si sumó o restó: [sumó, restó].
export const REASONS:Record<ChangeKey,[string,string]>={units:['Vendiste más unidades','Vendiste menos unidades'],price:['Lo vendiste más caro','Lo vendiste más barato'],product:['El producto te costó menos','El producto te costó más'],commission:['Menos comisión por unidad','Más comisión por unidad'],shipping:['Menos envío por unidad','Más envío por unidad'],taxes:['Menos impuestos por unidad','Más impuestos por unidad'],additional:['Menos gastos adicionales','Más gastos adicionales'],ads:['Gastaste menos en publicidad','Gastaste más en publicidad']};
export const reasonText=(part:{key:ChangeKey;amount:number})=>REASONS[part.key][part.amount>0?0:1];

function Channel({channel,final,ads,money}:{channel:ProductChannel;final:number;ads:number;money:Money}) {
  const price=channelPrice(channel),list=channel.price,name=salesChannelLabel(channel.provider);
  if(!price)return <li className="is-idle"><ChannelLogo provider={channel.provider}/><div><b>{name}</b><small>{channel.ads>=1?`Sin ventas, y se llevó ${money(ads)} de publicidad`:'Sin ventas en el período'}</small></div></li>;
  const floor=price.floorWithAds??price.floor,low=floor!==null&&price.average<floor;
  return <li>
    <ChannelLogo provider={channel.provider}/>
    <div><b>{name}{channel.listings>1&&<small>{`${channel.listings} publicaciones`}</small>}</b>
      <small>{channel.units===1?`1 unidad · vendió ${money(channel.revenue)}`:`${count(channel.units)} unidades · vendió ${money(channel.revenue)}`}</small></div>
    <div className="p-pd-chLeft"><b className={`p-mono ${final<0?'p-neg':'p-pos'}`}>{money(final)}</b><small>{channel.ads>=1?`después de ${money(ads)} de publicidad`:'sin publicidad'}</small></div>
    <dl>
      <div><dt>Precio promedio de venta</dt><dd className="p-mono">{money(price.average)}</dd>{list&&<small>{list.min===list.max?`Hoy está publicado a ${money(list.max)}`:`Hoy está publicado entre ${money(list.min)} y ${money(list.max)}`}</small>}</div>
      <div><dt>Mínimo para no perder</dt>{floor===null?<><dd className="p-mono">—</dd><small>Falta cargar su costo</small></>:<><dd className={`p-mono ${low?'p-neg':''}`}>{money(floor)}</dd><small>{price.floorWithAds!==null&&price.floor!==null?`Sin contar la publicidad, ${money(price.floor)}`:'Cubre costo, comisión, envío e impuestos'}</small></>}</div>
      <div><dt>Te quedó por unidad</dt><dd className={`p-mono ${price.left<0?'p-neg':'p-pos'}`}>{money(price.left)}</dd>{low&&<small className="p-neg">Está por debajo del mínimo</small>}</div>
    </dl>
  </li>;
}

// Lo que se ve al abrir un producto: en qué se va la plata, cada canal por separado y qué cambió.
export default function ProductDetail({product,change,previousName,money,unit}:{product:ProductGroup;change:ProductChange|null;previousName:string;money:Money;unit:number}) {
  const shares=per100(product),account=roundAccount(product.revenue,[...COST_KEYS.map(key=>product.costs[key]),product.ads],product.final,unit);
  const amounts=Object.fromEntries([...COST_KEYS,'ads' as const].map((key,index)=>[key,account.costs[index]])) as Record<typeof PARTS[number][0],number>;
  const parts=shares?PARTS.filter(([key])=>Math.abs(amounts[key])>0):[],losing=product.final<0;
  // Si pierde, los costos pasan los $ 100: la barra se llena con ellos.
  const whole=shares?Math.max(100,parts.reduce((sum,[key])=>sum+Math.max(0,shares[key]),0)):100;
  const finals=roundInto(product.channels.map(channel=>channel.before-channel.ads),account.result,unit);
  const channelAds=roundInto(product.channels.map(channel=>channel.ads),amounts.ads,unit);
  const sold=product.rows.filter(row=>row.units_sold>0).sort((a,b)=>b.revenue-a.revenue);
  const ads=hasAds(product)&&product.complete&&product.before>0&&product.units>0;
  return <div className="p-pd-detail">
    {shares&&<section>
      <h4>De cada $ 100 que vende</h4>
      <div className="p-pd-bar" aria-hidden="true">{parts.map(([key,,color])=>shares[key]>0&&<i key={key} style={{width:`${shares[key]/whole*100}%`,background:color}}/>)}{shares.left>0&&<i style={{width:`${shares.left/whole*100}%`,background:'var(--green)'}}/>}</div>
      <ul className="p-pd-parts">{parts.map(([key,label,color])=><li key={key}><i style={{background:color}}/><span>{label}</span><b className="p-mono">{`$ ${shares[key]}`}</b><small className="p-mono">{money(amounts[key])}</small></li>)}
        <li className="is-left"><i style={{background:losing?'var(--coral)':'var(--green)'}}/><span>{losing?'Perdés':'Te quedan'}</span><b className={`p-mono ${losing?'p-neg':'p-pos'}`}>{`$ ${Math.abs(shares.left)}`}</b><small className="p-mono">{money(account.result)}</small></li></ul>
      {!product.complete&&<p className="p-pd-warn">Falta cargar el costo de este producto: en realidad te queda menos.</p>}
      {ads&&<p>{`Por cada $ 1 de publicidad vendió $\u00a0${decimals(product.revenue/product.ads)}. Para no perder tiene que vender $\u00a0${decimals(product.revenue/product.before)} (es su ROAS mínimo).`}</p>}
    </section>}
    <section>
      <h4>{product.channels.length>1?'Cada canal por separado':'Precio'}</h4>
      <ul className="p-pd-channels">{product.channels.map((channel,index)=><Channel key={channel.provider} channel={channel} final={finals[index]} ads={channelAds[index]} money={money}/>)}</ul>
      <p className="p-pd-hint">El promedio es lo que pagaron de verdad, con descuentos y con el envío que te pagaron.</p>
    </section>
    {change&&<section>
      <h4>Qué cambió</h4>
      <p>{change.status==='nuevo'?`${previousName} no lo habías vendido.`:change.status==='igual'?`Te dejó casi lo mismo que en el período anterior.`:change.final>0?`Te dejó ${money(change.final)} más que en el período anterior.`:`Te dejó ${money(-change.final)} menos que en el período anterior.`}</p>
      {change.parts.length>0&&<ul className="p-pd-why">{change.parts.slice(0,5).map(part=><li key={part.key}><span>{reasonText(part)}</span><b className={`p-mono ${part.amount<0?'p-neg':'p-pos'}`}>{part.amount>0?'+ ':'− '}{money(Math.abs(part.amount))}</b></li>)}</ul>}
    </section>}
    {sold.length>1&&<section>
      <h4>Cada variante o publicación</h4>
      <ul className="p-pd-variants">{sold.map(row=><li key={row.variant_id}><ChannelLogo provider={row.provider}/><span><b translate="no">{row.product_name}</b><small>{row.sku||(row.provider==='mercadolibre'?`Publicación ${row.external_product_id}`:`Variante ${row.external_variant_id}`)}</small></span><span className="p-mono">{row.units_sold===1?'1 unidad':`${count(row.units_sold)} unidades`}</span><span className="p-mono">{money(row.revenue)}</span><span className={`p-mono ${row.profit<0?'p-neg':'p-pos'}`}>{`margen ${percent(row.revenue>0?row.profit/row.revenue:null)}`}</span></li>)}</ul>
      <p className="p-pd-hint">El margen de cada una es antes de publicidad.</p>
    </section>}
  </div>;
}
