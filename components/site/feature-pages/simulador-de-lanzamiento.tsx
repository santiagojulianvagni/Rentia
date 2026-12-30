// Página "Simulador de lanzamiento" con la plantilla nueva. Los números son ilustrativos y salen de las
// mismas cuentas del panel (lib/launch-simulator). Lo que dice está revisado contra el panel: pestaña
// «Producto nuevo» de Simuladores (components/panel/launch-simulator.tsx y simulator-shared.tsx),
// escenarios guardados en la cuenta (app/api/simulations/route.ts, lib/simulator-scenarios.ts) y tarifa
// oficial de Mercado Libre para una publicación parecida (lib/meli-price-calc.ts).
import type { ReactNode } from 'react';
import LaunchDemo from './simulador-de-lanzamiento-screen';
import type { FeaturePageData } from './types';

export const simuladorDeLanzamientoPage: FeaturePageData = {
  slug: 'simulador-de-lanzamiento',
  title: 'Simulador de lanzamiento: cuánto te deja un producto o combo nuevo',
  description: 'Cargá el precio y el costo de un producto nuevo o de un combo y mirá cuánto ganás por venta, con comisiones, impuestos, envío y publicidad. Y cuántas unidades tenés que vender para recuperar lo que invertís.',
  tag: 'SIMULADOR DE LANZAMIENTO',
  heading: ['Antes de lanzar un combo,', 'sabé cuánto te deja.'],
  lead: 'Cargá el precio y el costo de un producto nuevo o de un combo. Rentia te dice cuánto ganás por venta, con tus comisiones, tus impuestos, el envío y la publicidad, y cuántas unidades tenés que vender para recuperar lo que ponés.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <LaunchDemo/>,
  vs: {
    title: 'Lo que cambia cuando lo simulás antes',
    today: ['Calculás el margen con una comisión "más o menos".', 'El envío gratis, las cuotas y la publicidad se olvidan en la cuenta.', 'Ponés el descuento de lanzamiento y te enterás del margen después.', 'Comprás mercadería sin saber cuándo recuperás la plata.'],
    rentia: ['Las comisiones y el envío salen de tus ventas de los últimos 60 días.', 'Ves cuánto ganás por venta con la publicidad ya restada.', 'Probás descuentos y sabés qué precio necesitás para tu margen.', 'Sabés cuántas unidades tenés que vender para recuperar lo que invertís.'],
  },
  calc: {
    lead: 'Una venta del Combo rutina de noche en Tiendanube, sin descuento y con envío gratis:',
    items: [['Precio', '$\u00a039.800', 'lo cargás vos'], ['Productos', '−\u00a0$\u00a016.000', 'suma de los costos'], ['Comisiones', '−\u00a0$\u00a02.587', '6,5 % · tus ventas'], ['Impuestos', '−\u00a0$\u00a01.194', '3 % · el que cargaste'], ['Envío gratis', '−\u00a0$\u00a04.200', 'tu promedio por venta'], ['Te queda', '$\u00a015.819 (39,7 %)', 'antes de publicidad']],
    note: <>Con <b>$&nbsp;5.200 de publicidad por venta</b>, ganás <b>$&nbsp;10.619</b>. Lo máximo que podés gastar en publicidad sin perder plata son $&nbsp;15.819 por venta. Y si querés ganar 30 % con la publicidad incluida, el precio tendría que ser <b>$&nbsp;42.000</b>.</>,
  },
  features: [
    {
      title: 'Con tus costos reales, no con promedios de internet.',
      text: 'En Tiendanube y Shopify usa las comisiones y el envío de tus ventas de los últimos 60 días. Podés elegir cómo te pagan: transferencia, 1 pago o en cuotas, cada una con lo que te cobraron de verdad. En Mercado Libre elegís una publicación parecida y le pedimos la comisión y el envío de hoy.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Lo que te cobran</b><span>de cada venta</span></div>
        <div className="slRateRow head"><span>Canal</span><span>Comisión</span><span>Impuestos</span><span>Envío</span></div>
        {([['Tiendanube', 'Tus últimas 412 ventas', '6,5 %', '3 %', '$\u00a04.200'], ['Mercado Libre', 'Tarifa oficial de hoy · Clásica', '14,5 %', '3 %', '$\u00a05.600']] as const).map(([name, detail, fee, tax, ship]) => <div key={name} className="slRateRow"><span>{name}<small>{detail}</small></span><b>{fee}</b><b>{tax}</b><b>{ship}</b></div>)}
      </div>,
    },
    {
      title: 'Cuánto tenés que vender para recuperar la plata.',
      text: 'Cargá cuántas unidades vas a comprar y los otros gastos del lanzamiento, como fotos, muestras o envases. Rentia te dice cuánto invertís, con cuántas ventas lo recuperás y cuánto ganás si vendés todo.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>100 combos</b><span>y $&nbsp;120.000 de otros gastos</span></div>
        <div className="slSteps"><div><span>Invertís</span><b>$&nbsp;1.720.000</b></div><div><span>Lo recuperás vendiendo</span><b className="pos">65 unidades</b></div><div><span>Si vendés todo, ganás</span><b className="pos">$&nbsp;941.900</b></div></div>
      </div>,
    },
    {
      title: 'Qué precio necesitás y dónde te deja más.',
      text: 'Decile cuánto querés ganar y te da el precio, con el mismo descuento, los mismos costos y la publicidad incluida. Y si vendés en más de un canal, te muestra en cuál te deja más el mismo producto.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Combo rutina de noche</b><span>$&nbsp;39.800</span></div>
        <div className="slBigLine"><span>Precio para ganar 30 %</span><b>$&nbsp;42.000</b></div>
        <div className="slCompare"><span className="slLabel">Si lo vendés en…</span>
          {([['Tiendanube', '$\u00a015.819', '39,7 %', true], ['Mercado Libre', '$\u00a011.235', '28,2 %', false]] as const).map(([name, profit, margin, best]) => <div key={name} className="slCompareRow"><span>{name}{best && <i className="pnState g">Te deja más</i>}</span><b>{profit}</b><small>{margin}</small></div>)}
          <small className="slHint">Es lo que te queda por venta antes de la publicidad.</small>
        </div>
      </div>,
    },
    {
      title: 'Guardá escenarios y decidan en equipo.',
      text: 'Probá el combo con y sin descuento, o en otro canal, y guardá cada opción. Quedan en tu cuenta: las ve todo tu equipo, desde cualquier dispositivo. Tocás una y se vuelve a abrir como la dejaste.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Escenarios guardados</b><span>Antes y después de la publicidad</span></div>
        <div className="slRateRow head"><span>Escenario</span><span>Antes</span><span>Después</span><span>Margen</span></div>
        {([['Sin descuento', 'Tiendanube', '$\u00a015.819', '$\u00a010.619', '39,7 %'], ['Con 15 % de descuento', 'Tiendanube', '$\u00a010.416', '$\u00a05.216', '30,8 %'], ['Sin descuento', 'Mercado Libre', '$\u00a011.235', '$\u00a09.135', '28,2 %']] as const).map(([name, where, before, after, margin]) => <div key={name + where} className="slRateRow"><span>{name}<small>{where}</small></span><b>{before}</b><b>{after}</b><b>{margin}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. El Simulador de lanzamiento está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Casi nada. Con tu tienda conectada, Rentia ya conoce tus comisiones y tus envíos. Los impuestos son los que cargaste en Rentia: si todavía no los cargaste, te avisa y podés probar con un porcentaje de ejemplo. Vos ponés el precio y el costo, o buscás productos de tu tienda y Rentia los completa.'],
    ['¿Y si todavía no tengo ventas?', 'En Tiendanube y Shopify necesita ventas de los últimos 60 días para conocer tus comisiones y tu envío. En Mercado Libre alcanza con tener publicaciones: usa la tarifa oficial de hoy, aunque no hayas vendido.'],
    ['¿Cómo armo un combo?', 'Buscás los productos de tu tienda y los vas sumando, con la cantidad de cada uno. Rentia suma los costos y te muestra cuánto valen por separado, para que veas qué descuento estás dando.'],
    ['¿La ganancia incluye la publicidad?', 'Vos elegís. Arranca restando lo que gastaste en publicidad por cada venta en los últimos 60 días, y podés cambiar ese número o sacarlo. También ves lo máximo que podés gastar por venta sin perder plata.'],
    ['¿Es lo mismo que el Simulador de precio?', 'No. Este es para algo que todavía no vendés: un producto nuevo o un combo. El Simulador de precio es para cambiarle el precio a algo que ya tenés publicado. En Rentia están juntos, en la sección Simuladores.'],
    ['¿Publica el producto o cambia precios?', 'No. Es solo una simulación: no crea publicaciones ni toca precios en tu tienda ni en Mercado Libre.'],
  ],
  more: ['simulador-de-precio', 'productos', 'publicidad'],
  close: { title: 'Lanzá sabiendo cuánto te deja.', text: 'Conectá tu tienda y probá tu próximo combo con tus costos reales.' },
};

export const simuladorDeLanzamientoMini: { label: string; visual: ReactNode } = {
  label: 'Lanzamiento',
  visual: <><div className="pnBig">$&nbsp;10.619</div><small>te deja el combo por venta, con la publicidad ya restada</small></>,
};
