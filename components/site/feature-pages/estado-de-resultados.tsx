// Página "Estado de resultados" con la plantilla nueva. Los números son ilustrativos; lo que dice de
// Rentia está revisado contra el panel (components/panel/income-statement.tsx): el mes elegido contra el
// anterior, con % de facturación, y descarga en Excel (.csv con detalle por canal) y PDF (para imprimir).
import type { ReactNode } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import EstadoDeResultadosScreen from './estado-de-resultados-screen';
import type { FeaturePageData } from './types';

export const estadoDeResultadosPage: FeaturePageData = {
  slug: 'estado-de-resultados',
  title: 'Estado de resultados mensual de tu tienda online',
  description: 'Facturación, costo de productos, envíos, comisiones, impuestos, publicidad y gastos fijos de cada mes, comparado con el anterior. Para descargar en Excel o PDF.',
  tag: 'ESTADO DE RESULTADOS',
  heading: ['Tu mes entero,', 'en una sola hoja.'],
  lead: 'Rentia arma solo el estado de resultados de cada mes: lo que facturaste, lo que se llevó cada costo y lo que te quedó, comparado con el mes anterior. Lo descargás en Excel o PDF para tu contador.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre', 'meta', 'google', 'tiktok'],
  screen: <EstadoDeResultadosScreen/>,
  vs: {
    title: 'Lo que cambia cuando el mes se arma solo',
    today: ['A fin de mes juntás reportes de cada plataforma en una planilla.', 'Ves que ganaste menos, pero no qué costo creció.', 'Comparar con el mes anterior es rehacer todo.', 'Tu contador te pide los números y tardás días.'],
    rentia: ['El estado de resultados se arma con las ventas, costos y publicidad que ya están en Rentia.', 'Cada costo con su % sobre lo facturado: se ve cuál se comió el margen.', 'Cada mes al lado del anterior, sin rehacer nada.', 'Excel o PDF en un clic, listo para mandar.'],
  },
  calc: {
    title: 'De la facturación al resultado neto',
    lead: 'Noviembre de una tienda de cosmética, en cuatro pasos:',
    items: [['Facturación', '$\u00a014.620.000', '412 órdenes cobradas'], ['Costos de las ventas', '−\u00a0$\u00a07.748.800', 'productos, envíos, comisiones, impuestos'], ['Publicidad', '−\u00a0$\u00a03.101.000', 'de tus cuentas conectadas'], ['Gastos fijos', '−\u00a0$\u00a01.950.000', 'los cargás una vez'], ['Resultado neto', '$\u00a01.820.200 (12,5 %)', 'igual que en el panel']],
    note: <>Ese mes facturó 8 % más que octubre pero <b>ganó 22 % menos</b>: la publicidad pasó de 16,4 % a 21,2 % de lo facturado. Sin el estado de resultados, eso se ve recién cuando falta la plata.</>,
  },
  features: [
    {
      title: 'Cada costo, con su peso.',
      text: 'Al lado de cada renglón ves qué porcentaje de lo que facturaste se llevó. Así un costo que crece despacio, como el envío o la publicidad, no pasa desapercibido.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Noviembre 2026</b><span>% de lo facturado</span></div>
        {([['Costo de productos', '34,0 %', 68], ['Publicidad', '21,2 %', 42], ['Costos fijos', '13,3 %', 27], ['Envíos', '9,0 %', 18], ['Comisiones', '7,0 %', 14], ['Impuestos', '3,0 %', 6]] as const).map(([name, value, width]) => <div key={name} className="pnRoas"><span>{name}</span><div><i className="a" style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Cuatro márgenes, no solo uno.',
      text: 'Margen bruto, antes de publicidad, de contribución y resultado neto. Si el resultado baja, ves en qué escalón se fue la plata: en la mercadería, en los costos de cada venta, en los anuncios o en los gastos fijos.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Márgenes de noviembre</b><span>sobre $&nbsp;14.620.000</span></div>
        {([['Margen bruto', '66,0 %', 'g', 66], ['Antes de publicidad', '47,0 %', 'g', 47], ['De contribución', '25,8 %', 'a', 26], ['Resultado neto', '12,5 %', 'a', 12]] as const).map(([name, value, tone, width]) => <div key={name} className="pnRoas"><span>{name}</span><div><i className={tone} style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Listo para tu contador.',
      text: 'Descargalo para Excel (un archivo .csv con el detalle por canal) o en PDF para imprimir. Elegís el mes, el actual o cualquiera de los 11 anteriores, y sale comparado con el mes previo.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Descargas</b><span><FileSpreadsheet aria-hidden="true" style={{ width: 16, height: 16, verticalAlign: '-3px' }}/> noviembre 2026</span></div>
        {([['Excel', 'Archivo .csv con detalle por canal', <Download key="x" aria-hidden="true" style={{ width: 16, height: 16 }}/>], ['PDF', 'Hoja para imprimir o guardar', <Printer key="p" aria-hidden="true" style={{ width: 16, height: 16 }}/>], ['Canales', 'Tiendanube · Mercado Libre · Shopify', 'en el Excel']] as const).map(([label, text, end]) => <div key={label} className="pnCostRow" style={{ gridTemplateColumns: '64px 1fr auto' }}><small>{label}</small><span>{text}</span><b>{end}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. El estado de resultados está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tus canales y cargar el costo de tus productos. Para que el resultado neto sea real, cargá también tus gastos fijos del mes (alquiler, sueldos, herramientas) en Configuración; si no los cargás, no se descuentan.'],
    ['¿Coincide con la ganancia del panel?', 'Sí. Usa los mismos números que el inicio del panel, así que el resultado neto es exactamente la ganancia de ese mes.'],
    ['¿Qué meses puedo ver?', 'El mes en curso y los 11 anteriores, cada uno comparado con el mes previo. El mes en curso figura como «en curso», porque los números cambian a medida que entran ventas.'],
    ['¿Incluye las ventas de mi local?', 'Las ventas de tu local o de ferias que cargás en un punto de venta con sus costos, sí. Las que tienen solo el monto, sin costos, quedan afuera para no inflar el resultado, y te avisamos cuánto suman.'],
    ['¿Reemplaza a mi contador?', 'No. Es una lectura de gestión para decidir mejor: no es un balance contable ni presenta impuestos. Los impuestos que ves son el porcentaje que configuraste.'],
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
