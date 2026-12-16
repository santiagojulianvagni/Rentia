import { ArcaFault, escapeXml, soapFault, tagBlocks, tagText } from './soap';
import type { IssuerCondition } from './rules';

// Constancia de inscripción de ARCA (ws_sr_constancia_inscripcion, método getPersona_v2).
// Con el CUIT de la tienda trae su nombre, domicilio fiscal y cómo está inscripta (monotributo,
// responsable inscripto o exento). Así la tienda no lo carga a mano y no puede equivocarse.
// Formato verificado contra el WSDL de ARCA el 16/12/2026.

export const PADRON_SERVICE = 'ws_sr_constancia_inscripcion';
export const PADRON_NAMESPACE = 'http://a5.soap.ws.server.puc.sr/';

export const padronEnvelope = (token: string, sign: string, representedCuit: string, cuit: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:a5="${PADRON_NAMESPACE}"><soap:Body><a5:getPersona_v2><token>${escapeXml(token)}</token><sign>${escapeXml(sign)}</sign><cuitRepresentada>${escapeXml(representedCuit)}</cuitRepresentada><idPersona>${escapeXml(cuit)}</idPersona></a5:getPersona_v2></soap:Body></soap:Envelope>`;

export type TaxpayerInfo = {
  cuit: string;
  name: string;
  personType: 'FISICA' | 'JURIDICA' | string;
  active: boolean;
  condition: IssuerCondition | null;    // null: no está inscripto en IVA ni en monotributo
  address: string | null;
  monotributoCategory: string | null;
  problems: string[];                   // por qué no se puede facturar con este CUIT, en castellano
};

// Códigos de impuesto de ARCA: 20 monotributo, 30 IVA (responsable inscripto), 32 IVA exento.
const IMPUESTO_MONOTRIBUTO = 20, IMPUESTO_IVA = 30, IMPUESTO_IVA_EXENTO = 32;

function taxes(block: string | undefined) {
  if (!block) return [];
  return tagBlocks(block, 'impuesto').map(item => ({ id: Number(tagText(item, 'idImpuesto')), state: (tagText(item, 'estadoImpuesto') ?? 'AC').toUpperCase() }))
    .filter(item => item.state === 'AC' || item.state === 'ACTIVO');
}

export function parsePadron(xml: string, cuit: string): TaxpayerInfo {
  const fault = soapFault(xml);
  if (fault) {
    // "No existe persona con ese Id" llega como falla del servicio.
    if (/no existe/i.test(fault.message)) return { cuit, name: '', personType: '', active: false, condition: null, address: null, monotributoCategory: null, problems: ['Ese CUIT no existe en ARCA.'] };
    throw fault;
  }
  const result = tagBlocks(xml, 'personaReturn')[0];
  if (!result) throw new ArcaFault('padron.empty', 'ARCA no devolvió los datos del CUIT.');
  const problems: string[] = [];
  const general = tagBlocks(result, 'datosGenerales')[0] ?? '';
  const constancyErrors = tagBlocks(tagBlocks(result, 'errorConstancia')[0] ?? '', 'error').map(text => text.trim()).filter(Boolean);
  problems.push(...constancyErrors);
  const name = tagText(general, 'razonSocial') || [tagText(general, 'apellido'), tagText(general, 'nombre')].filter(Boolean).join(' ');
  const active = (tagText(general, 'estadoClave') ?? '').toUpperCase() === 'ACTIVO';
  if (general && !active) problems.push('El CUIT no está activo en ARCA.');
  const home = tagBlocks(general, 'domicilioFiscal')[0];
  const address = home ? [tagText(home, 'direccion'), tagText(home, 'localidad'), tagText(home, 'descripcionProvincia')].filter(Boolean).join(', ') || null : null;

  const monotributo = tagBlocks(result, 'datosMonotributo')[0];
  const regime = tagBlocks(result, 'datosRegimenGeneral')[0];
  const monoTaxes = taxes(monotributo), generalTaxes = taxes(regime);
  let condition: IssuerCondition | null = null;
  if (monoTaxes.some(tax => tax.id === IMPUESTO_MONOTRIBUTO)) condition = 'monotributo';
  else if (generalTaxes.some(tax => tax.id === IMPUESTO_IVA)) condition = 'responsable_inscripto';
  else if (generalTaxes.some(tax => tax.id === IMPUESTO_IVA_EXENTO)) condition = 'exento';
  if (!condition && !constancyErrors.length) problems.push('ARCA no muestra a este CUIT inscripto en IVA ni en monotributo.');
  const category = monotributo ? tagText(tagBlocks(monotributo, 'categoriaMonotributo')[0] ?? '', 'descripcionCategoria') : null;
  return { cuit, name: name.trim(), personType: tagText(general, 'tipoPersona') ?? '', active, condition, address, monotributoCategory: category, problems };
}
