import { UiTranslator } from '../../components/ui-language';
import NoBrowserTranslate from '../../components/no-browser-translate';
import './onboarding.css';

// Traduce la pantalla al idioma elegido (español, inglés o portugués).
export default function OnboardingLayout({children}:{children:React.ReactNode}) { return <>{children}<UiTranslator/><NoBrowserTranslate/></>; }
