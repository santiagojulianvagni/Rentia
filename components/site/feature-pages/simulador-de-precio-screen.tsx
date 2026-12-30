'use client';

// Pantalla que se puede tocar de la página "Simulador de precio": la pestaña «Cambiar un precio» de
// Simuladores (components/panel/price-simulator.tsx). Datos y tarifas ilustrativos: en Rentia, las de Mercado
// Libre las da Mercado Libre en el momento y las de la tienda salen de sus ventas de los últimos 60 días. Sigue
// las reglas del panel: desde el monto de envío gratis obligatorio el envío lo pagás vos; debajo, Mercado Libre
// cobra un costo fijo por unidad y el envío gratis es opcional.
import './simulador-de-precio.css';
import { useState } from 'react';
import Link from 'next/link';
import { salesToMatch, simulateLaunch } from '../../../lib/launch-simulator';
import { rangeFill } from './range-fill';

const THRESHOLD = 33000;
const TAX_RATE = 0.035;
type Channel = 'mercadolibre' | 'tiendanube';
type MeliType = 'Clásica' | 'Premium';
type Product = { id: string; name: string; short: string; price: number; cost: number; sold: number; type: MeliType; shipping: number; free: boolean };
const PRODUCTS: Record<Channel, Product[]> = {
  mercadolibre: [
    { id: 'MLA1452093345', short: 'Agua micelar', name: 'Agua micelar 400 ml', type: 'Clásica', price: 9900, cost: 5200, shipping: 2600, free: true, sold: 305 },
    { id: 'MLA1452090211', short: 'Sérum vitamina C', name: 'Sérum vitamina C 30 ml', type: 'Premium', price: 24800, cost: 9200, shipping: 4900, free: false, sold: 64 },
    { id: 'MLA1452087913', short: 'Protector x 2', name: 'Protector solar FPS 50 · pack x 2', type: 'Clásica', price: 33400, cost: 14600, shipping: 5400, free: true, sold: 118 },
  ],
  tiendanube: [
    { id: 'SER-VC30', short: 'Sérum vitamina C', name: 'Sérum vitamina C 30 ml', type: 'Clásica', price: 24800, cost: 9200, shipping: 4200, free: true, sold: 142 },
    { id: 'CRE-NIA50', short: 'Crema niacinamida', name: 'Crema niacinamida 50 g', type: 'Clásica', price: 22000, cost: 6800, shipping: 4200, free: true, sold: 96 },
    { id: 'PRO-FPS2', short: 'Protector x 2', name: 'Protector solar FPS 50 · pack x 2', type: 'Clásica', price: 33400, cost: 14600, shipping: 4200, free: true, sold: 71 },
  ],
};
const MELI_FEE: Record<MeliType, number> = { Clásica: 0.14, Premium: 0.29 };
const PAY = [['Como siempre', 0.065], ['Transferencia o efectivo', 0.021], ['1 pago', 0.058], ['3 cuotas', 0.112]] as const;
// Costo fijo por unidad debajo del monto de envío gratis obligatorio (valores de ejemplo).
const fixedFee = (price: number) => price >= THRESHOLD ? 0 : price < 15000 ? 1115 : price < 25000 ? 2300 : 2810;
const abs = (value: number) => `$\u00a0${Math.round(Math.abs(value)).toLocaleString('es-AR')}`;
const money = (value: number) => `${Math.round(value) < 0 ? '−\u00a0' : ''}${abs(value)}`;
const pct = (value: number) => `${(value * 100).toFixed(1).replace('.', ',')} %`;

type Line = [label: string, amount: number, sub?: boolean];
type Side = { price: number; mandatory: boolean; freeShipping: boolean; fixed: number; shipping: number; profit: number; lines: Line[]; total: string };

function meliSide(item: Product, price: number, type: MeliType, free: boolean): Side {
  const mandatory = price >= THRESHOLD, freeShipping = mandatory || free;
  const commission = Math.round(price * MELI_FEE[type]), fixed = fixedFee(price), shipping = freeShipping ? item.shipping : 0, taxes = Math.round(price * TAX_RATE);
  const beforeCost = price - commission - fixed - shipping - taxes;
  return { price, mandatory, freeShipping, fixed, shipping, profit: beforeCost - item.cost, total: 'Tu ganancia real', lines: [
    ['Precio de venta', price], [`Cargo por venta (${Math.round(MELI_FEE[type] * 100)} %)`, -commission], ...(fixed ? [['Costo fijo por unidad', -fixed] as Line] : []),
    ...(freeShipping ? [[`Envío gratis que pagás${mandatory ? ' (obligatorio)' : ''}`, -shipping] as Line] : []), ['Tus impuestos (3,5 %)', -taxes], ['Te queda (antes del costo)', beforeCost, true], ['Costo del producto', -item.cost],
  ] };
}
function storeSide(item: Product, price: number, rate: number, free: boolean): Side {
  const result = simulateLaunch({ price, unitCost: item.cost, discount: 0, freeShipping: free, installmentSurcharge: 0 }, { commissionRate: rate, taxRate: TAX_RATE, otherRate: 0, shippingPerOrder: item.shipping, marginBeforeAds: null, orders: 412 });
  return { price, mandatory: false, freeShipping: free, fixed: 0, shipping: free ? item.shipping : 0, profit: result.profit, total: 'Te queda', lines: result.lines.map((line): Line => [line.key === 'taxes' ? 'Impuestos (3,5 %)' : line.label, line.amount]) };
}

function SideCard({ title, side, isNew }: { title: string; side: Side; isNew?: boolean }) {
  return <div className={`simSide${isNew ? ' new' : ''}`}>
    <small>{title}</small><b className="simSidePrice">{money(side.price)}</b>
    <ol>
      {side.lines.map(([label, amount, sub]) => <li key={label} className={sub ? 'sub' : undefined}><span>{label}</span><b>{money(amount)}</b></li>)}
      <li className="total"><span>{side.total}</span><b className={side.profit >= 0 ? 'pos' : 'neg'}>{money(side.profit)} <em>· {pct(side.profit / side.price)}</em></b></li>
    </ol>
  </div>;
}

const today = (item: Product) => meliSide(item, item.price, item.type, item.free);
const stateOf = (side: Side) => side.profit < 0 ? ['Pierde plata', 'r'] : side.profit / side.price < 0.1 ? ['Al límite', 'a'] : ['Te deja plata', 'g'];

export default function PriceSimulatorDemo() {
  const [channel, setChannel] = useState<Channel>('mercadolibre');
  // Arranca mostrando lo que más sorprende: el pack justo debajo del monto de envío gratis obligatorio.
  const [item, setItem] = useState<Product>(PRODUCTS.mercadolibre[2]);
  const [price, setPrice] = useState(THRESHOLD - 1);
  const [type, setType] = useState<MeliType>(item.type);
  const [free, setFree] = useState(false);
  const [pay, setPay] = useState(0);
  const [watch, setWatch] = useState(true);
  const choose = (next: Product, to = next.price) => { setItem(next); setPrice(to); setType(next.type); setFree(next.free); };
  const pickChannel = (next: Channel) => { setChannel(next); setPay(0); choose(PRODUCTS[next][0]); };

  const isMeli = channel === 'mercadolibre', priceDelta = price - item.price, typeChanged = isMeli && type !== item.type;
  // En Mercado Libre, el envío y el tipo que se eligen valen solo para el precio nuevo; en la tienda, para los dos.
  const now = isMeli ? today(item) : storeSide(item, item.price, PAY[pay][1], free);
  const next = isMeli ? meliSide(item, price, type, free) : storeSide(item, price, PAY[pay][1], free);
  const changed = priceDelta !== 0 || typeChanged || (isMeli && next.freeShipping !== now.freeShipping);
  const delta = Math.round(next.profit) - Math.round(now.profit), match = changed ? salesToMatch(now.profit, next.profit, item.sold) : null;
  const crossesUp = isMeli && !now.mandatory && next.mandatory, crossesDown = isMeli && now.mandatory && !next.mandatory;
  const min = Math.round(item.price * 0.8 / 100) * 100, max = Math.round(item.price * 1.2 / 100) * 100;
  const chips: [string, number][] = ([[-10, '−10 %'], [-5, '−5 %'], [5, '+5 %'], [10, '+10 %']] as const).map(([percent, label]): [string, number] => [label, Math.round(item.price * (1 + percent / 100))]);
  if (isMeli && item.price >= THRESHOLD) chips.push([`Justo debajo de ${money(THRESHOLD)}`, THRESHOLD - 1]);
  const moreOrLess = delta === 0 ? <>te queda <b>lo mismo</b> por venta</> : <>te quedan <b>{abs(delta)} {delta < 0 ? 'menos' : 'más'}</b> por venta</>;

  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Simuladores</b><span>Últimos 60 días</span>
      <div className="simTabs"><Link href="/producto/simulador-de-lanzamiento">Producto nuevo</Link><span aria-current="page">Cambiar un precio</span></div>
    </div>
    <div className="simPick" role="group" aria-label="Canal">{([['mercadolibre', 'Mercado Libre'], ['tiendanube', 'Tiendanube']] as const).map(([key, label]) => <button type="button" key={key} className={key === channel ? 'on' : ''} aria-pressed={key === channel} onClick={() => pickChannel(key)}>{label}</button>)}</div>

    {isMeli && <div className="simLosing">
      <b>Publicaciones que te hacen perder plata</b>
      {PRODUCTS.mercadolibre.map(row => { const side = today(row), [label, tone] = stateOf(side); return <button type="button" key={row.id} className={row.id === item.id ? 'on' : ''} aria-pressed={row.id === item.id} onClick={() => choose(row)}>
        <span>{row.name}<small>{row.type} · {row.sold} ventas</small></span><b className={side.profit < 0 ? 'neg' : ''}>{money(side.profit)}</b><i className={`pnState ${tone}`}>{label}</i>
      </button>; })}
      <label><input type="checkbox" checked={watch} onChange={event => setWatch(event.target.checked)}/>Avisame si una publicación pasa a perder plata o si Mercado Libre cambia una tarifa</label>
    </div>}
    {!isMeli && <div className="simPick" role="group" aria-label="Producto">{PRODUCTS.tiendanube.map(row => <button type="button" key={row.id} className={`thin${row.id === item.id ? ' on' : ''}`} aria-pressed={row.id === item.id} onClick={() => choose(row)}>{row.short}</button>)}</div>}

    <div className="simListing"><b>{item.name}</b><span>{isMeli ? `Publicación ${item.type} · ` : ''}Hoy está a {money(item.price)} · {item.sold} vendidas en 60 días</span></div>
    <div className="simControls">
      <div className="simPrice">
        <label htmlFor="sim-price">Precio nuevo<output htmlFor="sim-price">{money(price)}</output></label>
        <input id="sim-price" type="range" min={min} max={max} step={100} value={price} onChange={event => setPrice(Number(event.target.value))} style={rangeFill(price, min, max)}/>
        <div className="simChips" role="group" aria-label="Probar precios">
          {chips.map(([label, value]) => <button type="button" key={label} className={price === value ? 'on' : ''} aria-pressed={price === value} onClick={() => setPrice(value)}>{label}</button>)}
        </div>
      </div>
      {isMeli ? <div className="simRule">
        <span>Envío gratis obligatorio</span><b>Desde {money(THRESHOLD)}</b><span>Regla de Mercado Libre · la revisamos todos los días</span>
        {!next.mandatory && <label><input type="checkbox" checked={free} onChange={event => setFree(event.target.checked)}/>Ofrecer envío gratis igual</label>}
        <span className="simGap">Tipo de publicación para el precio nuevo</span>
        <div className="simChips">{(Object.keys(MELI_FEE) as MeliType[]).map(key => <button type="button" key={key} className={type === key ? 'on' : ''} aria-pressed={type === key} onClick={() => setType(key)}>{key}{key === item.type ? ' (la de hoy)' : ''}</button>)}</div>
      </div> : <div className="simRule">
        <label className="simSelect" htmlFor="sim-pay">Cómo te pagan<select id="sim-pay" value={pay} onChange={event => setPay(Number(event.target.value))}>{PAY.map(([label, rate], index) => <option key={label} value={index}>{label} · {pct(rate)}</option>)}</select></label>
        <label><input type="checkbox" checked={free} onChange={event => setFree(event.target.checked)}/>Envío gratis</label><span>{free ? `Envío promedio: ${money(item.shipping)}` : 'Lo paga el cliente'}</span>
      </div>}
    </div>
    <div className="pnHurt" aria-live="polite">
      {!changed ? <>{now.profit < 0 ? <>Con el precio de hoy <b>perdés {abs(now.profit)} por venta</b>.</> : <>Con el precio de hoy te quedan <b>{money(now.profit)}</b> por venta.</>} Probá otro precio para comparar.</>
        : priceDelta === 0 ? <>{typeChanged ? <>Como {type} y al mismo precio, </> : <>Al mismo precio, {free ? 'con' : 'sin'} envío gratis, </>}{moreOrLess}.</>
          : <>{priceDelta > 0 ? 'Le subís' : 'Le bajás'} {abs(priceDelta)} al precio y {moreOrLess}. {priceDelta > 0 && delta < 0 ? 'Cobrás más, pero te queda menos: Mercado Libre se lleva más de lo que subiste.' : priceDelta < 0 && delta > 0 ? 'Cobrás menos, pero te queda más.' : ''}</>}
      {match && <span className="simMatch"><b>{match.kind === 'fewer' ? `Podés vender hasta ${pct(match.percent)} menos y ganar lo mismo.` : `Tenés que vender ${pct(match.percent)} más para ganar lo mismo.`}</b> En los últimos 60 días vendiste {item.sold} unidades: {match.kind === 'fewer' ? `con ${match.units} ganás lo mismo.` : `necesitás ${match.units}.`} Es sin contar la publicidad.</span>}
      {changed && next.profit <= 0 && now.profit > 0 && <span className="simMatch"><b>Con ese precio perdés plata en cada venta: vender más no lo arregla.</b></span>}
      {typeChanged && <span className="simWarn">{type === 'Clásica' ? 'Clásica cobra menos comisión, pero no ofrece cuotas sin interés.' : 'Premium cobra más comisión, pero ofrece cuotas sin interés.'}</span>}
      {crossesUp && <span className="simWarn">Pasás los {money(THRESHOLD)}: el envío gratis pasa a ser obligatorio y lo pagás vos ({money(next.shipping)}).{now.fixed > 0 ? ` A cambio, deja de cobrarse el costo fijo de ${money(now.fixed)}.` : ''}</span>}
      {crossesDown && <span className="simWarn">Bajás de {money(THRESHOLD)}: el envío gratis deja de ser obligatorio y Mercado Libre cobra un costo fijo de {money(next.fixed)} por unidad. {next.freeShipping ? 'Lo estás calculando con envío gratis igual: destildalo para ver cuánto te queda si lo paga el comprador.' : 'Lo estás calculando sin envío gratis: lo paga el comprador.'}</span>}
    </div>
    <div className={`simCompare${changed ? '' : ' one'}`}>
      <SideCard title={`Hoy${isMeli ? ` · ${item.type}` : ''}`} side={now}/>
      {changed && <SideCard title={`${priceDelta ? 'Con el precio nuevo' : 'Mismo precio'}${typeChanged ? ` · ${type}` : ''}`} side={next} isNew/>}
    </div>
    <small className="pnNote">Vista ilustrativa con datos y tarifas de ejemplo, para una unidad. En Rentia, las tarifas de Mercado Libre se las pedimos en el momento, y las comisiones y el envío de tu tienda salen de tus ventas de los últimos 60 días. Simular no cambia nada en tu tienda ni en Mercado Libre.</small>
  </div>;
}
