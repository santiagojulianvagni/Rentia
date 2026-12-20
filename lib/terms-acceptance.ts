import { TERMS_VERSION } from './terms';
import { argentinaDay } from './local-date';

// Desde qué día rige la versión vigente de los Términos y la Política de privacidad (día argentino,
// AAAA-MM-DD). Con un cambio importante se avisa con 30 días: quien aceptó una versión anterior
// puede posponer la aceptación hasta esta fecha; después, tiene que aceptar para seguir.
// La versión 2026-12-19 rige desde el 20/12/2026 (sin clientes todavía, no hizo falta el aviso de 30 días).
export const TERMS_EFFECTIVE_AT='2026-12-20';

export type TermsSource='onboarding'|'panel'|'checkout'|'plan_choice';
export type TermsStatus={version:string;effectiveAt:string;accepted:boolean;mustAccept:boolean;previouslyAccepted:boolean};

// Cada persona acepta por sí misma: el usuario de Clerk, o la tienda en las sesiones viejas sin Clerk.
export function termsPersonKey(user:{id:string;clerkUserId:string|null}) {
  return user.clerkUserId||`store:${user.id}`;
}

// accepted: aceptó la versión vigente. previouslyAccepted: aceptó alguna versión anterior.
// Sin ninguna aceptación guardada hay que aceptar ya; con una anterior, recién cuando rige la nueva.
export function termsStatus(input:{accepted:boolean;previouslyAccepted:boolean},now=new Date(),version=TERMS_VERSION,effectiveAt=TERMS_EFFECTIVE_AT):TermsStatus {
  const inForce=argentinaDay(now.toISOString())>=effectiveAt;
  const mustAccept=!input.accepted&&(!input.previouslyAccepted||inForce);
  return {version,effectiveAt,accepted:input.accepted,mustAccept,previouslyAccepted:input.previouslyAccepted};
}

// "2027-01-19" → "19/01/2027".
export function termsDateLabel(day:string) {
  const [year,month,date]=day.split('-');
  return `${date}/${month}/${year}`;
}
