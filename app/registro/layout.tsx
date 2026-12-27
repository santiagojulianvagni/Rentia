import type { Metadata } from 'next';
import { UiTranslator } from '../../components/ui-language';
import NoBrowserTranslate from '../../components/no-browser-translate';
import { siteOrigin } from '../../lib/site-origin';

export const metadata: Metadata = { title: 'Crear cuenta — Rentia', description: 'Creá tu cuenta de Rentia: 14 días gratis, sin tarjeta.', alternates: { canonical: `${siteOrigin()}/registro` } };

// Traduce la pantalla al idioma elegido (español, inglés o portugués).
export default function RegistroLayout({children}:{children:React.ReactNode}) { return <>{children}<UiTranslator/><NoBrowserTranslate/></>; }
