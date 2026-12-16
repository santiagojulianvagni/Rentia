import { createHash, createPrivateKey, sign, X509Certificate } from 'node:crypto';

// Firma del pedido de acceso a ARCA (WSAA): un "loginTicketRequest" firmado en formato CMS
// (PKCS#7 SignedData) con el certificado de Rentia. Se arma con el crypto de Node, sin
// librerías externas: la clave privada nunca sale de este proceso.

// --- DER mínimo ---
function encodeLength(length: number) {
  if (length < 0x80) return Buffer.from([length]);
  const bytes: number[] = [];
  for (let value = length; value > 0; value = Math.floor(value / 256)) bytes.unshift(value & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tlv = (tag: number, ...content: Buffer[]) => { const body = Buffer.concat(content); return Buffer.concat([Buffer.from([tag]), encodeLength(body.length), body]); };
const sequence = (...items: Buffer[]) => tlv(0x30, ...items);
const set = (...items: Buffer[]) => tlv(0x31, ...[...items].sort(Buffer.compare));
const integer = (value: number) => tlv(0x02, Buffer.from([value]));
const octets = (value: Buffer) => tlv(0x04, value);
const nullValue = Buffer.from([0x05, 0x00]);
const explicit = (index: number, ...content: Buffer[]) => tlv(0xa0 + index, ...content);
function oid(value: string) {
  const parts = value.split('.').map(Number);
  const bytes = [parts[0] * 40 + parts[1]];
  for (const part of parts.slice(2)) {
    const chunk = [part & 0x7f];
    for (let rest = Math.floor(part / 128); rest > 0; rest = Math.floor(rest / 128)) chunk.unshift((rest & 0x7f) | 0x80);
    bytes.push(...chunk);
  }
  return tlv(0x06, Buffer.from(bytes));
}
function utcTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  const text = `${pad(date.getUTCFullYear() % 100)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
  return tlv(0x17, Buffer.from(text, 'ascii'));
}

// Lee un elemento DER: devuelve dónde empieza su contenido y dónde termina.
function readElement(buffer: Buffer, offset: number) {
  const tag = buffer[offset];
  let length = buffer[offset + 1], header = 2;
  if (length & 0x80) {
    const count = length & 0x7f;
    length = 0;
    for (let index = 0; index < count; index++) length = length * 256 + buffer[offset + 2 + index];
    header += count;
  }
  return { tag, start: offset + header, end: offset + header + length, raw: buffer.subarray(offset, offset + header + length) };
}

// Emisor y número de serie del certificado, tal como están en el DER (IssuerAndSerialNumber).
function issuerAndSerial(certDer: Buffer) {
  const certificate = readElement(certDer, 0);
  const tbs = readElement(certDer, certificate.start);
  let cursor = tbs.start;
  let element = readElement(certDer, cursor);
  if (element.tag === 0xa0) { cursor = element.end; element = readElement(certDer, cursor); } // versión
  const serial = element;
  const algorithm = readElement(certDer, serial.end);
  const issuer = readElement(certDer, algorithm.end).raw;
  return sequence(issuer, serial.raw);
}

const OID = {
  data: '1.2.840.113549.1.7.1',
  signedData: '1.2.840.113549.1.7.2',
  sha256: '2.16.840.1.101.3.4.2.1',
  rsaEncryption: '1.2.840.113549.1.1.1',
  contentType: '1.2.840.113549.1.9.3',
  messageDigest: '1.2.840.113549.1.9.4',
  signingTime: '1.2.840.113549.1.9.5',
};

export function signCms(content: Buffer, certPem: string, keyPem: string, now = new Date()) {
  const certificate = new X509Certificate(certPem);
  const certDer = certificate.raw;
  const key = createPrivateKey(keyPem);
  if (!certificate.checkPrivateKey(key)) throw new Error('La clave privada no corresponde al certificado de ARCA.');
  const sha256 = sequence(oid(OID.sha256), nullValue);
  const attributes = [
    sequence(oid(OID.contentType), set(oid(OID.data))),
    sequence(oid(OID.signingTime), set(utcTime(now))),
    sequence(oid(OID.messageDigest), set(octets(createHash('sha256').update(content).digest()))),
  ];
  // Se firma el SET de atributos (etiqueta 0x31); en el mensaje va con la etiqueta [0].
  const signedAttributes = set(...attributes);
  const signature = sign('sha256', signedAttributes, key);
  const signerInfo = sequence(
    integer(1),
    issuerAndSerial(certDer),
    sha256,
    Buffer.concat([Buffer.from([0xa0]), signedAttributes.subarray(1)]),
    sequence(oid(OID.rsaEncryption), nullValue),
    octets(signature),
  );
  const signedData = sequence(
    integer(1),
    set(sha256),
    sequence(oid(OID.data), explicit(0, octets(content))),
    explicit(0, certDer),
    set(signerInfo),
  );
  return sequence(oid(OID.signedData), explicit(0, signedData));
}

// Pedido de ticket de acceso para un servicio de ARCA (por ejemplo "wsfe"), válido 20 minutos.
export function loginTicketRequest(service: string, now = new Date()) {
  const stamp = (date: Date) => {
    const local = new Date(date.getTime() - 3 * 3_600_000);
    return `${local.toISOString().slice(0, 19)}-03:00`;
  };
  const generation = new Date(now.getTime() - 10 * 60_000), expiration = new Date(now.getTime() + 10 * 60_000);
  return `<?xml version="1.0" encoding="UTF-8"?><loginTicketRequest version="1.0"><header><uniqueId>${Math.floor(now.getTime() / 1000)}</uniqueId><generationTime>${stamp(generation)}</generationTime><expirationTime>${stamp(expiration)}</expirationTime></header><service>${service}</service></loginTicketRequest>`;
}

export function signedLoginRequest(service: string, certPem: string, keyPem: string, now = new Date()) {
  return signCms(Buffer.from(loginTicketRequest(service, now), 'utf8'), certPem, keyPem, now).toString('base64');
}
