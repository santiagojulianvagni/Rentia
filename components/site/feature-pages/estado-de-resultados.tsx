// Página "Estado de resultados" con la plantilla nueva. Los números son ilustrativos; lo que dice de
// Rentia está revisado contra el panel (30/12/2026): components/panel/income-statement.tsx, statement-story.tsx
// y statement-year.tsx; lib/income-statement.ts y lib/statement-view.ts (meses, comparación y detalle). Un mes
// contra el anterior o mes a mes, con descarga en Excel (.xlsx) y PDF (para imprimir o guardar).
import type { ReactNode } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import EstadoDeResultadosScreen from './estado-de-resultados-screen';
import type { FeaturePageData } from './types';

const row = { gridTemplateColumns: '80px minmax(0,1fr) auto' };

export const estadoDeResultadosPage: FeaturePageData = {
  slug: 'estado-de-resultados',
  title: 'Estado de resultados mensual de tu tienda online',
  description: 'Facturación, costo de productos, envíos, comisiones, impuestos, publicidad y gastos fijos de cada mes, con lo que cambió contra el anterior. Para descargar en Excel o PDF.',
  tag: 'ESTADO DE RESULTADOS',
  heading: ['Tu mes entero,', 'en una sola hoja.'],
  lead: 'Rentia arma solo el estado de resultados de cada mes: lo que facturaste, lo que se llevó cada costo y lo que te quedó. Te dice qué cambió contra el mes anterior y lo descargás en Excel o PDF para tu contador.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre', 'meta', 'google', 'tiktok'],
  screen: <EstadoDeResultadosScreen/>,
  vs: {
    title: 'Lo que cambia cuando el mes se arma solo',
    today: ['A fin de mes juntás reportes de cada plataforma en una planilla.', 'Ves que ganaste menos, pero no qué costo creció.', 'Comparar con el mes anterior es rehacer todo.', 'Tu contador te pide los números y tardás días.'],
    rentia: ['El estado de resultados se arma con las ventas, costos y publicidad que ya están en Rentia.', 'Te dice en una frase cuánto cambió tu ganancia y qué costo la movió.', 'Todos los meses uno al lado del otro, sin rehacer nada.', 'Excel o PDF en un clic, listo para mandar.'],
  },
  calc: {
    title: 'De la facturación al resultado neto',
    lead: 'Noviembre de una tienda de cosmética, en cuatro pasos:',
    items: [['Facturación', '$\u00a014.620.000', '412 ventas cobradas'], ['Costos de las ventas', '−\u00a0$\u00a07.748.800', 'productos, envíos, comisiones, impuestos'], ['Publicidad', '−\u00a0$\u00a03.101.000', 'de tus cuentas conectadas'], ['Gastos fijos', '−\u00a0$\u00a01.950.000', 'los cargás una vez'], ['Resultado neto', '$\u00a01.820.200 (12,5 %)', 'igual que en el panel']],
    note: <>Ese mes facturó 8 % más que octubre pero <b>ganó 22 % menos</b>: la publicidad subió $&nbsp;881.000, de $&nbsp;2.220.000 a $&nbsp;3.101.000. Sin el estado de resultados, eso se ve recién cuando falta la plata.</>,
  },
  features: [
    {
      title: 'Qué cambió, dicho en una frase.',
      text: 'Antes de la tabla, Rentia te cuenta el mes: cuánto más o menos vendiste, cuánto más o menos ganaste y qué costo lo explica. Si el mes está en curso, lo compara con los mismos días del mes anterior, para que sea justo.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Qué cambió</b><span>noviembre contra octubre</span></div>
        {([['Ventas', 'Vendiste más', '+\u00a0$\u00a01.080.000'], ['Ganancia', 'Ganaste menos', '−\u00a0$\u00a0509.000'], ['Publicidad', 'El costo que más cambió', '+\u00a0$\u00a0881.000'], ['Te quedó', 'De lo que vendiste; antes, 17,2 %', '12,5 %']] as const).map(([label, text, value]) => <div key={label} className="pnCostRow" style={row}><small>{label}</small><span>{text}</span><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Cada costo, con su peso y su detalle.',
      text: 'Al lado de cada renglón ves qué parte de lo que facturaste se llevó. Y si lo tocás, se abre: la publicidad por plataforma, las comisiones por quién te las cobró, las ventas por canal y cada gasto fijo con su nombre.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Noviembre 2026</b><span>% de facturación</span></div>
        {([['Costo de productos', '34,0 %', 68], ['Publicidad', '21,2 %', 42], ['Costos fijos', '13,3 %', 27], ['Envíos', '9,0 %', 18], ['Comisiones', '7,0 %', 14], ['Impuestos', '3,0 %', 6]] as const).map(([name, value, width]) => <div key={name} className="pnRoas"><span>{name}</span><div><i className="a" style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Todos tus meses, uno al lado del otro.',
      text: 'La vista «Mes a mes» suma los últimos 12 meses o un año entero: cuánto vendiste, cuánto te quedó, cuál fue tu mejor mes y cada renglón con su total. Tocás un mes y se abre su detalle.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Ganancia de cada mes</b><span>2026</span></div>
        {([['Agosto', '$\u00a01.945.400'], ['Septiembre', '$\u00a01.946.600'], ['Octubre', '$\u00a02.329.200'], ['Noviembre', '$\u00a01.820.200'], ['Total', '$\u00a08.041.400']] as const).map(([name, value]) => <div key={name} className="pnCostRow" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{name}</span><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Listo para tu contador.',
      text: 'El Excel trae el mes, el detalle de cada renglón, los canales por separado y los últimos 12 meses. El PDF es una hoja limpia para imprimir o guardar. Si todavía no cargaste tus impuestos, lo dicen: «Sin cargar», en vez de un cero.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Descargas</b><span><FileSpreadsheet aria-hidden="true" style={{ width: 16, height: 16, verticalAlign: '-3px' }}/> noviembre 2026</span></div>
        {([['Excel', 'Cuatro hojas: mes, detalle, canales y mes a mes', <Download key="x" aria-hidden="true" style={{ width: 16, height: 16 }}/>], ['PDF', 'Una hoja para imprimir o guardar', <Printer key="p" aria-hidden="true" style={{ width: 16, height: 16 }}/>]] as const).map(([label, text, end]) => <div key={label} className="pnCostRow" style={row}><small>{label}</small><span>{text}</span><b>{end}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. El estado de resultados está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tus canales y cargar el costo de tus productos. Para que el resultado neto sea real, cargá también tus impuestos y tus gastos del mes (alquiler, sueldos, herramientas) en «Envíos, impuestos y gastos». Si no los cargás, no se descuentan.'],
    ['¿Coincide con la ganancia del panel?', 'Sí. Usa los mismos números que el inicio del panel, así que el resultado neto es la ganancia de ese mes.'],
    ['¿Qué meses puedo ver?', 'Desde tu primer mes con ventas en Rentia. Cuánto para atrás depende de tu plan: 12 meses en Gratis y Starter, 24 en Growth y 36 en Pro y Scale. El mes en curso también está, y se compara con los mismos días del mes anterior.'],
    ['¿Incluye las ventas de mi local?', 'Las ventas de tu local, ferias o WhatsApp que cargás en «Otros canales» con su costo, sí. Las que no tienen costo quedan afuera para no inflar el resultado, y te decimos cuánto suman.'],
    ['¿Y si falta la publicidad de un mes?', 'Te avisamos. Si un mes con ventas figura sin publicidad y no es lo normal en tu tienda, lo marcamos: la ganancia real de ese mes es menor.'],
    ['¿Reemplaza a mi contador?', 'No. Es una lectura de gestión para decidir mejor: no es un balance contable ni presenta impuestos. Los impuestos que ves son el porcentaje que cargaste.'],
  ],
  more: ['ganancia-real', 'flujo-de-caja', 'publicidad'],
  close: { title: 'Cerrá el mes sabiendo qué pasó.', text: 'Conectá tu tienda y mirá tu estado de resultados sin armar ninguna planilla.' },
};

// Mini pantalla para las tarjetas de "Seguí explorando" de otras páginas. Datos ilustrativos.
const MiniRow = ({ name, width, tone, value }: { name: string; width: number; tone: 'g' | 'a' | 'r'; value: string }) => <div><span>{name}</span><i className={tone} style={{ width: `${width}%` }}/><small>{value}</small></div>;
export const estadoDeResultadosMini: { label: string; visual: ReactNode } = {
  label: 'Resultado del mes',
  visual: <><MiniRow name="Productos" width={68} tone="a" value="34 %"/><MiniRow name="Publicidad" width={42} tone="r" value="21 %"/><MiniRow name="Resultado neto" width={25} tone="g" value="12,5 %"/></>,
};
