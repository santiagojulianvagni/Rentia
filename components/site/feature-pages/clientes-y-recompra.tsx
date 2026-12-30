// Página "Clientes y recompra" con la plantilla nueva. Los números son ilustrativos; lo que dice de
// Rentia está revisado contra el panel: «Clientes» (components/panel/customers.tsx, customer-people.tsx,
// customer-products.tsx y customer-when-where.tsx) y «Cuánto vale un cliente» (components/panel/lifetime.tsx,
// lifetime-months.tsx y lib/lifetime.ts). Del comprador se guarda solo un código, la recompra usa Tiendanube
// y Shopify, y lo que vale un cliente es ganancia: lo que deja cada venta, antes de publicidad.
import type { ReactNode } from 'react';
import { Star } from 'lucide-react';
import CustomersScreen from './clientes-y-recompra-screen';
import type { FeaturePageData } from './types';

export const clientesYRecompraPage: FeaturePageData = {
  slug: 'clientes-y-recompra',
  title: 'Clientes y recompra: cuánto vale un cliente de tu tienda',
  description: 'Mirá cuántos clientes vuelven a comprar, cuánto te deja cada uno, a quién escribirle hoy y hasta cuánto te conviene pagar en publicidad por un cliente nuevo.',
  tag: 'CLIENTES Y RECOMPRA',
  heading: ['Quién vuelve a comprar', 'y cuánto vale cada cliente.'],
  lead: 'Rentia te muestra cuántos clientes vuelven, cada cuánto y cuánto te dejan con todas sus compras. Así sabés a quién escribirle hoy y hasta cuánto te conviene pagar en publicidad por un cliente nuevo.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <CustomersScreen/>,
  vs: {
    title: 'Lo que cambia cuando mirás clientes, no solo ventas',
    today: ['Sabés cuánto vendiste, pero no cuántos clientes volvieron.', 'Decidís cuánto pagar por un cliente mirando solo su primera compra.', 'No sabés cuándo vuelven, así que les escribís tarde o a todos igual.', 'Provincias, medios de pago y cuotas, en exportaciones sueltas.'],
    rentia: ['Ves cuántos vuelven y cuánto te deja uno nuevo y uno que vuelve.', 'Comparás lo que deja un cliente con todas sus compras con lo que costó conseguirlo.', 'Tenés la lista de los que ya están por volver, con el mensaje listo.', 'Provincias, pagos, cuotas y horarios, en una sola pantalla.'],
  },
  calc: {
    title: '¿Cuánto podés gastar para conseguir un cliente?',
    lead: 'Lo que te deja un cliente con todas sus compras, contra lo que costó conseguirlo en publicidad. Un ejemplo con los clientes nuevos de los últimos 12 meses:',
    items: [['Primera compra', '$\u00a017.550', 'lo que te deja'], ['Lo que sigue', '+ $\u00a05.782', 'porque algunos vuelven'], ['Te deja cada cliente', '$\u00a023.332', 'con tus costos reales'], ['Te costó conseguirlo', '$\u00a07.143', '$\u00a019.000.000 ÷ 2.660 nuevos'], ['Te queda', '$\u00a016.189', 'por cliente nuevo']],
    note: <>Rentia te da dos números: hasta <b>$&nbsp;11.666</b> por cliente nuevo ganás bien (la mitad de lo que deja va a publicidad) y hasta <b>$&nbsp;23.332</b> no perdés. Y te muestra lo que estás pagando hoy, con los últimos 30 días.</>,
  },
  features: [
    {
      title: '¿Recuperaste la publicidad? Mes por mes.',
      text: 'Los clientes se agrupan por el mes en que te compraron por primera vez. De cada grupo ves cuánto te costó cada uno, cuánto te dejó la primera compra, cuánto te dejó después y cuándo recuperaste la publicidad.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>¿La recuperaste?</b><span>por mes de primera compra</span></div>
        {([['Sep 26', 'Costó $\u00a07.143 · la primera compra dejó $\u00a017.062', 'En la primera compra', 'g'], ['Oct 26', 'Costó $\u00a08.333 · la primera compra dejó $\u00a017.974', 'En la primera compra', 'g'], ['Nov 26', 'Costó $\u00a016.418 · la primera compra dejó $\u00a015.656', '1 mes después', 'a']] as const).map(([month, detail, when, tone]) => <div key={month} className="pnCostRow" style={{ gridTemplateColumns: '58px minmax(0,1fr)' }}><small>{month}</small><span style={{ display: 'grid', justifyItems: 'start', gap: 6 }}>{detail}<i className={`pnState ${tone}`}>{when}</i></span></div>)}
      </div>,
    },
    {
      title: 'Qué producto trae mejores clientes.',
      text: 'Rentia mira qué llevó cada cliente en su primera compra y cuánto te dejó con todas las que hizo después. Así sabés qué producto conviene mostrar en tus anuncios. También ves qué llevan los que vuelven.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Te dejó cada cliente</b><span>según lo primero que compró</span></div>
        {([['Crema hidratante', '$\u00a031.400', 100], ['Sérum vitamina C', '$\u00a026.900', 86], ['Protector solar', '$\u00a021.300', 68], ['Agua micelar', '$\u00a011.800', 38]] as const).map(([name, value, width]) => <div key={name} className="pnRoas" style={{ gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr) auto' }}><span>{name}</span><div><i className="g" style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'A quién escribirle hoy.',
      text: 'Rentia sabe cada cuánto vuelven tus clientes y te arma la lista de los que ya deberían estar por volver. En Tiendanube tocás «Escribirle» y tenés el mensaje listo para WhatsApp o mail: lo mandás vos. En Shopify, te lleva a la venta. Después ves quiénes volvieron a comprar y cuánto gastaron.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Es el momento</b><span>vuelven a los 47 días, más o menos</span></div>
        {([['hace 44 días', 'Crema hidratante · compró 3 veces', '$\u00a0142.700'], ['hace 51 días', 'Sérum vitamina C · compró 2 veces', '$\u00a096.300'], ['hace 48 días', 'Jabón de avena · compró 1 vez', '$\u00a038.900']] as const).map(([when, what, total]) => <div key={when} className="pnCostRow"><small>{when}</small><span>{what}</span><b>{total}</b></div>)}
      </div>,
    },
    {
      title: 'Desde dónde y cómo te compran.',
      text: 'Un mapa con tus provincias y ciudades, los medios de pago, las cuotas, las formas de envío y los días y momentos con más ventas. Y, por provincia, cuánto te deja cada venta. Sirve para decidir envíos, promociones y cuándo publicar.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Noviembre</b><span>520 ventas</span></div>
        {([['Buenos Aires', '46 %', 100], ['CABA', '21 %', 46], ['Córdoba', '9 %', 20], ['Santa Fe', '7 %', 15]] as const).map(([name, value, width]) => <div key={name} className="pnRoas"><span>{name}</span><div><i className="g" style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
        <div className="pnCostRow" style={{ gridTemplateColumns: '24px minmax(0,1fr)' }}><Star aria-hidden="true" style={{ width: 18, height: 18, color: 'var(--cyan)' }}/><span>Te compran más los domingos y a la noche, de 19 a 24 h</span></div>
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Clientes y recompra está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tu tienda: todo sale de tus ventas. Para saber cuánto te deja cada cliente necesitás cargar el costo de tus productos, y para saber cuánto te costó conseguirlo, conectar tu publicidad de Meta, Google o TikTok.'],
    ['¿Guardan el nombre o el mail de mis clientes?', 'Para clientes y recompra, no. De cada comprador guardamos solo un código, que alcanza para saber si volvió a comprar. Cuando tocás «Escribirle», le pedimos el nombre, el teléfono y el mail a Tiendanube en el momento y no los guardamos. Los carritos abandonados son aparte: ahí el contacto se guarda cifrado para que puedas escribirle, y se borra a los 90 días.'],
    ['¿Funciona con Mercado Libre y Shopify?', 'La recompra y cuánto vale un cliente salen de Tiendanube y Shopify. De Mercado Libre no guardamos quién compra: esas ventas cuentan en medios de pago, cuotas y horarios, pero no en recompra. Shopify, por ahora, no informa provincia, ciudad ni cuotas: esos datos salen de Tiendanube (y las cuotas, también de Mercado Libre).'],
    ['¿Desde cuándo cuenta la recompra?', 'Desde el historial que importamos al conectar tu tienda, hasta 12 meses. La "primera compra" es la primera dentro de ese historial, así que tus clientes más viejos pueden valer más de lo que ves.'],
    ['¿Cuánto vale un cliente es ganancia o facturación?', 'Es ganancia: lo que te dejó cada venta de ese cliente después del costo del producto, el envío, las comisiones y los impuestos. La publicidad se muestra aparte, para compararla. Los gastos fijos no se descuentan.'],
    ['¿Rentia les escribe a mis clientes?', 'No. Rentia te dice a quién y te deja el mensaje listo, con el nombre y el producto. Lo podés cambiar y lo mandás vos, desde tu WhatsApp o tu mail.'],
  ],
  more: ['carritos-abandonados', 'publicidad', 'eventos-especiales'],
  close: { title: 'Conocé a los clientes que vuelven.', text: 'Conectá tu tienda y en minutos ves cuántos vuelven a comprar y cuánto vale cada uno.' },
};

export const clientesYRecompraMini: { label: string; visual: ReactNode } = {
  label: 'Recompra',
  visual: <>{([['A 30 días', 36, '9 %'], ['A 90 días', 76, '19 %'], ['A 180 días', 92, '23 %']] as const).map(([name, width, value]) => <div key={name}><span>{name}</span><i className="g" style={{ width: `${width}%` }}/><small>{value}</small></div>)}</>,
};
