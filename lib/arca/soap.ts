// Mensajes SOAP de ARCA: acceso (WSAA) y factura electrónica (WSFEv1).
// Solo se arman y se leen textos; la conexión está en client.ts. El orden de los campos
// sigue el WSDL de WSFEv1 (verificado el 16/12/2026): ARCA ignora los que vienen fuera de orden.

export const escapeXml = (value: string | number) => String(value).replace(/[<>&'"]/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[char]!));
const unescapeXml = (value: string) => value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code))).replace(/&amp;/g, '&');

// Lectura simple de XML por nombre de etiqueta (con o sin prefijo de namespace).
export function tagBlocks(xml: string, name: string) {
  const pattern = new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?(?:/>|>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>)`, 'g');
  return [...xml.matchAll(pattern)].map(match => match[1] ?? '');
}
export const tagText = (xml: string, name: string) => { const block = tagBlocks(xml, name)[0]; return block === undefined ? null : unescapeXml(block.trim()); };

const envelope = (body: string, namespaces = '') => `<?xml version="1.0" encoding="UTF-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"${namespaces}><soap:Body>${body}</soap:Body></soap:Envelope>`;

export class ArcaFault extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}
export function soapFault(xml: string) {
  if (!/Fault>/.test(xml)) return null;
  return new ArcaFault((tagText(xml, 'faultcode') ?? 'fault').replace(/^[\w-]+:/, ''), tagText(xml, 'faultstring') ?? 'Error de ARCA');
}

// --- WSAA ---
export const loginCmsEnvelope = (cmsBase64: string) => envelope(`<wsaa:loginCms><wsaa:in0>${cmsBase64}</wsaa:in0></wsaa:loginCms>`, ' xmlns:wsaa="http://wsaa.view.sua.dvadac.desein.afip.gov"');

export type AccessTicket = { token: string; sign: string; expiresAt: string };
export function parseLoginCms(xml: string): AccessTicket {
  const fault = soapFault(xml);
  if (fault) throw fault;
  const ticket = tagText(xml, 'loginCmsReturn');
  if (!ticket) throw new ArcaFault('wsaa.empty', 'ARCA no devolvió el ticket de acceso.');
  const token = tagText(ticket, 'token'), sign = tagText(ticket, 'sign'), expiresAt = tagText(ticket, 'expirationTime');
  if (!token || !sign || !expiresAt) throw new ArcaFault('wsaa.invalid', 'El ticket de acceso de ARCA vino incompleto.');
  return { token, sign, expiresAt: new Date(expiresAt).toISOString() };
}

// --- WSFEv1 ---
export const WSFE_NAMESPACE = 'http://ar.gov.afip.dif.FEV1/';
export type Auth = { token: string; sign: string; cuit: string };
const authXml = (auth: Auth) => `<Auth><Token>${escapeXml(auth.token)}</Token><Sign>${escapeXml(auth.sign)}</Sign><Cuit>${escapeXml(auth.cuit)}</Cuit></Auth>`;
const wsfeEnvelope = (method: string, inner: string) => envelope(`<${method} xmlns="${WSFE_NAMESPACE}">${inner}</${method}>`);
export const wsfeAction = (method: string) => `${WSFE_NAMESPACE}${method}`;

export type ArcaMessage = { code: number; message: string };
const messages = (xml: string, container: string, item: string): ArcaMessage[] => {
  const block = tagBlocks(xml, container)[0];
  return block ? tagBlocks(block, item).map(entry => ({ code: Number(tagText(entry, 'Code')), message: tagText(entry, 'Msg') ?? '' })) : [];
};
export const wsfeErrors = (xml: string) => messages(xml, 'Errors', 'Err');

export const dummyEnvelope = () => wsfeEnvelope('FEDummy', '');
export function parseDummy(xml: string) {
  return { app: tagText(xml, 'AppServer'), db: tagText(xml, 'DbServer'), auth: tagText(xml, 'AuthServer') };
}

export const lastAuthorizedEnvelope = (auth: Auth, pointOfSale: number, voucherType: number) =>
  wsfeEnvelope('FECompUltimoAutorizado', `${authXml(auth)}<PtoVta>${pointOfSale}</PtoVta><CbteTipo>${voucherType}</CbteTipo>`);
export function parseLastAuthorized(xml: string) {
  const fault = soapFault(xml);
  if (fault) throw fault;
  const errors = wsfeErrors(xml);
  if (errors.length) return { number: null, errors };
  return { number: Number(tagText(xml, 'CbteNro') ?? 0), errors };
}

export const pointsOfSaleEnvelope = (auth: Auth) => wsfeEnvelope('FEParamGetPtosVenta', authXml(auth));
export function parsePointsOfSale(xml: string) {
  const fault = soapFault(xml);
  if (fault) throw fault;
  const points = tagBlocks(xml, 'PtoVenta').map(block => ({
    number: Number(tagText(block, 'Nro')),
    kind: tagText(block, 'EmisionTipo') ?? '',
    blocked: tagText(block, 'Bloqueado') === 'S',
    closedAt: (() => { const value = tagText(block, 'FchBaja'); return value && value !== 'NULL' ? value : null; })(),
  }));
  return { points, errors: wsfeErrors(xml) };
}

export type AuthorizationRequest = {
  pointOfSale: number;
  voucherType: number;
  number: number;
  date: string;                 // aaaammdd
  docType: number;
  docNumber: string;
  totalCents: number;
  netCents: number;
  ivaCents: number;
  iva: { id: number; base: number; amount: number }[];
  receiverIvaCondition: number;
  associated?: { type: number; pointOfSale: number; number: number; cuit: string; date: string };
};
const money = (cents: number) => (cents / 100).toFixed(2);

export function authorizeEnvelope(auth: Auth, request: AuthorizationRequest) {
  const associated = request.associated
    ? `<CbtesAsoc><CbteAsoc><Tipo>${request.associated.type}</Tipo><PtoVta>${request.associated.pointOfSale}</PtoVta><Nro>${request.associated.number}</Nro><Cuit>${escapeXml(request.associated.cuit)}</Cuit><CbteFch>${request.associated.date}</CbteFch></CbteAsoc></CbtesAsoc>`
    : '';
  const iva = request.iva.length
    ? `<Iva>${request.iva.map(bucket => `<AlicIva><Id>${bucket.id}</Id><BaseImp>${money(bucket.base)}</BaseImp><Importe>${money(bucket.amount)}</Importe></AlicIva>`).join('')}</Iva>`
    : '';
  const detail = [
    `<Concepto>1</Concepto>`,
    `<DocTipo>${request.docType}</DocTipo>`,
    `<DocNro>${escapeXml(request.docNumber)}</DocNro>`,
    `<CbteDesde>${request.number}</CbteDesde>`,
    `<CbteHasta>${request.number}</CbteHasta>`,
    `<CbteFch>${request.date}</CbteFch>`,
    `<ImpTotal>${money(request.totalCents)}</ImpTotal>`,
    `<ImpTotConc>0.00</ImpTotConc>`,
    `<ImpNeto>${money(request.netCents)}</ImpNeto>`,
    `<ImpOpEx>0.00</ImpOpEx>`,
    `<ImpTrib>0.00</ImpTrib>`,
    `<ImpIVA>${money(request.ivaCents)}</ImpIVA>`,
    `<MonId>PES</MonId>`,
    `<MonCotiz>1</MonCotiz>`,
    `<CondicionIVAReceptorId>${request.receiverIvaCondition}</CondicionIVAReceptorId>`,
    associated,
    iva,
  ].join('');
  return wsfeEnvelope('FECAESolicitar', `${authXml(auth)}<FeCAEReq><FeCabReq><CantReg>1</CantReg><PtoVta>${request.pointOfSale}</PtoVta><CbteTipo>${request.voucherType}</CbteTipo></FeCabReq><FeDetReq><FECAEDetRequest>${detail}</FECAEDetRequest></FeDetReq></FeCAEReq>`);
}

export type AuthorizationResult = {
  result: 'A' | 'R' | 'P' | null;   // aprobado, rechazado, parcial
  cae: string | null;
  caeDue: string | null;            // aaaammdd
  number: number | null;
  observations: ArcaMessage[];
  errors: ArcaMessage[];
};
export function parseAuthorize(xml: string): AuthorizationResult {
  const fault = soapFault(xml);
  if (fault) throw fault;
  const detail = tagBlocks(xml, 'FECAEDetResponse')[0] ?? '';
  const result = (tagText(detail, 'Resultado') ?? tagText(xml, 'Resultado')) as AuthorizationResult['result'];
  const cae = tagText(detail, 'CAE');
  return {
    result,
    cae: cae || null,
    caeDue: tagText(detail, 'CAEFchVto') || null,
    number: detail ? Number(tagText(detail, 'CbteDesde')) : null,
    observations: messages(detail, 'Observaciones', 'Obs'),
    errors: wsfeErrors(xml),
  };
}

export const consultEnvelope = (auth: Auth, pointOfSale: number, voucherType: number, number: number) =>
  wsfeEnvelope('FECompConsultar', `${authXml(auth)}<FeCompConsReq><CbteTipo>${voucherType}</CbteTipo><CbteNro>${number}</CbteNro><PtoVta>${pointOfSale}</PtoVta></FeCompConsReq>`);
export function parseConsult(xml: string) {
  const fault = soapFault(xml);
  if (fault) throw fault;
  const errors = wsfeErrors(xml);
  const block = tagBlocks(xml, 'ResultGet')[0];
  if (!block) return { found: false as const, errors };
  return {
    found: true as const,
    errors,
    cae: tagText(block, 'CodAutorizacion'),
    caeDue: tagText(block, 'FchVto'),
    date: tagText(block, 'CbteFch'),
    totalCents: Math.round(Number(tagText(block, 'ImpTotal') ?? 0) * 100),
    docType: Number(tagText(block, 'DocTipo') ?? 0),
    docNumber: tagText(block, 'DocNro') ?? '0',
  };
}
