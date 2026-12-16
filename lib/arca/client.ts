import { Agent, fetch as undiciFetch } from 'undici';
import { env } from '../env';
import { signedLoginRequest } from './cms';
import { PADRON_SERVICE, padronEnvelope, parsePadron } from './padron';
import {
  type AccessTicket, type Auth, type AuthorizationRequest, ArcaFault,
  authorizeEnvelope, consultEnvelope, dummyEnvelope, lastAuthorizedEnvelope, loginCmsEnvelope,
  parseAuthorize, parseConsult, parseDummy, parseLastAuthorized, parseLoginCms, parsePointsOfSale,
  pointsOfSaleEnvelope, wsfeAction,
} from './soap';

// Conexión con ARCA. Rentia usa UN certificado propio y cada vendedor le delega la factura
// electrónica en ARCA: en cada pedido va el CUIT del vendedor (Auth.Cuit).
// Variables (las carga el dueño en Vercel, nunca en el código ni en la base):
//   ARCA_ENV   "homologacion" (pruebas) o "produccion"
//   ARCA_CERT  certificado de Rentia (PEM)
//   ARCA_KEY   clave privada de Rentia (PEM)
//   ARCA_CUIT  CUIT de Rentia (la empresa dueña del certificado)

export type ArcaEnvironment = 'homologacion' | 'produccion';
const ENDPOINTS: Record<ArcaEnvironment, { wsaa: string; wsfe: string; padron: string }> = {
  homologacion: { wsaa: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms', wsfe: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx', padron: 'https://awshomo.afip.gov.ar/sr-padron/webservices/personaServiceA5' },
  produccion: { wsaa: 'https://wsaa.afip.gov.ar/ws/services/LoginCms', wsfe: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx', padron: 'https://aws.afip.gov.ar/sr-padron/webservices/personaServiceA5' },
};

export function arcaEnvironment(): ArcaEnvironment {
  return env.ARCA_ENV === 'produccion' ? 'produccion' : 'homologacion';
}
export function arcaConfigured() {
  return Boolean(env.ARCA_CERT && env.ARCA_KEY && env.ARCA_CUIT);
}
export const rentiaCuit = () => (env.ARCA_CUIT ?? '').replace(/\D/g, '');
const pem = (value: string) => value.includes('\\n') ? value.replace(/\\n/g, '\n') : value;

// Los servidores de ARCA usan claves Diffie-Hellman chicas que el Node actual rechaza
// ("dh key too small"): solo para estas conexiones se baja el nivel de seguridad de TLS.
let agent: Agent | null = null;
const arcaAgent = () => agent ??= new Agent({ connect: { ciphers: 'DEFAULT@SECLEVEL=1' } });

export class ArcaTimeout extends Error {
  constructor() { super('ARCA no respondió a tiempo.'); }
}

async function post(url: string, action: string, body: string, timeoutMs = 25_000) {
  try {
    const response = await undiciFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'text/xml; charset=utf-8', SOAPAction: `"${action}"` },
      body,
      dispatcher: arcaAgent(),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    if (!response.ok && !/Fault>/.test(text)) throw new ArcaFault(`http.${response.status}`, `ARCA respondió con un error (${response.status}).`);
    return text;
  } catch (error) {
    if (error instanceof ArcaFault) throw error;
    const name = (error as { name?: string }).name;
    if (name === 'TimeoutError' || name === 'AbortError') throw new ArcaTimeout();
    throw new ArcaFault('network', 'No se pudo conectar con ARCA.');
  }
}

// --- Ticket de acceso (dura 12 horas; ARCA pide reutilizarlo mientras siga vigente) ---
export type TicketStore = {
  read(service: string, environment: ArcaEnvironment): Promise<AccessTicket | null>;
  write(service: string, environment: ArcaEnvironment, ticket: AccessTicket): Promise<void>;
};

export async function requestTicket(service: string, environment = arcaEnvironment(), now = new Date()) {
  if (!arcaConfigured()) throw new ArcaFault('not_configured', 'Falta cargar el certificado de Rentia para ARCA.');
  const cms = signedLoginRequest(service, pem(env.ARCA_CERT!), pem(env.ARCA_KEY!), now);
  return parseLoginCms(await post(ENDPOINTS[environment].wsaa, '', loginCmsEnvelope(cms)));
}

// Devuelve un ticket vigente: el guardado si le quedan más de 10 minutos, o uno nuevo.
export async function accessTicket(store: TicketStore, service = 'wsfe', environment = arcaEnvironment(), now = new Date()) {
  const saved = await store.read(service, environment);
  if (saved && new Date(saved.expiresAt).getTime() - now.getTime() > 10 * 60_000) return saved;
  try {
    const ticket = await requestTicket(service, environment, now);
    await store.write(service, environment, ticket);
    return ticket;
  } catch (error) {
    // Otro proceso ya pidió uno: ARCA no da otro hasta que venza, así que se usa el guardado.
    if (error instanceof ArcaFault && error.code === 'coe.alreadyAuthenticated') {
      const again = await store.read(service, environment);
      if (again && new Date(again.expiresAt).getTime() > now.getTime()) return again;
    }
    throw error;
  }
}

// --- Factura electrónica (WSFEv1) ---
export function wsfeClient(auth: Auth, environment = arcaEnvironment()) {
  const url = ENDPOINTS[environment].wsfe;
  return {
    async lastAuthorized(pointOfSale: number, voucherType: number) {
      return parseLastAuthorized(await post(url, wsfeAction('FECompUltimoAutorizado'), lastAuthorizedEnvelope(auth, pointOfSale, voucherType)));
    },
    async pointsOfSale() {
      return parsePointsOfSale(await post(url, wsfeAction('FEParamGetPtosVenta'), pointsOfSaleEnvelope(auth)));
    },
    async authorize(request: AuthorizationRequest) {
      return parseAuthorize(await post(url, wsfeAction('FECAESolicitar'), authorizeEnvelope(auth, request), 40_000));
    },
    async consult(pointOfSale: number, voucherType: number, number: number) {
      return parseConsult(await post(url, wsfeAction('FECompConsultar'), consultEnvelope(auth, pointOfSale, voucherType, number)));
    },
  };
}

export async function wsfeStatus(environment = arcaEnvironment()) {
  return parseDummy(await post(ENDPOINTS[environment].wsfe, wsfeAction('FEDummy'), dummyEnvelope(), 10_000));
}

// --- Constancia de inscripción (datos fiscales de una tienda a partir de su CUIT) ---
export async function lookupTaxpayer(store: TicketStore, cuit: string, environment = arcaEnvironment()) {
  const ticket = await accessTicket(store, PADRON_SERVICE, environment);
  return parsePadron(await post(ENDPOINTS[environment].padron, '', padronEnvelope(ticket.token, ticket.sign, rentiaCuit(), cuit)), cuit);
}
