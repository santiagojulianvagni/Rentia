// Página "Carritos abandonados" con la plantilla nueva. Los números son ilustrativos; lo que dice
// de Rentia está revisado contra el panel (components/panel/abandoned-carts.tsx y
// lib/abandoned-carts.ts): Rentia no le escribe al comprador, Shopify no comparte el contacto y
// Mercado Libre no informa carritos.
import type { ReactNode } from 'react';
import { Mail, MessageCircle } from 'lucide-react';
import AbandonedCartsScreen from './carritos-abandonados-screen';
import type { FeaturePageData } from './types';

export const carritosAbandonadosPage: FeaturePageData = {
  slug: 'carritos-abandonados',
  title: 'Carritos abandonados de tu tienda: cuánto quedó en el camino y a quién escribirle',
  description: 'Mirá cuánta plata quedó en carritos sin pagar y qué productos se abandonan, en Tiendanube y Shopify. Con Tiendanube, además, a quién escribirle por WhatsApp o mail con el mensaje listo.',
  tag: 'CARRITOS ABANDONADOS',
  heading: ['Las ventas que', 'casi se cierran.'],
  lead: 'Rentia te muestra las compras que llegaron hasta el checkout y no se pagaron: cuánta plata quedó en el camino, qué productos se repiten y a quién escribirle, con el mensaje listo. Tiendanube los deja ver 30 días; Rentia te arma el historial.',
  worksWith: ['tiendanube', 'shopify'],
  screen: <AbandonedCartsScreen/>,
  vs: {
    title: 'Lo que cambia cuando los ves todos juntos',
    today: ['En Tiendanube, los carritos abandonados se ven solo 30 días.', 'No sabés cuánta plata quedó sin cobrar en el mes.', 'Dos personas del equipo le escriben al mismo comprador, o ninguna.', 'No ves que el mismo producto se abandona una y otra vez.'],
    rentia: ['Cada carrito queda en tu historial, más allá de los 30 días.', 'Ves el monto y la tasa de abandono de cualquier período.', 'Al escribirle, el carrito queda marcado como contactado para todo el equipo.', 'Sabés qué producto aparece en más carritos para revisar su precio o su envío.'],
  },
  calc: {
    title: 'Cómo se calcula la tasa de abandono',
    lead: 'De cada 100 compras que llegaron al checkout con los datos de contacto cargados, cuántas no se pagaron:',
    items: [['Carritos sin pagar', '64', 'de tu tienda'], ['Órdenes pagas', '412', 'del mismo período'], ['Llegaron al checkout', '476', '64 + 412'], ['Tasa de abandono', '13 %', '64 ÷ 476']],
    note: <>Solo cuentan las compras que llegaron hasta el checkout y dejaron sus datos: quien miró un producto y se fue antes <b>no es un carrito abandonado</b>. Si tu tienda informa que un carrito se pagó después de que le escribiste, suma en <b>Recuperados después del mensaje</b>.</>,
  },
  features: [
    {
      title: 'A quién escribirle, con el mensaje listo.',
      text: 'Cada carrito de Tiendanube trae el nombre que dejó el comprador, los productos y el monto. Tocás WhatsApp o Email y se abre tu app con un mensaje armado y el link para terminar la compra. Lo mandás vos, cuando tenga sentido: conviene en las primeras 24 horas.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Para contactar</b><span>49 carritos</span></div>
        <ul className="caList"><li><div><span className="caWho">Sofía R.<i className="pnState a">Sin contactar</i></span>Kit rutina de noche<small className="caMeta">18 dic 22:07 · 1 unidad</small>
          <span className="caActions"><span><MessageCircle aria-hidden="true"/>WhatsApp</span><span><Mail aria-hidden="true"/>Email</span></span></div><b>$&nbsp;38.900</b></li></ul>
        <p className="caMsg" style={{ marginTop: 12 }}>¡Hola Sofía! Te escribimos de Tu Tienda. Vimos que dejaste productos en tu carrito. Podés terminar tu compra acá: <u>tutienda.com.ar/checkout/…</u> Si tenés alguna duda, contanos.</p>
      </div>,
    },
    {
      title: 'El producto que se abandona una y otra vez.',
      text: 'Rentia junta todos los carritos del período y te muestra qué productos aparecen en más de ellos. Si uno se repite mucho, el problema puede no ser el comprador: revisá su precio, el envío o las fotos.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Productos en más carritos</b><span>últimos 30 días</span></div>
        {([['Kit rutina de noche', '14', 100], ['Sérum vitamina C', '11', 79], ['Protector solar FPS 50', '9', 64], ['Crema niacinamida', '8', 57]] as const).map(([name, value, width]) => <div key={name} className="pnRoas"><span>{name}</span><div><i className="r" style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Nadie le escribe dos veces al mismo comprador.',
      text: 'Cuando alguien del equipo le escribe, el carrito queda marcado con quién lo hizo y por dónde. Y si tu tienda informa que después se pagó, suma en "Recuperados después del mensaje".',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Contactados</b><span>últimos 30 días</span></div>
        {([['Valentina D.', 'Paula vía WhatsApp · hace 1 día', '$\u00a077.800'], ['Agustina L.', 'Vos vía email · hace 2 días', '$\u00a031.400']] as const).map(([name, who, total]) => <div key={name} className="pnCostRow" style={{ gridTemplateColumns: '1fr auto' }}><span><b>{name}</b><br/><i className="pnState g">Contactado por {who}</i></span><b>{total}</b></div>)}
        <div className="pnCostRow" style={{ gridTemplateColumns: '1fr auto' }}><span>Recuperados después del mensaje</span><b style={{ color: '#6ee7a8' }}>6 · $&nbsp;214.300</b></div>
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Carritos abandonados está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Nada más que conectar tu tienda de Tiendanube o Shopify. Rentia trae los carritos de los últimos 30 días y los actualiza con cada sincronización de la tienda.'],
    ['¿Rentia le escribe al comprador?', 'No. Rentia no manda mails ni mensajes automáticos. Al tocar WhatsApp o Email se abre tu app con el mensaje listo, y vos decidís si lo mandás.'],
    ['¿Funciona con Shopify y Mercado Libre?', 'Con Shopify ves cada carrito con su monto, productos y fecha, pero Shopify no comparte el contacto del comprador, así que no hay botón de WhatsApp ni de mail. Mercado Libre no informa carritos abandonados.'],
    ['¿Quién ve los datos del comprador y por cuánto tiempo?', 'El contacto se guarda cifrado, lo ven solo el propietario, los administradores y quien tenga permiso para editar Ventas, y se borra a los 90 días. La fecha, el importe y los productos del carrito quedan en tu historial.'],
    ['¿Desde cuándo tengo historial?', 'Desde 30 días antes de conectar tu tienda: al conectarla, Rentia trae los carritos del último mes. A partir de ahí, Rentia guarda cada carrito y podés comparar meses.'],
  ],
  more: ['clientes-y-recompra', 'productos', 'publicidad'],
  close: { title: 'Recuperá lo que quedó en el camino.', text: 'Conectá tu tienda y en minutos ves tus carritos abandonados de los últimos 30 días.' },
};

export const carritosAbandonadosMini: { label: string; visual: ReactNode } = {
  label: 'Carritos abandonados',
  visual: <><div className="pnBig">$&nbsp;2.140.000</div><small>quedaron en 64 carritos sin pagar este mes</small></>,
};
