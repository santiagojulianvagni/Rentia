import {
  BarChart3, Receipt, BellRing, CalendarClock, CalendarHeart, Calculator, FileSpreadsheet, Images, Link2, Megaphone,
  Package, PackageCheck, Ship, ShoppingBasket, Store, Tag, UsersRound, Wallet, type LucideIcon,
} from 'lucide-react';

// Menú grande de "Producto" en la web: todas las funciones de Rentia agrupadas en cuatro columnas.
// Cada una lleva a su página en /producto/..., que explica qué hace y cómo se usa.
export type MenuItem = { label: string; text: string; href: string; icon: LucideIcon; isNew?: boolean };
export type MenuColumn = { title: string; items: MenuItem[] };

export const productMenu: MenuColumn[] = [
  { title: 'FINANZAS', items: [
    { label: 'Ganancia real', text: 'Lo que te queda de cada venta, orden por orden.', href: '/producto/ganancia-real', icon: Wallet },
    { label: 'Estado de resultados', text: 'Facturación, costos y ganancia neta de cada mes.', href: '/producto/estado-de-resultados', icon: FileSpreadsheet },
    { label: 'Flujo de caja', text: 'La plata que entra y sale en las próximas semanas.', href: '/producto/flujo-de-caja', icon: CalendarClock },
    { label: 'Importaciones', text: 'El costo real por unidad de lo que traés de afuera.', href: '/producto/importaciones', icon: Ship },
    { label: 'Facturación ARCA', text: 'Cada venta cobrada, facturada y enviada al comprador.', href: '/producto/facturacion-arca', icon: Receipt, isNew: true },
    { label: 'Ventas fuera de internet', text: 'Local, mayorista o ferias, en el mismo resultado.', href: '/producto/ventas-fuera-de-internet', icon: Store },
  ] },
  { title: 'PUBLICIDAD', items: [
    { label: 'Meta, Google y TikTok Ads', text: 'Inversión y ROAS al lado de tus ventas reales.', href: '/producto/publicidad', icon: Megaphone },
    { label: 'Creativos que venden', text: 'Qué anuncio de Meta deja plata y cuál no.', href: '/producto/creativos', icon: Images },
    { label: 'UTMs y campañas', text: 'Links y nombres ordenados para medir cada campaña.', href: '/producto/utm-y-campanas', icon: Link2 },
    { label: 'Simulador de lanzamiento', text: 'Cuánto te deja un producto o combo antes de lanzarlo.', href: '/producto/simulador-de-lanzamiento', icon: Calculator },
  ] },
  { title: 'PRODUCTOS Y OPERACIÓN', items: [
    { label: 'Productos y márgenes', text: 'Ventas, costo y margen de cada producto.', href: '/producto/productos', icon: BarChart3 },
    { label: 'Inventario', text: 'Días de stock y qué conviene reponer primero.', href: '/producto/inventario', icon: Package },
    { label: 'Despachos de Mercado Libre', text: 'Lo que tenés que despachar hoy, sin demoras.', href: '/producto/despachos-mercado-libre', icon: PackageCheck },
    { label: 'Simulador de precio', text: 'El precio justo en Mercado Libre, con comisión y envío.', href: '/producto/simulador-de-precio', icon: Tag },
  ] },
  { title: 'CLIENTES E INTELIGENCIA', items: [
    { label: 'Clientes y recompra', text: 'Quién vuelve a comprar y cuánto vale cada cliente.', href: '/producto/clientes-y-recompra', icon: UsersRound },
    { label: 'Carritos abandonados', text: 'Las ventas que quedaron a mitad de camino.', href: '/producto/carritos-abandonados', icon: ShoppingBasket },
    { label: 'Eventos especiales', text: 'Si el Hot Sale te dejó más plata o solo más ventas.', href: '/producto/eventos-especiales', icon: CalendarHeart },
    { label: 'Resumen semanal y alertas', text: 'Lo importante de la semana, también por mail.', href: '/producto/resumen-semanal-y-alertas', icon: BellRing },
  ] },
];
