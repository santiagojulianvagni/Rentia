// Permisos del equipo por área del panel. Cada persona tiene, en cada área, "none" (no la ve),
// "view" (la ve) o "edit" (la ve y la cambia). El dueño siempre tiene todo.
// Sin permisos a medida se mantiene lo de siempre: administrador = todo, miembro = ver todo.
// Este archivo no importa nada: lo usan el panel (navegador) y el servidor.

export type Access = 'none' | 'view' | 'edit';
export const AREA_IDS = ['ventas', 'publicidad', 'productos', 'finanzas', 'facturacion', 'configuracion', 'equipo'] as const;
export type AreaId = typeof AREA_IDS[number];
export type Permissions = Record<AreaId, Access>;

export const AREA_LABELS: Record<AreaId, { label: string; sections: string }> = {
  ventas: { label: 'Ventas y clientes', sections: 'Dashboard, órdenes, clientes, valor por origen, carritos y eventos' },
  publicidad: { label: 'Publicidad y creativos', sections: 'Campañas, creativos, UTMs y simulador de lanzamiento' },
  productos: { label: 'Productos y stock', sections: 'Productos, inventario, importaciones y despachos' },
  finanzas: { label: 'Finanzas y caja', sections: 'Cashflow, estado de resultados, costos, medios de pago, Mercado Pago y monotributo' },
  facturacion: { label: 'Facturación ARCA', sections: 'Facturas, notas de crédito y datos fiscales' },
  configuracion: { label: 'Conexiones y configuración', sections: 'Integraciones, envíos y comisiones, cotización y plan' },
  equipo: { label: 'Equipo', sections: 'Invitar personas y cambiar sus accesos' },
};

export const allAreas = (access: Access): Permissions => Object.fromEntries(AREA_IDS.map(area => [area, access])) as Permissions;

export const PROFILES: Array<{ id: string; label: string; hint: string; permissions: Permissions }> = [
  { id: 'socio', label: 'Socio', hint: 'Todo el negocio', permissions: allAreas('edit') },
  { id: 'marketing', label: 'Marketing', hint: 'Publicidad, campañas y creativos', permissions: { ...allAreas('none'), ventas: 'view', publicidad: 'edit', productos: 'view' } },
  { id: 'administracion', label: 'Administración', hint: 'Caja, compras y facturación', permissions: { ...allAreas('none'), ventas: 'view', productos: 'edit', finanzas: 'edit', facturacion: 'edit', configuracion: 'view' } },
  { id: 'contador', label: 'Contador', hint: 'Comprobantes, impuestos y reportes', permissions: { ...allAreas('none'), ventas: 'view', finanzas: 'view', facturacion: 'view' } },
  { id: 'deposito', label: 'Depósito', hint: 'Stock, importaciones y despachos', permissions: { ...allAreas('none'), ventas: 'view', productos: 'edit' } },
];
export const profileOf = (permissions: Permissions) => PROFILES.find(profile => AREA_IDS.every(area => profile.permissions[area] === permissions[area]))?.id ?? null;

// Valida y completa lo que llega de afuera (un área que falta queda en "no ve").
export function normalizePermissions(value: unknown): Permissions | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const result = allAreas('none');
  for (const area of AREA_IDS) {
    const access = record[area];
    if (access === undefined) continue;
    if (access !== 'none' && access !== 'view' && access !== 'edit') return null;
    result[area] = access;
  }
  return result;
}

export type TeamRole = 'owner' | 'admin' | 'member';
export function effectivePermissions(role: TeamRole, custom: Permissions | null): Permissions {
  if (role === 'owner') return allAreas('edit');
  if (custom) return custom;
  return allAreas(role === 'admin' ? 'edit' : 'view');
}

// Sección del panel → área.
const SECTION_AREAS: Record<string, AreaId> = {
  resumen: 'ventas', semanal: 'ventas', eventos: 'ventas', ordenes: 'ventas', carritos: 'ventas', clientes: 'ventas', lifetime: 'ventas', origen: 'ventas', acciones: 'ventas', calidad: 'ventas', informes: 'ventas', logros: 'ventas',
  publicidad: 'publicidad', simulador: 'publicidad',
  productos: 'productos', inventario: 'productos', importaciones: 'productos', despachos: 'productos', 'precio-meli': 'productos',
  cashflow: 'finanzas', 'mercado-pago': 'finanzas', resultados: 'finanzas', 'medios-de-pago': 'finanzas', costos: 'finanzas', facturacion: 'finanzas', moneda: 'finanzas', 'cargos-meli': 'finanzas', monotributo: 'finanzas',
  facturas: 'facturacion',
  integraciones: 'configuracion', configuracion: 'configuracion', plan: 'configuracion',
  equipo: 'equipo',
};
export const areaForSection = (section: string): AreaId => SECTION_AREAS[section.split(':')[0]] ?? 'ventas';

// Pedido al servidor → área. Sin área (cuenta, errores, webhooks…) no se restringe por permisos.
const API_AREAS: Array<[string, AreaId]> = [
  ['/api/dashboard', 'ventas'], ['/api/orders', 'ventas'], ['/api/insights', 'ventas'], ['/api/events', 'ventas'], ['/api/data-quality', 'ventas'], ['/api/alerts', 'ventas'], ['/api/account/goal', 'ventas'],
  ['/api/sync/tiendanube', 'ventas'], ['/api/sync/shopify', 'ventas'], ['/api/sync/mercadolibre', 'ventas'],
  ['/api/ads', 'publicidad'], ['/api/simulations', 'publicidad'], ['/api/sync/meta', 'publicidad'], ['/api/sync/google', 'publicidad'], ['/api/sync/tiktok', 'publicidad'],
  ['/api/products', 'productos'], ['/api/imports', 'productos'], ['/api/mercadolibre/price', 'productos'], ['/api/mercadolibre/shipments', 'productos'],
  ['/api/cashflow', 'finanzas'], ['/api/mercadopago', 'finanzas'], ['/api/finance', 'finanzas'], ['/api/costs', 'finanzas'], ['/api/mercadolibre/billing', 'finanzas'], ['/api/sales', 'finanzas'],
  ['/api/invoicing', 'facturacion'],
  ['/api/integrations', 'configuracion'], ['/api/settings', 'configuracion'], ['/api/subscription', 'configuracion'],
  ['/api/team', 'equipo'],
];
// Lecturas que el panel necesita al arrancar, sin datos sensibles: se permiten aunque el área no se vea.
const ALWAYS_READABLE = ['/api/settings', '/api/integrations', '/api/dashboard/version', '/api/subscription', '/api/costs/products'];

export function areaForApiPath(pathname: string): AreaId | null {
  const match = API_AREAS.filter(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`)).sort((a, b) => b[0].length - a[0].length)[0];
  return match ? match[1] : null;
}

// ¿Puede hacer este pedido? Leer pide "ver" el área; cambiar pide "editar".
export function allowsRequest(permissions: Permissions, pathname: string, method: string) {
  const area = areaForApiPath(pathname);
  if (!area) return true;
  const write = !['GET', 'HEAD'].includes(method.toUpperCase());
  if (!write && ALWAYS_READABLE.some(path => pathname === path)) return true;
  return write ? permissions[area] === 'edit' : permissions[area] !== 'none';
}
