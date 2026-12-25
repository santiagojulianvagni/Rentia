// Página "Flujo de caja" con la plantilla nueva. Los números son ilustrativos; lo que dice de Rentia
// está revisado contra el panel (components/panel/cashflow.tsx, lib/cashflow.ts, lib/receivables.ts):
// los cobros por venir son solo los de Pago Nube (con el plazo configurado) y Mercado Libre (al
// entregar); lo cobrado con Mercado Pago, transferencia o efectivo no tiene fecha conocida y no se suma.
// Los saldos de las cuentas los carga la tienda: Rentia no se conecta a bancos ni a Mercado Pago.
import type { ReactNode } from 'react';
import FlujoDeCajaScreen from './flujo-de-caja-screen';
import type { FeaturePageData } from './types';

const row = { gridTemplateColumns: '72px 1fr auto' };

export const flujoDeCajaPage: FeaturePageData = {
  slug: 'flujo-de-caja',
  title: 'Flujo de caja y punto de equilibrio de tu tienda online',
  description: 'Cuánto tenés que vender para cubrir tus gastos fijos, cómo cerrarías el mes, qué plata está por entrar y qué sale en las próximas 5 semanas.',
  tag: 'FLUJO DE CAJA',
  heading: ['Sabé hoy cómo vas', 'a terminar el mes.'],
  lead: 'Rentia te dice cuánto tenés que vender para cubrir tus gastos fijos, cómo cerrarías el mes si seguís vendiendo así y qué plata entra y sale en las próximas semanas. Con tiempo para decidir, no a fin de mes.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <FlujoDeCajaScreen/>,
  vs: {
    title: 'Lo que cambia cuando ves la plata que viene',
    today: ['Te enterás de que no llegaste a cubrir los gastos cuando ya terminó el mes.', 'No sabés cuánto tenés que vender por día para no perder plata.', 'El sueldo, el alquiler y el pago al proveedor caen la misma semana y te agarran sin plata.', 'Subir la publicidad o los precios es una apuesta a ciegas.'],
    rentia: ['Ves cada día cuánto llevás cubierto y cuánto te falta vender.', 'Tu punto de equilibrio sale de tus gastos fijos y tu margen real.', 'Un calendario de 5 semanas muestra cada pago en su fecha y el saldo que te queda.', 'El simulador te muestra cómo cerrarías el mes antes de cambiar nada.'],
  },
  calc: {
    title: 'Cómo sale tu punto de equilibrio',
    lead: 'Lo que tenés que facturar en el mes para cubrir tus gastos fijos:',
    items: [['Gastos fijos', '$\u00a01.950.000', 'alquiler, sueldos, contador, apps'], ['Dividido tu margen', '÷ 24 %', 'después de costos y publicidad'], ['Punto de equilibrio', '$\u00a08.125.000', 'facturación del mes']],
    note: <>Al día 16 llevás $&nbsp;6.840.000: <b>te faltan $&nbsp;1.285.000</b>, unos $&nbsp;85.667 por día en los 15 días que quedan. El margen es lo que te queda de cada venta después de productos, envíos, comisiones, impuestos y publicidad: si los anuncios se llevan más, el punto de equilibrio sube.</>,
  },
  features: [
    {
      title: 'La plata que está por entrar, con fecha.',
      text: 'Rentia estima cuándo cobrás lo que ya vendiste: Pago Nube según el plazo de acreditación que configuraste y Mercado Libre cuando se entrega cada envío, ya sin comisiones. Lo cobrado con Mercado Pago, transferencia o efectivo no tiene fecha conocida, así que no lo suma.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Plata por cobrar</b><span>de ventas que ya hiciste</span></div>
        {([['jue 17/12', 'Pago Nube · 9 ventas', '$\u00a0318.000'], ['vie 18/12', 'Pago Nube · 11 ventas', '$\u00a0412.000'], ['lun 21/12', 'Pago Nube · 14 ventas', '$\u00a0390.000'], ['+ 3 días', 'Pago Nube · 30 ventas', '$\u00a01.050.000'], ['Al entregar', 'Mercado Libre · 9 en camino', '$\u00a0360.000'], ['Total', 'Por cobrar', '$\u00a02.530.000']] as const).map(([when, what, value]) => <div key={when} className="pnCostRow" style={row}><small>{when}</small><span>{what}</span><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Tu plata de hoy, en un solo número.',
      text: 'Cargás cuánto tenés en cada cuenta (Mercado Pago, banco, dólares, efectivo) y Rentia lo suma en pesos con la cotización del dólar que elegiste. Ese total es el punto de partida del calendario. No nos conectamos a tu banco: no compartís ningún acceso.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Plata disponible</b><span>actualizado hoy</span></div>
        {([['Pesos', 'Mercado Pago', '$\u00a01.240.000'], ['Pesos', 'Banco', '$\u00a0860.000'], ['US$\u00a01.500', 'Dólares a $\u00a01.180', '$\u00a01.770.000'], ['Pesos', 'Efectivo', '$\u00a0150.000'], ['Total', 'Saldo de hoy', '$\u00a04.020.000']] as const).map(([kind, name, value]) => <div key={name} className="pnCostRow" style={row}><small>{kind}</small><span>{name}</span><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Cuánto vender para ganar lo que querés.',
      text: 'Escribí cuánto querés ganar en el mes y Rentia te dice cuánto tenés que facturar con tu margen de hoy, cuántas órdenes son y cuánto por día. O cuánto tendría que mejorar tu margen si vendés lo mismo.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Quiero ganar $&nbsp;2.000.000</b><span>en diciembre</span></div>
        {([['Vender', 'En el mes (hoy proyectás $\u00a013.740.000)', '$\u00a016.458.333'], ['Es', 'Más que tu proyección', '+ 20 %'], ['Órdenes', 'Hoy proyectás 382', '458'], ['Por día', 'Promedio', '$\u00a0530.914'], ['O bien', 'Margen de 24,0 % a 28,7 %', '+ 4,7 pts']] as const).map(([label, text, value]) => <div key={label} className="pnCostRow" style={row}><small>{label}</small><span>{text}</span><b>{value}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Flujo de caja está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Tus gastos fijos del mes (alquiler, sueldos, herramientas), con su día de pago si querés verlos en el calendario. Para estimar los cobros de Pago Nube, su plazo de acreditación. Y, si querés partir de tu saldo real, cuánto tenés en cada cuenta.'],
    ['¿Cómo se calcula el punto de equilibrio?', 'Tus gastos fijos del mes divididos por lo que te queda de cada peso vendido después de productos, envíos, comisiones, impuestos y publicidad. Si con el margen de hoy las ventas no cubren sus costos o la publicidad, te lo decimos en lugar de mostrar un número.'],
    ['¿De dónde salen los cobros por venir?', 'De tus ventas: Pago Nube según el plazo que configuraste (1, 7 o 14 días) y Mercado Libre cuando se entrega cada envío. La plata que retiene Mercado Pago y lo cobrado por transferencia o en efectivo no se suman, porque no sabemos cuándo se acredita.'],
    ['¿Se conecta a mi banco o a Mercado Pago?', 'No. Los saldos los cargás vos, en pesos o en dólares, y los actualizás cuando quieras. Así no compartís accesos bancarios.'],
    ['¿Qué tan exacta es la proyección?', 'Es una estimación: supone que seguís vendiendo como en los últimos 14 días y que reponés la mercadería que vendés. No incluye las ventas que cargaste sin costos. Sirve para anticiparte, no es una garantía.'],
  ],
  more: ['estado-de-resultados', 'importaciones', 'ganancia-real'],
  close: { title: 'Que fin de mes no te tome por sorpresa.', text: 'Conectá tu tienda, cargá tus gastos fijos y mirá cómo venís hoy.' },
};

// Mini pantalla para las tarjetas de "Seguí explorando" de otras páginas. Datos ilustrativos.
export const flujoDeCajaMini: { label: string; visual: ReactNode } = {
  label: 'Punto de equilibrio',
  visual: <><div className="pnBig">Día 19</div><small>cubrís tus gastos fijos del mes, a este ritmo</small></>,
};
