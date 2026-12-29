import type { ArcaMessage } from './soap';

// Los motivos de ARCA en palabras simples. El código queda entre paréntesis: sirve para buscarlo o consultarlo.
const PLAIN: Record<number, string> = {
  500: 'ARCA tuvo un problema de su lado. Probá de nuevo en unos minutos',
  501: 'ARCA tuvo un problema de su lado. Probá de nuevo en unos minutos',
  502: 'ARCA está ocupada. Probá de nuevo en unos minutos',
  600: 'ARCA no muestra el permiso para Rentia',
  601: 'ARCA no muestra el permiso para Rentia',
  10000: 'El CUIT no está habilitado para facturar así en ARCA. Revisá tu inscripción',
  10005: 'El punto de venta no está habilitado para facturar por sistema',
  10015: 'ARCA pide identificar al comprador con DNI o CUIT',
  10016: 'ARCA esperaba otro número u otra fecha de factura. Tocá Reintentar',
  10048: 'Los importes no le cierran a ARCA',
  10246: 'Falta la condición de IVA del comprador',
};
export function explainArca(messages: ArcaMessage[]) {
  return messages.map(message => PLAIN[message.code] ? `${PLAIN[message.code]} (código ${message.code})` : `${message.message.replace(/[.\s]+$/, '')} (código ${message.code})`).join(' · ') || null;
}
