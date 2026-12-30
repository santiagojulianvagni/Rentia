// Página "Carritos abandonados" con la plantilla nueva. Los números son ilustrativos; lo que dice de Rentia está
// revisado contra el panel (components/panel/abandoned-carts.tsx, cart-list.tsx, cart-message.tsx, lib/abandoned-carts.ts
// y server/cart-notices.ts): Rentia le avisa a la tienda y no le escribe al comprador, Shopify no comparte el contacto y
// Mercado Libre no informa carritos.
import type { ReactNode } from 'react';
import { ArrowRight, Mail, MessageCircle } from 'lucide-react';
import AbandonedCartsScreen from './carritos-abandonados-screen';
import type { FeaturePageData } from './types';

export const carritosAbandonadosPage: FeaturePageData = {
  slug: 'carritos-abandonados',
  title: 'Carritos abandonados de tu tienda: cuánto quedó en el camino y a quién escribirle',
  description: 'Mirá a quién escribirle, hasta dónde llegó cada persona y cuánto te deja si vuelve. Con el mensaje listo para WhatsApp o mail y un aviso cada mañana con los carritos nuevos.',
  tag: 'CARRITOS ABANDONADOS',
  heading: ['Las ventas que', 'casi se cierran.'],
  lead: 'Rentia te muestra quién dejó sus datos y no terminó de pagar, hasta dónde llegó y cuánto te deja si compra. Le escribís con el mensaje listo, y cada mañana te avisa por mail los carritos nuevos.',
  worksWith: ['tiendanube', 'shopify'],
  screen: <AbandonedCartsScreen/>,
  vs: {
    title: 'Lo que cambia cuando los ves todos juntos',
    today: ['En Tiendanube, los carritos abandonados se ven solo 30 días.', 'Te acordás de escribirles cuando ya pasó una semana.', 'No sabés si se fueron por el envío, por el pago o por el precio.', 'Dos personas del equipo le escriben al mismo comprador, o ninguna.'],
    rentia: ['Cada carrito queda en tu historial, más allá de los 30 días.', 'Un mail cada mañana con los nuevos, para escribirles a tiempo.', 'Ves en qué paso se frenó cada uno y dónde se frena la mayoría.', 'Al escribirle, el carrito queda marcado para todo el equipo.'],
  },
  calc: {
    title: 'Cómo se calcula la tasa de abandono',
    lead: 'De cada 100 personas que dejaron sus datos para comprar, cuántas no pagaron:',
    items: [['Carritos sin pagar', '64', 'de tu tienda'], ['Ventas pagas', '412', 'del mismo período'], ['Dejaron sus datos', '476', '64 + 412'], ['Tasa de abandono', '13 %', '64 ÷ 476']],
    note: <>Solo cuentan quienes dejaron sus datos: quien miró un producto y se fue antes <b>no es un carrito abandonado</b>. Y si esa persona vuelve y compra, deja de contar.</>,
  },
  features: [
    {
      title: 'A quién escribirle, con el mensaje listo.',
      text: 'Los de hoy primero, porque son los que más chances tienen. Tocás WhatsApp o Mail y se abre con tu mensaje, el nombre, el producto y el link para terminar la compra. El texto lo cambiás vos, y a los de más de 7 días les podés sumar un cupón: ves cuánto te queda con el descuento.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Para escribirles</b><span>49 personas</span></div>
        <ul className="caList"><li><div><span className="caWho">Sofía R.</span>Kit rutina de noche · 1 unidad<small className="caMeta">Eligió el envío ($&nbsp;5.900) y no siguió al pago.</small></div><div className="caMoney"><b>$&nbsp;38.900</b><small>Te quedan $&nbsp;14.900</small></div>
          <span className="caActions"><span className="main"><MessageCircle aria-hidden="true"/>WhatsApp</span><span><Mail aria-hidden="true"/>Mail</span></span></li></ul>
        <p className="caMsg" style={{ marginTop: 12 }}>¡Hola Sofía! Vi que te quedó Kit rutina de noche en el carrito de Tu Tienda. ¿Te ayudo a terminar la compra? <u>tutienda.com.ar/carrito</u></p>
      </div>,
    },
    {
      title: 'Un mail cada mañana con los nuevos.',
      text: 'Un carrito de ayer todavía se recupera; uno de la semana pasada, cuesta mucho más. Por eso, si alguien dejó un carrito, a la mañana te llega un mail con qué dejó y cuánto suma. Cada carrito se avisa una sola vez y el aviso se apaga cuando quieras.',
      visual: <div className="pnCard pnAlert"><Mail aria-hidden="true"/><div><b>3 personas dejaron un carrito sin pagar</b><small>Kit rutina de noche y 1 más — $&nbsp;48.800<br/>Sérum vitamina C — $&nbsp;24.800<br/>Protector solar FPS 50 — $&nbsp;16.900</small><span>Escribirles <ArrowRight aria-hidden="true"/></span></div></div>,
    },
    {
      title: 'En qué paso se te van.',
      text: 'Tiendanube informa hasta dónde llegó cada persona: si dejó los datos, si eligió el envío o si llegó al pago. Rentia lo junta y te dice dónde se frena la mayoría, así revisás eso antes de escribirle a cada uno.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Dónde se frenan</b><span>58 carritos</span></div>
        {([['Dejaron sus datos', '9', 16], ['Eligieron el envío', '34', 59], ['Llegaron al pago', '15', 26]] as const).map(([name, value, width]) => <div key={name} className="pnRoas"><span>{name}</span><div><i className="a" style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
        <small className="pnNote">La mayoría se frena después de ver el envío: revisá cuánto cuesta y cuánto tarda.</small>
      </div>,
    },
    {
      title: 'Lo recuperado, sin inflarlo.',
      text: 'Una compra cuenta solo si la hizo la misma persona, con el mismo mail o teléfono. Y separamos quién compró después de tu mensaje de quién volvió solo, para que sepas si escribirles sirve.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Compraron</b><span>últimos 30 días</span></div>
        {([['Valentina D.', 'Compró después de tu mensaje', '$\u00a077.800', 'g'], ['Agustina L.', 'Compró después de tu mensaje', '$\u00a031.400', 'g'], ['Paula T.', 'Compró sin mensaje', '$\u00a038.900', 'p']] as const).map(([name, how, total, tone]) => <div key={name} className="pnCostRow" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span><b style={{ fontFamily: 'inherit' }}>{name}</b><br/><i className={`pnState ${tone}`}>{how}</i></span><b>{total}</b></div>)}
        <div className="pnCostRow" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>Recuperado con tus mensajes</span><b style={{ color: '#6ee7a8' }}>6 · $&nbsp;214.300</b></div>
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Carritos abandonados está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Nada más que conectar tu tienda de Tiendanube o Shopify. Rentia trae los carritos de los últimos 30 días y los actualiza con cada sincronización de la tienda.'],
    ['¿Rentia le escribe al comprador?', 'No. El mail de la mañana te llega a vos, no al comprador. Al tocar WhatsApp o Mail se abre con el mensaje listo, y vos decidís si lo mandás.'],
    ['¿Cuántas veces conviene escribirle?', 'Dos como mucho. Si a los 2 días no compró, Rentia te propone insistir con un segundo mensaje, y después ya no lo sugiere más: insistir de más molesta.'],
    ['¿Funciona con Shopify y Mercado Libre?', 'Con Shopify ves cada carrito con su monto, productos y fecha, pero Shopify no comparte el contacto del comprador, así que no hay botón de WhatsApp ni de mail y no entran en el aviso de la mañana. Mercado Libre no informa carritos abandonados.'],
    ['¿Quién ve los datos del comprador y por cuánto tiempo?', 'El contacto se guarda cifrado, lo ven solo el propietario, los administradores y quien tenga permiso para editar Ventas, y se borra a los 90 días. La fecha, el importe y los productos del carrito quedan en tu historial.'],
    ['¿Desde cuándo tengo historial?', 'Desde 30 días antes de conectar tu tienda: al conectarla, Rentia trae los carritos del último mes. A partir de ahí, Rentia guarda cada carrito y podés comparar meses.'],
  ],
  more: ['clientes-y-recompra', 'productos', 'publicidad'],
  close: { title: 'Recuperá lo que quedó en el camino.', text: 'Conectá tu tienda y en minutos ves tus carritos abandonados de los últimos 30 días.' },
};

export const carritosAbandonadosMini: { label: string; visual: ReactNode } = {
  label: 'Carritos abandonados',
  visual: <><div className="pnBig">$&nbsp;2.140.000</div><small>quedaron en 64 carritos sin pagar en 30 días</small></>,
};
