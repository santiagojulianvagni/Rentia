import {
  BarChart3, BellRing, CalendarClock, CalendarHeart, Calculator, FileSpreadsheet, Images, Link2, Megaphone,
  Package, PackageCheck, Ship, ShoppingBasket, Store, Tag, UsersRound, Wallet, type LucideIcon,
} from 'lucide-react';

// Menú grande de "Producto" en la web: todas las funciones de Rentia agrupadas en cuatro columnas.
// Las que tienen página propia llevan a /producto/...; el resto lleva a la parte de la portada
// donde se ven funcionando (el centro de control financiero o el panel de ejemplo).
export type MenuItem = { label: string; text: string; href: string; icon: LucideIcon };
export type MenuColumn = { title: string; items: MenuItem[] };

export const productMenu: MenuColumn[] = [
  { title: 'FINANZAS', items: [
    { label: 'Ganancia real', text: 'Lo que te queda de cada venta, orden por orden.', href: '/producto/ganancia-real', icon: Wallet },
    { label: 'Estado de resultados', text: 'Facturación, costos y ganancia neta de cada mes.', href: '/#control', icon: FileSpreadsheet },
    { label: 'Flujo de caja', text: 'La plata que entra y sale en las próximas semanas.', href: '/#control', icon: CalendarClock },
    { label: 'Importaciones', text: 'El costo real por unidad de lo que traés de afuera.', href: '/#control', icon: Ship },
    { label: 'Ventas fuera de internet', text: 'Local, mayorista o ferias, en el mismo resultado.', href: '/#panel', icon: Store },
  ] },
  { title: 'PUBLICIDAD', items: [
    { label: 'Meta, Google y TikTok Ads', text: 'Inversión y ROAS al lado de tus ventas reales.', href: '/producto/publicidad', icon: Megaphone },
    { label: 'Creativos que venden', text: 'Qué anuncio de Meta deja plata y cuál no.', href: '/producto/publicidad', icon: Images },
    { label: 'UTMs y campañas', text: 'Links y nombres ordenados para medir cada campaña.', href: '/#panel', icon: Link2 },
    { label: 'Simulador de lanzamiento', text: 'Cuánto podés invertir antes de perder plata.', href: '/#panel', icon: Calculator },
  ] },
  { title: 'PRODUCTOS Y OPERACIÓN', items: [
    { label: 'Productos y márgenes', text: 'Ventas, costo y margen de cada producto.', href: '/producto/productos', icon: BarChart3 },
    { label: 'Inventario', text: 'Días de stock y qué conviene reponer primero.', href: '/producto/inventario', icon: Package },
    { label: 'Despachos de Mercado Libre', text: 'Lo que tenés que despachar hoy, sin demoras.', href: '/#panel', icon: PackageCheck },
    { label: 'Simulador de precio', text: 'El precio justo en Mercado Libre, con comisión y envío.', href: '/#panel', icon: Tag },
  ] },
  { title: 'CLIENTES E INTELIGENCIA', items: [
    { label: 'Clientes y recompra', text: 'Quién vuelve a comprar y cuánto vale cada cliente.', href: '/#panel', icon: UsersRound },
    { label: 'Carritos abandonados', text: 'Las ventas que quedaron a mitad de camino.', href: '/#panel', icon: ShoppingBasket },
    { label: 'Eventos especiales', text: 'Si el Hot Sale te dejó más plata o solo más ventas.', href: '/#panel', icon: CalendarHeart },
    { label: 'Resumen semanal y alertas', text: 'Lo importante de la semana, también por mail.', href: '/#panel', icon: BellRing },
  ] },
];
