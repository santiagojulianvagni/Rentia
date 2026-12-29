# Rentia: contexto para Claude

## Cómo trabajar con el dueño del proyecto

- **Todo en español rioplatense** (vos), incluidos los avisos cortos de avance. Nunca en inglés.
- Explicar sin jerga técnica: es el dueño del negocio, no un programador.
- No escribir contraseñas: los inicios de sesión los hace él.
- Al probar en producción, no modificar sus datos reales (no guardar planes, no cargar ni borrar costos, no marcar alertas).
- Las propuestas de diseño (carpeta `propuestas/`, excluida de git) quedan locales hasta que pida subirlas.
- Después de publicar, verificar en el sitio (`www.rentiaapp.com`) y contar lo que se vio, no lo que se supone.

## Qué es Rentia

SaaS de rentabilidad real para e-commerce en Argentina: une Tiendanube, Mercado Libre (ventas, cargos y Product Ads) y Meta Ads con los costos de cada tienda para mostrar la ganancia real. Compite con Escalafy y Ecomind.

- Next.js 16.4 (App Router), React 19, TypeScript. Clerk (organizaciones: una por tienda; hoy instancia de **desarrollo**). Postgres en Neon.
- Dominio `rentiaapp.com` (comprado en Hostinger, DNS ahí): `www.rentiaapp.com` es el principal y `rentiaapp.com` redirige; `rentia-ruby.vercel.app` sigue andando. Mail de contacto `hola@rentiaapp.com` (Hostinger), cargado en Vercel como `NEXT_PUBLIC_RENTIA_CONTACT_EMAIL`.
- Vercel, plan Hobby, proyecto `nexo-6cb9/rentia`. Las funciones corren en `gru1` (San Pablo), igual que la base. Se publica solo con cada push a `main`.
- `vercel-build` corre las migraciones de `migrations/` (la próxima es `0016_…`) y después compila.

## Código

- Panel: `app/panel/page.tsx` (componente cliente grande) y `components/panel/*`. Los estilos usan clases `p-` dentro de `.p-root`: `app/panel/rp.css` (base) y `app/panel/rp-extra.css` (agregados). Las secciones de configuración se cargan con `next/dynamic`.
- Sin controles genéricos del navegador: usar `RpSelect`, `RpDate`, `confirmDialog` y botones propios.
- Cálculos puros en `lib/` con pruebas en `tests/*.test.mjs` (Node test runner y PGlite): `campaign-profit`, `alerts`, `achievements`, `records`, `cashflow`. La lógica nueva va en `lib/` y lleva su prueba.
- Las rutas de API usan `route()` de `server/http/route.ts`: sesión, rol, origen, validación con zod y registro de errores en `error_reports`. Los archivos `route.ts` solo pueden exportar los métodos HTTP.
- `tests/scaling.test.mjs` cuenta las tablas (hoy 39): actualizarlo al agregar una.
- Ojo al editar con scripts de Node: en `String.replace` los patrones `$'` y `` $` `` son especiales.

## Cómo publicar

1. `npx tsc --noEmit -p .`
2. `npm run build`
3. `npm test`
4. Solo si todo pasa: commit con los archivos puntuales y `git push origin main`. No dejar archivos modificados afuera del commit.
5. Esperar el deploy (alrededor de 1 minuto) y verificar en el sitio.

## Hecho recientemente (octubre 2026)

- Panel rehecho igual a la propuesta, en computadora y celular, con las tarjetas alineadas.
- El resumen se recalcula solo cuando cambian los datos (`/api/dashboard/version`).
- Planes, términos, baja en dos pasos y límite de órdenes. El límite se activa con `RENTIA_BILLING_ENFORCED=1` cuando haya cobro.
- Ganancia estimada por campaña (Meta y Mercado Libre Ads).
- Alertas con campana: umbrales por tienda; vistas y ocultas por persona.
- Resumen semanal.
- Compartir: formato historia o publicación, QR a `/registro?ref=compartir`, récords y rachas, producto estrella con foto, sin montos por defecto.
- Cashflow: punto de equilibrio, proyección de cierre, plata por cobrar (Pago Nube y Mercado Libre), calendario semanal con día de pago de los gastos, simulador con porcentaje personalizado y alerta si el mes viene en rojo.
- Seguridad: encabezados, robots y sitemap, 404 en español, registro de errores, Next.js actualizado.
- 19/10: Blog (`/blog`, contenido en `lib/guides.ts`) y comparaciones (`/comparar/...`) **sin nombres de la competencia** (lo pidió él): contra planillas, apps de estadísticas y el ROAS de Meta.
- 19/10: portada en inglés (`/en`) y portugués (`/pt`) con selector de idioma y hreflang. Textos en `lib/landing-i18n.ts` (el español es el original; una prueba verifica que los tres idiomas tengan los mismos textos). Legales, blog y app siguen en español. En/pt avisan que hoy funciona con tiendas de Argentina.
- 19/10: Eventos (sección del panel, tabla `sales_events`, lógica en `lib/sales-events.ts`): compara un evento contra el promedio diario de las 4 semanas anteriores (salteando la semana previa) y contra la semana siguiente.
- 19/10: Locales físicos (sección `facturacion` del panel, antes "Facturación externa"): tabla `physical_stores` con costo de mercadería, comisiones e impuestos en %; las ventas diarias van en `external_revenue` con `store_id` (sin store_id = facturación externa vieja, sin costos). Carga a mano por mes o desde Excel/CSV (`lib/sales-import.ts`, librería `read-excel-file`). Un local con costo conocido suma como canal `local:ID` en el resumen; sin costo, queda aparte.
- 19/10: UTMs y nombres (Publicidad → pestaña "UTMs y nombres", `?section=publicidad&ads=utm`): generador de parámetros de URL para Meta con nombres dinámicos, regla de nombres de campañas (tabla `ad_naming_rules`), revisión de anuncios activos leyendo Meta con ads_read (`fetchActiveMetaAds` en `lib/meta.ts`, lógica en `lib/utm.ts`) y links con UTMs para otros canales. Poner las UTMs automáticamente en Meta necesita ads_management (revisión de Meta + SRL).
- 19/10: Clientes (reemplaza "Lifetime Value"): nuevos/recurrentes, provincias, ciudades, pagos, cuotas, envíos, canal y mapa de días/horas (`lib/customer-insights.ts`, `/api/insights/customers`). Las órdenes de Tiendanube guardan `customer_key` (hash anónimo, `lib/order-customer.ts`), provincia, ciudad, envío y storefront; los productos, `categories`. `IMPORT_VERSION` pasó a 10: la próxima sincronización reimporta 12 meses una vez. Mercado Libre todavía no trae datos del comprador.
- 19/10: Productos con resumen por categoría que filtra la tabla (`lib/categories.ts`); Cashflow con "Objetivo del mes" (`goalPlan` en `lib/cashflow.ts`); gráfico del resumen con selector Día/Semana/Mes.
- 19/10: Carritos abandonados (sección `carritos`): tabla `abandoned_checkouts` sin datos de contacto, se leen de Tiendanube (`GET /checkouts`, permiso read_orders) en cada conciliación (`syncAbandonedCheckouts`), resumen en `lib/abandoned-carts.ts`. Política de privacidad actualizada (`PRIVACY_UPDATED`) para describir los datos de Clientes y carritos; él tiene que revisarla.
- 19/10: "Locales físicos" pasó a "Otros canales" con tipo (`physical_stores.kind`: local, mayorista, showroom, feria, revendedores, otro): se puede vender por mayor sin local. Carritos: él pidió guardar el contacto; va cifrado con TOKEN_ENCRYPTION_KEY (`contact_encrypted`), lo descifra la API solo para propietario/administrador, se borra a los 90 días (`purgeOldCartContacts`); botones de WhatsApp y email con mensaje y link de recuperación. Política de privacidad actualizada en consecuencia.
- 19/10: Carritos: marca de "Contactado" compartida por el equipo (`contacted_at/by/via`, `/api/insights/carts/contacted`), pestañas Para contactar / Contactados y "Recuperados después del mensaje". Arreglado: barras del gráfico (`rp-chart`) que se salían con pocos datos; botones con ícono en `.p-simChips`; "CABA" en mayúsculas.
- 19/10: Lifetime Value (sección `lifetime`, `lib/lifetime.ts`, `/api/insights/lifetime`): valor de vida promedio y mediana, recompra a 30/60/90/180 días, días entre compras, frecuencia, cohortes por mes (% que volvió y valor acumulado) y relación ganancia de vida / costo por cliente nuevo. **Decisión pendiente de él:** historial visible según plan (propuesta: Gratis/Starter 12 meses, Growth 24, Pro/Scale 36, Enterprise sin límite), guardando siempre los datos porque los Términos prometen conservarlos al bajar de plan.
- 29/12: Lifetime Value pasó a llamarse "Cuánto vale un cliente" (misma sección `lifetime`): siempre los últimos 12 meses enteros, ganancia real por venta (`customerWorth` en `lib/lifetime.ts`, datos en `server/lifetime-view.ts`), hasta cuánto pagar por un cliente, mes por mes contra la publicidad, producto de entrada y Excel (`lib/lifetime-book.ts`).
- 07/11: Avisos de privacidad de Tiendanube (LGPD), obligatorios para publicar la app: `/api/webhooks/tiendanube/privacy/{store-redact,customers-redact,customers-data-request}` (`lib/tiendanube-privacy.ts`), firmados con el secreto de la app. Borrar comprador: saca `customer_key` y `ship_city` de sus órdenes y el contacto de sus carritos (se compara email o últimos 8 dígitos del teléfono). Borrar tienda (solo si sigue desinstalada): lo mismo para toda la tienda y borra la conexión; las ventas quedan. Pedido de datos: se registra qué hay. Todo queda en `privacy_requests` sin datos personales (migración 0016). Pendiente: mandarle a la tienda el pedido de datos por email cuando esté Resend.
- 08/11: Apps de integración pasadas a cuentas de la empresa: Tiendanube app #46771 (partners con hola@rentiaapp.com, en homologación desde el 08/11), Mercado Libre app 2488113851163500 (cuenta de la SRL; Naturae vende desde la cuenta personal de él, que es la que autoriza). User-Agent de Tiendanube: "Rentia (hola@rentiaapp.com)". Instalación desde la tienda de apps de Tiendanube (sin state, o con state vencido): el callback guarda la conexión en `pending_installs` (cifrada, 1 hora, solo el hash de la cookie `__Host-rentia_tn_install`, migración 0017) y manda a /registro?origen=tiendanube; el onboarding la reclama con POST /api/integrations/tiendanube/claim al terminar (`lib/tiendanube-install.ts`). Si la tienda ya tenía cuenta, se renueva su conexión y va al panel.
- 08/11: Historial visible por plan (`historyMonths` en lib/plans.ts: Gratis/Starter 12, Growth 24, Pro/Scale 36, Enterprise todo), recorte central en `server/analytics-window.ts` (solo con RENTIA_BILLING_ENFORCED=1). Plan sin cargo: `subscriptions.provider='complimentary'` (Enterprise, sin Mercado Pago ni vencimiento); la migración 0018 se lo da a las tiendas de los dueños por huella del email; para otras tiendas, `grantComplimentaryPlan`. Mercado Pago en producción: `MERCADOPAGO_LIVE=1` gana sobre `MERCADOPAGO_TEST` (editar una variable existente en Vercel pide passkey). La baja anota `provider_status=cancelled` enseguida y también cancela en días de gracia.
- 08/11: Mails con Resend (API HTTP, sin dependencia; sin RESEND_API_KEY no se manda nada): plantillas en `lib/email/templates.ts` (mismo diseño, HTML con tablas + texto plano), envío en `lib/email/send.ts` (from Rentia <hola@rentiaapp.com>, idempotency-key), avisos en `lib/notifications.ts` con `email_log` (migración 0019, un aviso por tipo+referencia). Disparadores: prueba por terminar (3 y 1 día) y terminada (cron diario), plan activado y cobro rechazado (`syncPreapproval`), baja (ruta de suscripción), plan vencido (`dailyBillingMaintenance`), pedido de datos de comprador (Tiendanube). Aviso en el panel en los últimos 3 días de prueba. DNS de rentiaapp.com en Hostinger.
- 08/11: Legal: titular IMPORTADORA SOLDOUT S.R.L. CUIT 30-71966908-1 (defaults en lib/legal.ts; falta domicilio en NEXT_PUBLIC_RENTIA_LEGAL_ADDRESS). Privacidad con proveedores y países, transferencias (art. 12 Ley 25.326) y rol de encargado con los datos de compradores; términos con precio sujeto al dólar (aviso si sube >10 %), cláusula de tratamiento y reclamo en Defensa del Consumidor. Botón de arrepentimiento: /arrepentimiento (formulario sin cuenta, código ARR-XXXXXXXX al instante, mail al comprador y a hola@, tabla withdrawal_requests, migración 0020, máx. 5 por hora por IP). Pie con arrepentimiento, baja y Defensa del Consumidor. Mails nuevos: bienvenida (bootstrap), aumento por dólar (>10 % sobre el último cobro aprobado, en dailyBillingMaintenance), resumen semanal los lunes (alert_settings.weekly_email, usa server/dashboard-payload.ts, el mismo cálculo que /api/dashboard). Historial de mails en Plan y facturación. El panel reclama instalaciones de Tiendanube en espera al cargar.
- 08/11: Administración en /admin (solo dueños, `isRentiaOwnerEmail` con la huella del email de Clerk): lista cuentas y da o quita planes sin cargo (`grantComplimentaryPlan`/`revokeComplimentaryPlan`, API /api/admin/accounts). Lint en cero (react-hooks/set-state-in-effect resuelto con queueMicrotask o ajuste durante el render).
- 08/11: Panel partido: `app/panel/page.tsx` (Panel y PanelApp, 72 KB) + `app/panel/shared.tsx` (tipos, preferencias, helpers y componentes chicos, todo exportado) + `app/panel/sections/*.tsx` (subscription, team, dashboard, quality, reports, advertising, orders, costs, products), cargadas con next/dynamic al abrirlas. Antes era un solo archivo de 264 KB.
- 19/11: Onboarding "Contanos sobre tu tienda" rediseñado (estilos en app/onboarding/onboarding.css): dos columnas con vista previa en vivo y lista de avances; preguntas de rubro, órdenes por mes, condición fiscal (obligatorias) y objetivo (opcional), opciones fijas en lib/business-profile.ts, guardadas en accounts (migración 0022). El objetivo decide qué sección abre el panel; las órdenes por mes, el plan sugerido. La rama local diseno-glass (otra sesión) tiene el diseño glass y no está en main.

## Pendiente

**Decidido y aplicado (12/10):** los gastos fijos mensuales ya no se cargan a órdenes ni productos (muestran su margen antes de gastos fijos). Se restan una vez en la ganancia total (renglón "Gastos fijos" del desglose) y se reparten por día en el gráfico. Las alertas de margen usan `marginBeforeFixed`; la cobertura de los fijos la avisa la alerta de Cashflow.

**Próximo trabajo:**
- Inventario multicanal: unir el mismo producto de Tiendanube y Mercado Libre por SKU.
- Pixel propio y atribución (necesita aprobación de Tiendanube y Meta).
- Emails (alertas, resumen semanal, código de baja): falta que cree una cuenta en Resend.
- Sentry: falta el DSN.

**Depende de él:**
- Constituir la SRL (para cobrar con Mercado Pago y verificar el negocio en Meta).
- Pasar a Vercel Pro y activar el límite de gasto.
- Clerk en producción: listo desde el 19/10 (dominio rentiaapp.com verificado, organizaciones con membresía obligatoria, contraseña de 8 con fuerza mínima y rechazo de filtradas, Google con credenciales propias del proyecto de Google Cloud "Rentia" publicado en producción). Pendiente: plan Pro de Clerk para exigir mayúscula, minúscula, número y símbolo, y para más de 5 miembros por tienda (los planes Pro y Scale de Rentia prometen 10 y 20). Al pasarlo, poner CLERK_ORG_MEMBER_CAP en Vercel. Agregar `https://www.rentiaapp.com` en las apps de Mercado Libre, Meta y Tiendanube y recién después poner `RENTIA_PUBLIC_ORIGIN=https://www.rentiaapp.com` en Vercel.
- Trámites de permisos en Meta, Mercado Libre (publicidad) y Tiendanube.
- Revisión legal (incluye el paso de escribir "DAR DE BAJA").
- Decidir si suma analítica de visitas.
