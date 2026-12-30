// Página "Flujo de caja" con la plantilla nueva. Los números son ilustrativos; lo que dice de Rentia
// está revisado contra la sección Cashflow del panel (30/12/2026): components/panel/cashflow.tsx,
// cashflow-payments.tsx, cash-accounts.tsx y mercado-pago-receivables.tsx; lib/cashflow.ts y lib/receivables.ts.
// Los cobros por venir son los de Pago Nube (con el plazo cargado), los de Mercado Libre (al entregar) y los
// de Mercado Pago si la tienda lo conectó. Los saldos de las cuentas los escribe la tienda: el saldo de
// Mercado Pago tampoco llega solo.
import type { ReactNode } from 'react';
import FlujoDeCajaScreen from './flujo-de-caja-screen';
import type { FeaturePageData } from './types';

const row = { gridTemplateColumns: '72px minmax(0,1fr) auto' };

export const flujoDeCajaPage: FeaturePageData = {
  slug: 'flujo-de-caja',
  title: 'Flujo de caja y punto de equilibrio de tu tienda online',
  description: 'Cómo cerrarías el mes, cuánto te falta vender para cubrir tus gastos fijos, qué plata está por entrar y qué sale en las próximas 5 semanas.',
  tag: 'FLUJO DE CAJA',
  heading: ['Sabé hoy cómo vas', 'a terminar el mes.'],
  lead: 'Rentia te dice cómo cerrarías el mes si seguís vendiendo así, cuánto te falta vender para cubrir tus gastos fijos y qué plata entra y sale en las próximas semanas. Con tiempo para decidir, no a fin de mes.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <FlujoDeCajaScreen/>,
  vs: {
    title: 'Lo que cambia cuando ves la plata que viene',
    today: ['Te enterás de que no llegaste a cubrir los gastos cuando ya terminó el mes.', 'No sabés cuánto tenés que vender por día para no perder plata.', 'El sueldo, el alquiler y el pago al proveedor caen la misma semana y te agarran sin plata.', 'Subir la publicidad o los precios es una apuesta a ciegas.'],
    rentia: ['Ves cada día cuánto llevás ganado y cómo cerrarías el mes.', 'Sabés cuánto te falta vender, con tus gastos fijos y lo que te deja cada venta.', 'Un calendario de 5 semanas muestra cada pago en su fecha y el saldo que te queda.', 'Probás otra publicidad u otros precios antes de cambiar nada.'],
  },
  calc: {
    title: 'Cómo sale el cierre del mes',
    lead: 'Es el 16 de diciembre. Vendés $\u00a0460.000 por día y tus gastos fijos son $\u00a01.950.000 por mes:',
    items: [['Ganancia hasta hoy', '$\u00a0635.148', 'del 1 al 16'], ['Las ventas que faltan', '+\u00a0$\u00a01.656.000', '15 días, después de publicidad'], ['Gastos fijos que faltan', '−\u00a0$\u00a0943.548', '15 de 31 días'], ['Cierre de diciembre', '$\u00a01.347.600', 'si seguís igual']],
    note: <>Para no perder plata necesitás vender $&nbsp;8.125.000 en el mes. Llevás $&nbsp;6.840.000: <b>te faltan $&nbsp;1.285.000</b>. De cada $&nbsp;100 que vendés te quedan $&nbsp;24 después de productos, envíos, comisiones, impuestos y publicidad. Si los anuncios se llevan más, tenés que vender más.</>,
  },
  features: [
    {
      title: 'La plata que está por entrar, con fecha.',
      text: 'Rentia te muestra cuándo cobrás lo que ya vendiste, con las comisiones descontadas. Pago Nube, según los días en que te paga. Mercado Libre, cuando se entrega cada envío. Y si conectás tu Mercado Pago, lo que te libera cada día.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Plata por cobrar</b><span>de ventas que ya hiciste</span></div>
        {([['jue 17/12', 'Pago Nube · 9 ventas', '$\u00a0318.000'], ['vie 18/12', 'Pago Nube · 11 ventas', '$\u00a0412.000'], ['+ 4 días', 'Pago Nube · 44 ventas', '$\u00a01.440.000'], ['Al entregar', 'Mercado Libre · 9 en camino', '$\u00a0360.000'], ['vie 18/12', 'Mercado Pago · 7 cobros', '$\u00a0240.000'], ['mar 22/12', 'Mercado Pago · 5 cobros', '$\u00a0185.000'], ['Total', 'Por cobrar', '$\u00a02.955.000']] as const).map(([when, what, value]) => <div key={what} className="pnCostRow" style={row}><small>{when}</small><span>{what}</span><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Tu plata de hoy y todo lo que tenés que pagar.',
      text: 'Escribís cuánto tenés en cada cuenta, en pesos o en dólares, y Rentia lo suma. Después anotás lo que viene: el proveedor, los impuestos, la deuda de publicidad o tu retiro. El calendario lo pone en su fecha y te muestra cuánto te queda cada semana.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Plata disponible</b><span>hoy</span></div>
        {([['Pesos', 'Mercado Pago', '$\u00a01.240.000'], ['Pesos', 'Banco', '$\u00a0860.000'], ['US$\u00a01.500', 'Dólares a $\u00a01.180', '$\u00a01.770.000'], ['Pesos', 'Efectivo', '$\u00a0150.000'], ['Total', 'Saldo de hoy', '$\u00a04.020.000'], ['mié 23/12', 'Pago anotado: retiro mío', '−\u00a0$\u00a0400.000']] as const).map(([kind, name, value]) => <div key={name} className="pnCostRow" style={row}><small>{kind}</small><span>{name}</span><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Cuánto te falta para ganar lo que querés.',
      text: 'Escribís cuánto querés ganar en el mes y Rentia te muestra dos caminos: vender más, o vender lo mismo y que te quede más. Con números por día, para saber si es posible.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Quiero ganar $&nbsp;2.000.000</b><span>en diciembre</span></div>
        {([['Hoy', 'A este ritmo cerrás con', '$\u00a01.347.600'], ['Camino 1', 'Vender por día (hoy, $\u00a0460.000)', '$\u00a0641.222'], ['', 'Es más de lo que vendés hoy', '+ 39 %'], ['Camino 2', 'Publicidad por día (hoy, $\u00a0105.800)', '$\u00a062.307'], ['', 'De cada $\u00a0100 te quedan, en vez de $\u00a024', '$\u00a033,5']] as const).map(([label, text, value]) => <div key={text} className="pnCostRow" style={row}><small>{label}</small><span>{text}</span><b>{value}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Flujo de caja está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Tus gastos fijos del mes (alquiler, sueldos, herramientas), con su día de pago si querés verlos en el calendario. Si cobrás con Pago Nube, a los cuántos días te paga. Y, si querés partir de tu saldo real, cuánto tenés en cada cuenta.'],
    ['¿Cómo sé cuánto tengo que vender para no perder?', 'Rentia mira cuánto te falta cubrir de tus gastos fijos y cuánto te deja cada venta después de productos, envíos, comisiones, impuestos y publicidad. También se llama punto de equilibrio. Si hoy cada venta no deja nada, te lo decimos en lugar de mostrar un número.'],
    ['¿De dónde salen los cobros por venir?', 'De tus ventas. Pago Nube, según los días que cargaste (1, 7 o 14). Mercado Libre, cuando se entrega cada envío. Mercado Pago, día por día, si lo conectás. Lo que cobrás por transferencia, en efectivo o con otros medios no se suma, porque no sabemos en qué fecha entra.'],
    ['¿Se conecta a mi banco o a Mercado Pago?', 'A tu banco, no. Tu Mercado Pago lo podés conectar si vendés en Tiendanube o Mercado Libre: Rentia lee tus cobros y cuándo se liberan, y no puede mover tu plata. El saldo de cada cuenta, también el de Mercado Pago, lo escribís vos.'],
    ['¿Y si mis ventas se frenan?', 'Te avisamos. Si en los últimos 5 días vendiste mucho menos que tu promedio, ves cómo cerrarías el mes si sigue así, además del cierre con el promedio de 14 días.'],
    ['¿Qué tan exacta es la cuenta?', 'Es una estimación: supone que seguís vendiendo y gastando en publicidad como en los últimos 14 días, y que reponés la mercadería que vendés. Sirve para anticiparte, no es una garantía.'],
  ],
  more: ['estado-de-resultados', 'importaciones', 'ganancia-real'],
  close: { title: 'Que fin de mes no te tome por sorpresa.', text: 'Conectá tu tienda, cargá tus gastos fijos y mirá cómo venís hoy.' },
};

// Mini pantalla para las tarjetas de "Seguí explorando" de otras páginas. Datos ilustrativos.
export const flujoDeCajaMini: { label: string; visual: ReactNode } = {
  label: 'Cómo cerrás el mes',
  visual: <><div className="pnBig">Día 19</div><small>cubrís tus gastos fijos del mes, a este ritmo</small></>,
};
