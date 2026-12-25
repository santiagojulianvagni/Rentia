'use client';

// Pantalla que se puede tocar de la página "Simulador de precio". Datos y tarifas ilustrativos: en
// Rentia, el cargo por venta, el costo fijo y el envío los da Mercado Libre en el momento para cada
// precio. Sigue las reglas del panel: desde el monto de envío gratis obligatorio el envío lo pagás
// vos; debajo, Mercado Libre cobra un costo fijo por unidad y el envío gratis es opcional.
import './simulador-de-precio.css';
import { useState } from 'react';

const THRESHOLD = 33000;
const TAX_RATE = 0.035;
type Listing = { id: string; short: string; name: string; type: 'Clásica' | 'Premium'; fee: number; price: number; cost: number; shipping: number; free: boolean; sold: number };
const LISTINGS: Listing[] = [
  { id: 'MLA1452087913', short: 'Protector x 2', name: 'Protector solar FPS 50 · pack x 2', type: 'Clásica', fee: 0.14, price: 33400, cost: 14600, shipping: 5400, free: true, sold: 118 },
  { id: 'MLA1452090211', short: 'Sérum vitamina C', name: 'Sérum vitamina C 30 ml', type: 'Premium', fee: 0.29, price: 24800, cost: 9200, shipping: 4900, free: false, sold: 64 },
  { id: 'MLA1452093345', short: 'Agua micelar', name: 'Agua micelar 400 ml', type: 'Clásica', fee: 0.14, price: 9900, cost: 5200, shipping: 2600, free: true, sold: 305 },
];
// Costo fijo por unidad debajo del monto de envío gratis obligatorio (valores de ejemplo).
const fixedFee = (price: number) => price >= THRESHOLD ? 0 : price < 15000 ? 1115 : price < 25000 ? 2300 : 2810;
const abs = (value: number) => `$\u00a0${Math.round(Math.abs(value)).toLocaleString('es-AR')}`;
const money = (value: number) => `${Math.round(value) < 0 ? '−\u00a0' : ''}${abs(value)}`;
const pctText = (value: number) => `${(value * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`;

function side(listing: Listing, price: number, free: boolean) {
  const mandatory = price >= THRESHOLD, freeShipping = mandatory || free;
  const commission = Math.round(price * listing.fee), fixed = fixedFee(price), shipping = freeShipping ? listing.shipping : 0, taxes = Math.round(price * TAX_RATE);
  const beforeCost = price - commission - fixed - shipping - taxes, profit = beforeCost - listing.cost;
  return { price, mandatory, freeShipping, commission, fixed, shipping, taxes, beforeCost, profit, margin: profit / price };
}
type Side = ReturnType<typeof side>;

function SideCard({ title, data, listing, isNew }: { title: string; data: Side; listing: Listing; isNew?: boolean }) {
  return <div className={`simSide${isNew ? ' new' : ''}`}>
    <small>{title}</small>
    <ol>
      <li><span>Precio de venta</span><b>{money(data.price)}</b></li>
      <li><span>Cargo por venta <em>({pctText(listing.fee)})</em></span><b>− {abs(data.commission)}</b></li>
      {data.fixed > 0 && <li><span>Costo fijo por unidad</span><b>− {abs(data.fixed)}</b></li>}
      {data.freeShipping && <li><span>Envío gratis que pagás{data.mandatory ? ' (obligatorio)' : ''}</span><b>− {abs(data.shipping)}</b></li>}
      <li><span>Impuestos <em>({pctText(TAX_RATE)})</em></span><b>− {abs(data.taxes)}</b></li>
      <li className="sub"><span>Te queda antes del costo</span><b>{money(data.beforeCost)}</b></li>
      <li><span>Costo del producto</span><b>− {abs(listing.cost)}</b></li>
      <li className="total"><span>Tu ganancia real</span><b className={data.profit >= 0 ? 'pos' : 'neg'}>{money(data.profit)} <em>· {pctText(data.margin)}</em></b></li>
    </ol>
  </div>;
}

export default function PriceSimulatorDemo() {
  const [listingId, setListingId] = useState(LISTINGS[0].id);
  // Arranca mostrando lo que más sorprende: el pack justo debajo del monto de envío gratis obligatorio.
  const [price, setPrice] = useState(THRESHOLD - 1);
  const [freeBelow, setFreeBelow] = useState<boolean | null>(false);
  const listing = LISTINGS.find(item => item.id === listingId)!;
  const choose = (item: Listing) => { setListingId(item.id); setPrice(item.price); setFreeBelow(null); };
  const priceDelta = price - listing.price;
  const now = side(listing, listing.price, listing.free);
  // Como en el panel: el precio de hoy se calcula con el envío que tiene hoy la publicación; el
  // "envío gratis igual" solo cambia el precio nuevo (si la publicación ya lo ofrece, se asume que sigue).
  const next = side(listing, price, priceDelta === 0 ? listing.free : freeBelow ?? listing.free);
  const delta = next.profit - now.profit;
  const crossesUp = !now.mandatory && next.mandatory, crossesDown = now.mandatory && !next.mandatory;
  const min = Math.round(listing.price * 0.8 / 100) * 100, max = Math.round(listing.price * 1.2 / 100) * 100;
  const chips: [string, number][] = ([[-10, '−10 %'], [-5, '−5 %'], [5, '+5 %'], [10, '+10 %']] as const).map(([pct, label]): [string, number] => [label, Math.round(listing.price * (1 + pct / 100))]);
  chips.push(listing.price >= THRESHOLD ? [`Justo debajo de ${money(THRESHOLD)}`, THRESHOLD - 1] : [`Desde ${money(THRESHOLD)}`, THRESHOLD]);
  const moreOrLess = Math.round(delta) === 0 ? <>te queda <b>lo mismo</b> por venta</> : <>te {Math.abs(delta) >= 2 ? 'quedan' : 'queda'} <b>{abs(delta)} {delta < 0 ? 'menos' : 'más'}</b> por venta</>;
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Simulador de precio</b><span>Mercado Libre</span>
      <div className="simPick" role="group" aria-label="Elegir publicación">{LISTINGS.map(item => <button type="button" key={item.id} className={item.id === listingId ? 'on' : ''} aria-pressed={item.id === listingId} onClick={() => choose(item)}>{item.short}</button>)}</div>
    </div>
    <div className="simListing"><span><b>{listing.name}</b> · {listing.id}</span><span>Publicación {listing.type} · hoy a {money(listing.price)} · {listing.sold} vendidas en 60 días</span></div>
    <div className="simControls">
      <div className="simPrice">
        <label htmlFor="sim-price">Precio que querés probar<output htmlFor="sim-price">{money(price)}</output></label>
        <input id="sim-price" type="range" min={min} max={max} step={100} value={price} onChange={event => setPrice(Number(event.target.value))}/>
        <div className="simChips" role="group" aria-label="Probar precios">
          <button type="button" className={price === listing.price ? 'on' : ''} aria-pressed={price === listing.price} onClick={() => setPrice(listing.price)}>Precio de hoy</button>
          {chips.map(([label, value]) => <button type="button" key={label} className={price === value ? 'on' : ''} aria-pressed={price === value} onClick={() => setPrice(value)}>{label}</button>)}
        </div>
      </div>
      <div className="simRule">
        <span>Envío gratis obligatorio</span><b>Desde {money(THRESHOLD)}</b><span>Regla de Mercado Libre · Rentia la revisa todos los días</span>
        {!next.mandatory && priceDelta !== 0 && <label><input type="checkbox" checked={next.freeShipping} onChange={event => setFreeBelow(event.target.checked)}/>Ofrecer envío gratis igual</label>}
      </div>
    </div>
    <p className="pnHurt" aria-live="polite">
      {priceDelta === 0 ? <>{now.profit < 0 ? <>Con el precio de hoy <b>perdés {abs(now.profit)} por venta</b>.</> : <>Con el precio de hoy te quedan <b>{money(now.profit)}</b> por venta.</>} Probá otro precio para comparar.</> : <><b>{priceDelta > 0 ? 'Le subís' : 'Le bajás'} {abs(priceDelta)} al precio</b> y {moreOrLess}.{' '}
        {priceDelta > 0 && delta < 0 ? 'Cobrás más, pero te queda menos: Mercado Libre se lleva más de lo que subiste.' : priceDelta < 0 && delta > 0 ? 'Cobrás menos, pero te queda más.' : `De cada venta te quedan ${money(next.profit)} en vez de ${money(now.profit)}.`}</>}
      {crossesUp && <span className="simWarn">Pasás los {money(THRESHOLD)}: el envío gratis pasa a ser obligatorio y lo pagás vos ({money(next.shipping)}).{now.fixed > 0 ? ` A cambio, deja de cobrarse el costo fijo de ${money(now.fixed)}.` : ''}</span>}
      {crossesDown && <span className="simWarn">Bajás de {money(THRESHOLD)}: el envío gratis deja de ser obligatorio y Mercado Libre cobra un costo fijo de {money(next.fixed)} por unidad. {next.freeShipping ? 'Lo estás calculando con envío gratis igual: destildalo para ver cuánto te queda si lo paga el comprador.' : 'Lo estás calculando sin envío gratis: lo paga el comprador, y puede que vendas menos (eso el simulador no lo estima).'}</span>}
    </p>
    <div className="simCompare">
      <SideCard title={`Hoy · ${money(listing.price)}`} data={now} listing={listing}/>
      <SideCard title={priceDelta !== 0 ? `Con el precio nuevo · ${money(price)}` : 'Mismo precio'} data={next} listing={listing} isNew={priceDelta !== 0}/>
    </div>
    <small className="pnNote">Vista ilustrativa con datos y tarifas de ejemplo, para una unidad. En Rentia, el cargo por venta, el costo fijo y el envío los consulta a Mercado Libre en el momento para tu publicación. Simular no cambia nada en Mercado Libre.</small>
  </div>;
}
