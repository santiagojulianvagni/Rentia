import { UiTranslator } from '../../components/ui-language';
import NoBrowserTranslate from '../../components/no-browser-translate';

// Traduce la pantalla al idioma elegido (español, inglés o portugués).
export default function Layout({children}:{children:React.ReactNode}) { return <>{children}<UiTranslator/><NoBrowserTranslate/></>; }
