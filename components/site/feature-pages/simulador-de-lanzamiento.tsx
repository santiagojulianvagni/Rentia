// Página "Simulador de lanzamiento" con la plantilla nueva. Los números son ilustrativos y salen de
// la misma cuenta del panel (lib/launch-simulator): tasas de los últimos 60 días de cada canal con
// ventas, ganancia antes de publicidad, precio para un margen y escenarios guardados en el navegador.
import type { ReactNode } from 'react';
import LaunchDemo from './simulador-de-lanzamiento-screen';
import type { FeaturePageData } from './types';

export const simuladorDeLanzamientoPage: FeaturePageData = {
  slug: 'simulador-de-lanzamiento',
  title: 'Simulador de lanzamiento: cuánto te deja un producto o combo nuevo',
  description: 'Cargá el precio y el costo de un producto nuevo o de un combo y mirá cuánto te queda por venta, con las comisiones, impuestos y envíos reales de tu tienda. Probá descuentos y precios antes de lanzarlo.',
  tag: 'SIMULADOR DE LANZAMIENTO',
  heading: ['Antes de lanzar un combo,', 'sabé cuánto te deja.'],
  lead: 'Cargá el precio y el costo de un producto nuevo o de un combo y Rentia te dice cuánto te queda por venta, con las comisiones, los impuestos y el envío promedio que pagaste en los últimos 60 días. Probá descuentos y precios antes de publicarlo.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <LaunchDemo/>,
  vs: {
    title: 'Lo que cambia cuando lo simulás antes',
    today: ['Calculás el margen con una comisión "más o menos".', 'El envío gratis y las cuotas se olvidan en la cuenta.', 'Ponés el descuento de lanzamiento y te enterás del margen después.', 'No sabés cuánto podés pagar por venta en publicidad.'],
    rentia: ['Comisiones e impuestos salen de tus ventas reales de los últimos 60 días.', 'Sumás a la cuenta el envío gratis y el recargo por cuotas.', 'Ves cuánto te deja con cada descuento y qué precio necesitás para tu margen.', 'Te dice lo máximo que podés pagar de publicidad por venta.'],
  },
  calc: {
    lead: 'Una venta del Combo rutina de noche en Tiendanube, sin descuento y con envío gratis:',
    items: [['Precio', '$\u00a039.800', 'lo cargás vos'], ['Productos', '−\u00a0$\u00a016.000', 'suma de los costos'], ['Comisiones', '−\u00a0$\u00a02.587', '6,5 % · tus ventas'], ['Impuestos', '−\u00a0$\u00a01.194', '3 % · tus ventas'], ['Envío gratis', '−\u00a0$\u00a04.200', 'tu promedio por orden'], ['Te queda', '$\u00a015.819 (39,7 %)', 'antes de publicidad']],
    note: <>Con ese margen podés pagar hasta <b>$&nbsp;15.819 de publicidad por venta</b> sin perder plata: un ROAS de equilibrio de <b>2,52x</b>. Y si querés ganar 45 %, el precio tendría que ser <b>$&nbsp;44.400</b>.</>,
  },
  features: [
    {
      title: 'Con tus costos reales, no con promedios de internet.',
      text: 'Rentia toma las comisiones, los impuestos y el envío promedio de tus ventas de los últimos 60 días, en cada canal donde vendiste. Si en Mercado Libre pagás más comisión que en tu tienda, el simulador ya lo sabe.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Tus tasas reales</b><span>últimos 60 días</span></div>
        <div className="slRateRow head"><span>Canal</span><span>Comisión</span><span>Impuestos</span><span>Envío</span></div>
        {([['Tiendanube', '412 órdenes', '6,5 %', '3 %', '$\u00a04.200'], ['Mercado Libre', '538 órdenes', '14,5 %', '3 %', '$\u00a05.600']] as const).map(([name, orders, fee, tax, ship]) => <div key={name} className="slRateRow"><span>{name}<small>{orders}</small></span><b>{fee}</b><b>{tax}</b><b>{ship}</b></div>)}
      </div>,
    },
    {
      title: 'El precio que necesitás para tu margen.',
      text: 'Decile cuánto querés ganar y te da el precio de lista, con el mismo descuento y los mismos costos. Y si vendés en más de un canal, te muestra en cuál te deja más el mismo producto.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Combo rutina de noche</b><span>$&nbsp;39.800</span></div>
        <div className="slBigLine"><span>Precio para ganar 45 %</span><b>$&nbsp;44.400</b></div>
        <div className="slCompare"><span className="slLabel">Si lo vendés en…</span>
          {([['Tiendanube', '$\u00a015.819', '39,7 %', true], ['Mercado Libre', '$\u00a011.235', '28,2 %', false]] as const).map(([name, profit, margin, best]) => <div key={name} className="slCompareRow"><span>{name}{best && <i className="pnState g">Te deja más</i>}</span><b>{profit}</b><small>{margin}</small></div>)}
        </div>
      </div>,
    },
    {
      title: 'Guardá escenarios y compará.',
      text: 'Probá el combo con y sin descuento, o en otro canal, y guardá cada opción para verlas lado a lado antes de decidir. También podés partir de un producto que ya vendés: Rentia completa su precio y, si ya lo cargaste, su costo.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Escenarios guardados</b><span>Combo rutina de noche</span></div>
        <div className="slRateRow head"><span>Escenario</span><span>Ganancia</span><span>Margen</span><span>ROAS eq.</span></div>
        {([['Sin descuento', 'Tiendanube', '$\u00a015.819', '39,7 %', '2,52x'], ['15 % de descuento', 'Tiendanube', '$\u00a010.416', '30,8 %', '3,25x'], ['Sin descuento', 'Mercado Libre', '$\u00a011.235', '28,2 %', '3,54x']] as const).map(([name, where, profit, margin, roas]) => <div key={name + where} className="slRateRow"><span>{name}<small>{where}</small></span><b>{profit}</b><b>{margin}</b><b>{roas}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. El Simulador de lanzamiento está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Nada especial. Con tu tienda conectada y ventas de los últimos 60 días, Rentia ya conoce tus comisiones, impuestos y envíos. Vos cargás el precio y el costo (en un combo, la suma de los costos) o partís de un producto que ya vendés.'],
    ['¿Y si todavía no tengo ventas?', 'El simulador necesita ventas de los últimos 60 días en el canal para conocer tus costos reales. Sin ventas, todavía no puede calcular. Y solo te muestra los canales donde vendiste en ese período.'],
    ['¿Es lo mismo que el Simulador de precio?', 'No. Este usa el promedio de comisiones de cada canal en tus ventas recientes y sirve para cualquier producto o combo, también antes de publicarlo. El Simulador de precio es solo de Mercado Libre: toma una publicación tuya y le pide a Mercado Libre la comisión y el envío exactos para cada precio.'],
    ['¿La ganancia incluye la publicidad?', 'No: es antes de publicidad. Por eso te muestra lo máximo que podés pagar de publicidad por venta y tu ROAS de equilibrio. Si tus anuncios venden por encima de eso, ganás.'],
    ['¿Publica el producto o cambia precios?', 'No. Es solo una simulación: no crea publicaciones ni toca precios en tu tienda ni en Mercado Libre. Los escenarios que guardás quedan en tu navegador.'],
  ],
  more: ['simulador-de-precio', 'productos', 'publicidad'],
  close: { title: 'Lanzá sabiendo cuánto te deja.', text: 'Conectá tu tienda y probá tu próximo combo con tus costos reales.' },
};

export const simuladorDeLanzamientoMini: { label: string; visual: ReactNode } = {
  label: 'Lanzamiento',
  visual: <><div className="pnBig">$&nbsp;15.819</div><small>te deja el combo por venta, antes de publicidad</small></>,
};
