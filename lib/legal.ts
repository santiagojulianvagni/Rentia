// Datos del titular que se muestran en las páginas legales. Completar en Vercel cuando
// la SRL esté inscripta (razón social, CUIT, domicilio y email de contacto).
export const LEGAL={
  company:process.env.NEXT_PUBLIC_RENTIA_LEGAL_NAME||'IMPORTADORA SOLDOUT S.R.L.',
  taxId:process.env.NEXT_PUBLIC_RENTIA_LEGAL_CUIT||'30-71966908-1',
  address:process.env.NEXT_PUBLIC_RENTIA_LEGAL_ADDRESS||'',
  email:process.env.NEXT_PUBLIC_RENTIA_CONTACT_EMAIL||'hola@rentiaapp.com',
};

// Fecha de las páginas de baja y de arrepentimiento.
export const LEGAL_UPDATED='19 de diciembre de 2026';
// Términos y Política de privacidad: se reescribieron juntos (Renti con IA, facturación con ARCA,
// permisos por área, cobro por Shopify, plazos de borrado y cookies).
export const TERMS_UPDATED='19 de diciembre de 2026';
export const PRIVACY_UPDATED='19 de diciembre de 2026';
