import type { Metadata } from 'next';
import { UiTranslator } from '../../components/ui-language';
import NoBrowserTranslate from '../../components/no-browser-translate';

export const metadata: Metadata = { title: 'Ingresar — Rentia', description: 'Ingresá a tu cuenta de Rentia.', robots: { index: false, follow: true } };

// Traduce la pantalla al idioma elegido (español, inglés o portugués).
export default function Layout({children}:{children:React.ReactNode}) { return <>{children}<UiTranslator/><NoBrowserTranslate/></>; }
