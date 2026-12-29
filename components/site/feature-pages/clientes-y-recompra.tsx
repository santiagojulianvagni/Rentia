// Página "Clientes y recompra" con la plantilla nueva. Los números son ilustrativos; lo que dice de
// Rentia está revisado contra el panel (components/panel/customers.tsx, components/panel/lifetime.tsx,
// lib/customer-insights.ts y lib/lifetime.ts): del cliente se guarda solo un código seudónimo, la
// recompra usa Tiendanube y Shopify, y el valor de vida es ganancia: lo que deja cada venta, antes de publicidad.
import type { ReactNode } from 'react';
import { Clock } from 'lucide-react';
import CustomersScreen from './clientes-y-recompra-screen';
import type { FeaturePageData } from './types';

export const clientesYRecompraPage: FeaturePageData = {
  slug: 'clientes-y-recompra',
  title: 'Clientes, recompra y valor de vida de tu tienda',
  description: 'Mirá cuántos clientes vuelven a comprar, cada cuánto, cuánto te deja cada uno en toda su vida y si lo que pagás en publicidad por un cliente nuevo se recupera.',
  tag: 'CLIENTES Y RECOMPRA',
  heading: ['Quién vuelve a comprar', 'y cuánto vale cada cliente.'],
  lead: 'Rentia te muestra cuántos clientes vuelven, cada cuánto y cuánto te dejan en toda su vida. Así sabés si lo que pagás en publicidad por un cliente nuevo se recupera y cuándo conviene mandar la promo de recompra.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <CustomersScreen/>,
  vs: {
    title: 'Lo que cambia cuando mirás clientes, no solo ventas',
    today: ['Sabés cuánto vendiste, pero no cuántos clientes volvieron.', 'Decidís cuánto pagar por un cliente mirando solo su primera compra.', 'No sabés cuándo vuelven, así que la promo de recompra sale a ciegas.', 'Provincias, medios de pago y cuotas, en exportaciones sueltas.'],
    rentia: ['Ves qué parte de tus clientes vuelve y cuánto de tu facturación dejan.', 'Comparás lo que deja un cliente en toda su vida con lo que costó conseguirlo.', 'Sabés cuántos días pasan entre una compra y la siguiente.', 'Provincias, pagos, cuotas y horarios, en una sola pantalla.'],
  },
  calc: {
    title: '¿Cuánto podés gastar para conseguir un cliente?',
    lead: 'Lo que te deja un cliente con todas sus compras, contra lo que costó conseguirlo en publicidad. Un ejemplo con los números de septiembre:',
    items: [['Primera compra', '$\u00a017.550', 'lo que te deja'], ['Lo que sigue', '+ $\u00a05.782', 'porque algunos vuelven'], ['Te deja cada cliente', '$\u00a023.332', 'con tus costos reales'], ['Te costó conseguirlo', '$\u00a07.143', '$\u00a01.900.000 ÷ 266 nuevos'], ['Te queda', '$\u00a016.189', 'por cliente nuevo']],
    note: <>Rentia te da dos números: hasta <b>$ 11.666</b> por cliente nuevo ganás bien (la mitad de lo que deja va a publicidad) y hasta <b>$ 23.332</b> no perdés. Con $ 7.143 hay lugar para invertir más.</>,
  },
  features: [
    {
      title: 'Cuántos vuelven, y cuándo.',
      text: 'Rentia mira a cada cliente desde su primera compra y te dice cuántos volvieron dentro de los 30, 60, 90 y 180 días, cuántas veces compran y cuántos días pasan entre una compra y otra. Con eso sabés cuándo mandar la promo de recompra.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Volvieron a comprar</b><span>sobre su primera compra</span></div>
        {([['Dentro de 30 días', '9 %', 36], ['Dentro de 60 días', '15 %', 60], ['Dentro de 90 días', '19 %', 76], ['Dentro de 180 días', '23 %', 92]] as const).map(([name, value, width]) => <div key={name} className="pnRoas"><span>{name}</span><div><i className="g" style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Cada mes de clientes, por separado.',
      text: 'Los clientes se agrupan por el mes de su primera compra. Así ves si los que llegaron en una promo vuelven tanto como los demás, cuánto te costó cada uno y cuándo recuperaste la publicidad.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Te dejó cada cliente</b><span>por mes de primera compra</span></div>
        {([['Jul 26', '238 clientes', '$\u00a023.256 a 5 meses'], ['Ago 26', '251 clientes', '$\u00a022.420 a 4 meses'], ['Sep 26', '266 clientes', '$\u00a020.938 a 3 meses'], ['Oct 26', '312 clientes', '$\u00a021.622 a 2 meses']] as const).map(([month, customers, value]) => <div key={month} className="pnCostRow"><small>{month}</small><span>{customers}</span><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'A quién escribirle hoy.',
      text: 'Rentia sabe cada cuánto vuelven tus clientes y te arma la lista de los que ya deberían estar por volver. Tocás «Escribirle» y se abre WhatsApp con el mensaje listo: lo mandás vos. En Tiendanube, el nombre y el teléfono se piden en ese momento y no quedan guardados. En Shopify, te lleva a la venta.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Es el momento</b><span>vuelven a los 47 días, más o menos</span></div>
        {([['hace 44 días', 'Crema hidratante · compró 3 veces', '$\u00a0142.700'], ['hace 51 días', 'Serum vitamina C · compró 2 veces', '$\u00a096.300'], ['hace 48 días', 'Jabón de avena · compró 1 vez', '$\u00a038.900']] as const).map(([when, what, total]) => <div key={when} className="pnCostRow"><small>{when}</small><span>{what}</span><b>{total}</b></div>)}
      </div>,
    },
    {
      title: 'Desde dónde y cómo te compran.',
      text: 'Provincias, ciudades, medios de pago, cuotas, formas de envío y los días y horarios con más ventas. Y, por provincia, cuánto te deja cada venta. Sirve para decidir envíos, promociones y cuándo publicar.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Noviembre</b><span>520 órdenes pagas</span></div>
        {([['Buenos Aires', '46 %', 100], ['CABA', '21 %', 46], ['Córdoba', '9 %', 20], ['Santa Fe', '7 %', 15]] as const).map(([name, value, width]) => <div key={name} className="pnRoas"><span>{name}</span><div><i className="g" style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
        <div className="pnCostRow" style={{ gridTemplateColumns: '24px 1fr' }}><Clock aria-hidden="true" style={{ width: 18, height: 18, color: 'var(--cyan)' }}/><span>Más ventas: <b>domingos a las 21 h</b></span></div>
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Clientes y recompra está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tu tienda: la recompra y el perfil de clientes salen de tus ventas. Para saber cuánto podés pagar por un cliente, además necesitás tus costos cargados y tu publicidad conectada.'],
    ['¿Guardan el nombre o el mail de mis clientes?', 'Para clientes y recompra, no. De cada venta guardamos solo un código seudónimo del cliente, que alcanza para saber si volvió a comprar. Cuando tocás «Escribirle», le pedimos el nombre y el teléfono a Tiendanube en el momento y no los guardamos. Los carritos abandonados son aparte: ahí el contacto se guarda cifrado para que puedas escribirle, y se borra a los 90 días.'],
    ['¿Funciona con Mercado Libre y Shopify?', 'La recompra y el valor de vida salen de Tiendanube y Shopify. De Mercado Libre no guardamos quién compra: esas ventas cuentan en medios de pago, cuotas y horarios, pero no en recompra. Shopify, por ahora, no informa provincia, ciudad ni cuotas: esos datos salen de Tiendanube (y las cuotas, también de Mercado Libre).'],
    ['¿Desde cuándo cuenta la recompra?', 'Desde el historial que importamos al conectar tu tienda, hasta 12 meses. La "primera compra" es la primera dentro de ese historial, así que el valor real de tus clientes más viejos puede ser mayor.'],
    ['¿El valor de vida es ganancia o facturación?', 'Es ganancia: lo que te dejó cada venta de ese cliente después del costo del producto, el envío, las comisiones y los impuestos. La publicidad se muestra aparte, para compararla. Los gastos fijos no se descuentan.'],
  ],
  more: ['carritos-abandonados', 'publicidad', 'eventos-especiales'],
  close: { title: 'Conocé a los clientes que vuelven.', text: 'Conectá tu tienda y en minutos ves cuántos vuelven a comprar y cuánto vale cada uno.' },
};

export const clientesYRecompraMini: { label: string; visual: ReactNode } = {
  label: 'Recompra',
  visual: <>{([['A 30 días', 36, '9 %'], ['A 90 días', 76, '19 %'], ['A 180 días', 92, '23 %']] as const).map(([name, width, value]) => <div key={name}><span>{name}</span><i className="g" style={{ width: `${width}%` }}/><small>{value}</small></div>)}</>,
};
