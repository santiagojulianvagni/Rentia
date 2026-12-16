import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Facturador ARCA: cálculo de importes, firma del pedido de acceso y mensajes SOAP.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const rules=await import('../lib/arca/rules.ts');
const soap=await import('../lib/arca/soap.ts');
const cms=await import('../lib/arca/cms.ts');

test('Factura C: el total es el neto y no lleva IVA',()=>{
  const invoice=rules.computeInvoice('monotributo',{lines:[{description:'Crema',quantity:2,unitPrice:15000}],shipping:4500,discount:3000});
  assert.equal(invoice.letter,'C');
  assert.equal(invoice.totalCents,(30000+4500-3000)*100);
  assert.equal(invoice.netCents,invoice.totalCents);
  assert.equal(invoice.ivaCents,0);
  assert.deepEqual(invoice.iva,[]);
  assert.equal(invoice.lines.at(-1).description,'Envío');
  assert.equal(rules.voucherType('C','factura'),11);
  assert.equal(rules.voucherType('C','nota_credito'),13);
});

test('Factura B: separa el IVA por alícuota y cierra exacto con lo cobrado',()=>{
  const invoice=rules.computeInvoice('responsable_inscripto',{lines:[
    {description:'Anteojos',quantity:1,unitPrice:48399.99},
    {description:'Libro',quantity:3,unitPrice:12100,ivaRate:10.5},
  ],shipping:5999,discount:2500.5});
  assert.equal(invoice.letter,'B');
  const total=48399.99+36300+5999-2500.5;
  assert.equal(invoice.totalCents,Math.round(total*100));
  assert.equal(invoice.netCents+invoice.ivaCents,invoice.totalCents);
  assert.deepEqual(invoice.iva.map(bucket=>bucket.id),[4,5]);
  for(const bucket of invoice.iva){
    // ARCA tolera una diferencia de hasta 0,01 entre el IVA informado y base × alícuota.
    assert.ok(Math.abs(bucket.amount-bucket.base*bucket.rate/100)<=1,`IVA ${bucket.rate}%`);
  }
  // El descuento se repartió entre los productos, no en el envío.
  assert.equal(invoice.lines.reduce((acc,line)=>acc+Math.round(line.total*100),0),invoice.totalCents);
  assert.equal(invoice.lines.find(line=>line.description==='Envío').total,5999);
  assert.equal(rules.voucherType('B','factura'),6);
});

test('reparto de centavos sin perder ni sumar',()=>{
  assert.deepEqual(rules.splitCents(100,[1,1,1]),[34,33,33]);
  assert.equal(rules.splitCents(250051,[4839999,3630000]).reduce((a,b)=>a+b,0),250051);
  assert.deepEqual(rules.splitCents(10,[0,0]),[0,0]);
  assert.equal(rules.roundHalfEven(2.5),2);
  assert.equal(rules.roundHalfEven(3.5),4);
  assert.equal(rules.roundHalfEven(3.4),3);
});

test('ventas que no se facturan solas',()=>{
  assert.throws(()=>rules.computeInvoice('monotributo',{lines:[]}),{code:'empty_sale'});
  assert.throws(()=>rules.computeInvoice('monotributo',{lines:[{description:'x',quantity:1,unitPrice:100}],discount:200}),{code:'discount_too_big'});
  assert.throws(()=>rules.computeInvoice('responsable_inscripto',{lines:[{description:'Auto',quantity:1,unitPrice:10_000_000}]}),{code:'needs_identification'});
});

test('fecha de la factura: hasta 5 días para atrás, sin cambiar de mes ni ir antes de la última',()=>{
  const today=new Date('2026-12-16T15:00:00Z');
  assert.equal(rules.arcaDate(today),'20261216');
  assert.equal(rules.invoiceDate(new Date('2026-12-14T15:00:00Z'),today,null),'20261214');
  assert.equal(rules.invoiceDate(new Date('2026-12-01T15:00:00Z'),today,null),'20261211');
  assert.equal(rules.invoiceDate(new Date('2026-12-14T15:00:00Z'),today,'20261215'),'20261215');
  assert.equal(rules.invoiceDate(new Date('2026-11-29T15:00:00Z'),new Date('2026-12-02T15:00:00Z'),null),'20261201');
  // Medianoche en Argentina: 02:00 UTC del 17 todavía es el 16.
  assert.equal(rules.arcaDate(new Date('2026-12-17T02:00:00Z')),'20261216');
});

test('CUIT y código QR',()=>{
  assert.equal(rules.validCuit('33-69345023-9'),true);
  assert.equal(rules.validCuit('33-69345023-8'),false);
  assert.equal(rules.formatCuit('33693450239'),'33-69345023-9');
  const url=rules.qrUrl({date:'20261216',cuit:'33693450239',pointOfSale:5,voucherType:6,number:42,totalCents:1210050,docType:99,docNumber:'0',cae:'76123456789012'});
  assert.ok(url.startsWith('https://www.arca.gob.ar/fe/qr/?p='));
  const data=JSON.parse(Buffer.from(url.split('?p=')[1],'base64').toString());
  assert.deepEqual(data,{ver:1,fecha:'2026-12-16',cuit:33693450239,ptoVta:5,tipoCmp:6,nroCmp:42,importe:12100.5,moneda:'PES',ctz:1,tipoDocRec:99,nroDocRec:0,tipoCodAut:'E',codAut:76123456789012});
});

test('pedido de autorización con los campos en el orden del WSDL',()=>{
  const xml=soap.authorizeEnvelope({token:'T<1>',sign:'S',cuit:'33693450239'},{
    pointOfSale:5,voucherType:8,number:7,date:'20261216',docType:99,docNumber:'0',
    totalCents:12100,netCents:10000,ivaCents:2100,iva:[{id:5,base:10000,amount:2100}],receiverIvaCondition:5,
    associated:{type:6,pointOfSale:5,number:3,cuit:'33693450239',date:'20261210'},
  });
  assert.ok(xml.includes('<Token>T&lt;1&gt;</Token>'));
  const order=['Concepto','DocTipo','DocNro','CbteDesde','CbteHasta','CbteFch','ImpTotal','ImpTotConc','ImpNeto','ImpOpEx','ImpTrib','ImpIVA','MonId','MonCotiz','CondicionIVAReceptorId','CbtesAsoc','Iva'];
  const positions=order.map(name=>xml.indexOf(`<${name}>`));
  assert.ok(positions.every(position=>position>0));
  assert.deepEqual([...positions].sort((a,b)=>a-b),positions);
  assert.ok(xml.includes('<ImpTotal>121.00</ImpTotal>'));
  assert.ok(xml.includes('<AlicIva><Id>5</Id><BaseImp>100.00</BaseImp><Importe>21.00</Importe></AlicIva>'));
});

test('lectura de respuestas de ARCA',()=>{
  const approved=`<soap:Envelope><soap:Body><FECAESolicitarResponse xmlns="http://ar.gov.afip.dif.FEV1/"><FECAESolicitarResult><FeCabResp><Cuit>33693450239</Cuit><PtoVta>5</PtoVta><CbteTipo>6</CbteTipo><FchProceso>20261216</FchProceso><CantReg>1</CantReg><Resultado>A</Resultado><Reproceso>N</Reproceso></FeCabResp><FeDetResp><FECAEDetResponse><Concepto>1</Concepto><DocTipo>99</DocTipo><DocNro>0</DocNro><CbteDesde>42</CbteDesde><CbteHasta>42</CbteHasta><CbteFch>20261216</CbteFch><Resultado>A</Resultado><Observaciones><Obs><Code>10236</Code><Msg>Supera la categoría</Msg></Obs></Observaciones><CAE>76123456789012</CAE><CAEFchVto>20261226</CAEFchVto></FECAEDetResponse></FeDetResp></FECAESolicitarResult></FECAESolicitarResponse></soap:Body></soap:Envelope>`;
  const result=soap.parseAuthorize(approved);
  assert.equal(result.result,'A');
  assert.equal(result.cae,'76123456789012');
  assert.equal(result.caeDue,'20261226');
  assert.equal(result.number,42);
  assert.deepEqual(result.observations,[{code:10236,message:'Supera la categoría'}]);
  const rejected=`<FECAESolicitarResult><FeCabResp><Resultado>R</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><CbteDesde>42</CbteDesde><Resultado>R</Resultado><CAE></CAE><CAEFchVto></CAEFchVto></FECAEDetResponse></FeDetResp><Errors><Err><Code>10246</Code><Msg>Falta CondicionIVAReceptorId</Msg></Err></Errors></FECAESolicitarResult>`;
  const failed=soap.parseAuthorize(rejected);
  assert.equal(failed.result,'R');
  assert.equal(failed.cae,null);
  assert.deepEqual(failed.errors,[{code:10246,message:'Falta CondicionIVAReceptorId'}]);
  const ticket=soap.parseLoginCms(`<soapenv:Envelope><soapenv:Body><loginCmsResponse><loginCmsReturn>&lt;?xml version="1.0"?&gt;&lt;loginTicketResponse&gt;&lt;header&gt;&lt;expirationTime&gt;2026-12-17T03:00:00.000-03:00&lt;/expirationTime&gt;&lt;/header&gt;&lt;credentials&gt;&lt;token&gt;PD94bWw=&lt;/token&gt;&lt;sign&gt;abc+/=&lt;/sign&gt;&lt;/credentials&gt;&lt;/loginTicketResponse&gt;</loginCmsReturn></loginCmsResponse></soapenv:Body></soapenv:Envelope>`);
  assert.deepEqual(ticket,{token:'PD94bWw=',sign:'abc+/=',expiresAt:'2026-12-17T06:00:00.000Z'});
  assert.throws(()=>soap.parseLoginCms('<soapenv:Fault><faultcode>ns1:coe.alreadyAuthenticated</faultcode><faultstring>El CEE ya posee un TA valido</faultstring></soapenv:Fault>'),{code:'coe.alreadyAuthenticated'});
  const points=soap.parsePointsOfSale('<ResultGet><PtoVenta><Nro>5</Nro><EmisionTipo>CAE</EmisionTipo><Bloqueado>N</Bloqueado><FchBaja>NULL</FchBaja></PtoVenta><PtoVenta><Nro>2</Nro><EmisionTipo>CAE</EmisionTipo><Bloqueado>S</Bloqueado><FchBaja>20261001</FchBaja></PtoVenta></ResultGet>');
  assert.deepEqual(points.points,[{number:5,kind:'CAE',blocked:false,closedAt:null},{number:2,kind:'CAE',blocked:true,closedAt:'20261001'}]);
});

function opensslAvailable(){try{execFileSync('openssl',['version'],{stdio:'ignore'});return true;}catch{return false;}}

test('la firma del pedido de acceso es un CMS válido',{skip:!opensslAvailable()&&'falta openssl'},()=>{
  const dir=mkdtempSync(join(tmpdir(),'arca-'));
  try{
    const key=join(dir,'key.pem'),cert=join(dir,'cert.pem'),signed=join(dir,'tra.cms'),out=join(dir,'out.xml');
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','2','-subj','/C=AR/O=Prueba/CN=rentia/serialNumber=CUIT 33693450239'],{stdio:'ignore'});
    const now=new Date('2026-12-16T15:00:00Z');
    const tra=cms.loginTicketRequest('wsfe',now);
    assert.ok(tra.includes('<service>wsfe</service>'));
    assert.ok(tra.includes('<generationTime>2026-12-16T11:50:00-03:00</generationTime>'));
    assert.ok(tra.includes('<expirationTime>2026-12-16T12:10:00-03:00</expirationTime>'));
    const der=cms.signCms(Buffer.from(tra),readFileSync(cert,'utf8'),readFileSync(key,'utf8'),now);
    writeFileSync(signed,der);
    execFileSync('openssl',['cms','-verify','-inform','DER','-in',signed,'-noverify','-binary','-out',out],{stdio:'ignore'});
    assert.equal(readFileSync(out,'utf8'),tra);
    // Con otra clave tiene que fallar antes de mandar nada.
    const other=join(dir,'other.pem');
    execFileSync('openssl',['genrsa','-out',other,'2048'],{stdio:'ignore'});
    assert.throws(()=>cms.signCms(Buffer.from(tra),readFileSync(cert,'utf8'),readFileSync(other,'utf8'),now),/no corresponde/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

const padron=await import('../lib/arca/padron.ts');
const persona=(inner)=>`<soap:Envelope><soap:Body><ns2:getPersona_v2Response xmlns:ns2="http://a5.soap.ws.server.puc.sr/"><personaReturn>${inner}<metadata><fechaHora>2026-12-16</fechaHora></metadata></personaReturn></ns2:getPersona_v2Response></soap:Body></soap:Envelope>`;
const general=(extra='')=>`<datosGenerales><domicilioFiscal><codPostal>1414</codPostal><descripcionProvincia>CIUDAD AUTONOMA BUENOS AIRES</descripcionProvincia><direccion>GORRITI 5000</direccion><localidad>PALERMO</localidad></domicilioFiscal><estadoClave>ACTIVO</estadoClave><idPersona>30719669081</idPersona><razonSocial>IMPORTADORA SOLDOUT S.R.L.</razonSocial><tipoClave>CUIT</tipoClave><tipoPersona>JURIDICA</tipoPersona>${extra}</datosGenerales>`;

test('inscripción leída de ARCA: responsable inscripto, monotributo y exento',()=>{
  const ri=padron.parsePadron(persona(general()+'<datosRegimenGeneral><impuesto><descripcionImpuesto>GANANCIAS SOCIEDADES</descripcionImpuesto><idImpuesto>10</idImpuesto></impuesto><impuesto><descripcionImpuesto>IVA</descripcionImpuesto><idImpuesto>30</idImpuesto></impuesto></datosRegimenGeneral>'),'30719669081');
  assert.equal(ri.condition,'responsable_inscripto');
  assert.equal(ri.name,'IMPORTADORA SOLDOUT S.R.L.');
  assert.equal(ri.address,'GORRITI 5000, PALERMO, CIUDAD AUTONOMA BUENOS AIRES');
  assert.deepEqual(ri.problems,[]);
  const mono=padron.parsePadron(persona('<datosGenerales><apellido>PEREZ</apellido><nombre>ANA</nombre><estadoClave>ACTIVO</estadoClave><tipoPersona>FISICA</tipoPersona></datosGenerales><datosMonotributo><categoriaMonotributo><descripcionCategoria>D LOCACIONES DE SERVICIO</descripcionCategoria><idCategoria>4</idCategoria></categoriaMonotributo><impuesto><descripcionImpuesto>MONOTRIBUTO</descripcionImpuesto><idImpuesto>20</idImpuesto></impuesto></datosMonotributo>'),'27111111111');
  assert.equal(mono.condition,'monotributo');
  assert.equal(mono.name,'PEREZ ANA');
  assert.equal(mono.monotributoCategory,'D LOCACIONES DE SERVICIO');
  const exempt=padron.parsePadron(persona(general()+'<datosRegimenGeneral><impuesto><idImpuesto>32</idImpuesto></impuesto></datosRegimenGeneral>'),'30719669081');
  assert.equal(exempt.condition,'exento');
});

test('inscripción con problemas: no se puede facturar',()=>{
  const none=padron.parsePadron(persona(general()),'30719669081');
  assert.equal(none.condition,null);
  assert.match(none.problems[0],/ni en monotributo/);
  const inactive=padron.parsePadron(persona(general().replace('<estadoClave>ACTIVO','<estadoClave>INACTIVO')+'<datosRegimenGeneral><impuesto><idImpuesto>30</idImpuesto></impuesto></datosRegimenGeneral>'),'30719669081');
  assert.equal(inactive.active,false);
  assert.match(inactive.problems.join(' '),/no está activo/);
  const withError=padron.parsePadron(persona('<errorConstancia><error>La CUIT se encuentra con baja definitiva</error><idPersona>30719669081</idPersona></errorConstancia>'),'30719669081');
  assert.deepEqual(withError.problems,['La CUIT se encuentra con baja definitiva']);
  const missing=padron.parsePadron('<soap:Fault><faultcode>soap:Server</faultcode><faultstring>No existe persona con ese Id</faultstring></soap:Fault>','30000000000');
  assert.deepEqual(missing.problems,['Ese CUIT no existe en ARCA.']);
  const envelope=padron.padronEnvelope('tok','si+g=','30719669081','27111111111');
  assert.ok(envelope.includes('<a5:getPersona_v2><token>tok</token><sign>si+g=</sign><cuitRepresentada>30719669081</cuitRepresentada><idPersona>27111111111</idPersona></a5:getPersona_v2>'));
});

const pdf=await import('../lib/arca/pdf.ts');
const {inflateSync}=await import('node:zlib');
const {invoiceEmail}=await import('../lib/email/invoice-email.ts');
// Texto de las hojas del PDF (los renglones van comprimidos).
function pdfText(buffer){
  const raw=buffer.toString('latin1'),pages=[];
  for(const match of raw.matchAll(/stream\n([\s\S]*?)\nendstream/g))pages.push(inflateSync(Buffer.from(match[1],'latin1')).toString('latin1'));
  return pages;
}
const sample=()=>{
  const amounts=rules.computeInvoice('responsable_inscripto',{lines:[{description:'Anteojos de sol (aviador)',quantity:2,unitPrice:42000}],discount:4000,shipping:6500});
  return {kind:'factura',letter:'B',voucherType:6,pointOfSale:5,number:42,date:'20261216',issuer:{name:'Ópticas del Sol S.R.L.',cuit:'30719669081',address:'Gorriti 5000',condition:'responsable_inscripto',grossIncomeId:null,activityStart:'2020-03-01'},saleReference:'Tiendanube · venta #1001',lines:amounts.lines,totalCents:amounts.totalCents,ivaCents:amounts.ivaCents,cae:'76123456789012',caeDue:'20261226',docType:99,docNumber:'0',testing:true};
};

test('PDF de la factura: estructura válida y datos obligatorios',async()=>{
  const buffer=await pdf.invoicePdf(sample());
  const raw=buffer.toString('latin1');
  assert.ok(raw.startsWith('%PDF-1.4'));
  assert.ok(raw.trimEnd().endsWith('%%EOF'));
  // Cada entrada del índice apunta al objeto que dice.
  const start=Number(/startxref\n(\d+)/.exec(raw)[1]);
  const entries=raw.slice(start).split('\n').filter(line=>/^\d{10} 00000 n $/.test(line)).map(line=>Number(line.slice(0,10)));
  entries.forEach((offset,index)=>assert.ok(raw.startsWith(`${index+1} 0 obj`,offset),`objeto ${index+1}`));
  const [page]=pdfText(buffer);
  for(const expected of ['(B) Tj','(COD. 006) Tj','(FACTURA) Tj','(00005) Tj','(00000042) Tj','(30-71966908-1) Tj','(A CONSUMIDOR FINAL) Tj','(CAE N\xb0: 76123456789012) Tj','(Fecha de vto. de CAE: 26/12/2026) Tj','(IVA contenido: ','(Anteojos de sol \\(aviador\\)) Tj','(\xd3pticas del Sol S.R.L.) Tj','SIN VALIDEZ FISCAL'])assert.ok(page.includes(expected),expected);
  // Precio de lista, descuento antes del envío y total cobrado.
  assert.ok(page.includes('($ 42.000,00) Tj'));
  assert.ok(page.indexOf('(Descuento) Tj')<page.indexOf('(Env\xedo) Tj'));
  assert.ok(page.includes('(- $ 4.000,00) Tj'));
  assert.ok(page.includes('($ 86.500,00) Tj'));
});

test('PDF de la nota de crédito C: sin IVA contenido, con su factura asociada y varias hojas',async()=>{
  const lines=Array.from({length:60},(_,i)=>({description:`Producto ${i+1}`,quantity:1,unitPrice:100,total:100,listTotal:100,ivaRate:null}));
  const buffer=await pdf.invoicePdf({...sample(),kind:'nota_credito',letter:'C',voucherType:13,issuer:{...sample().issuer,condition:'monotributo'},lines,totalCents:600000,ivaCents:0,associated:{letter:'C',pointOfSale:5,number:41,date:'20261214'},testing:false});
  const pages=pdfText(buffer);
  assert.ok(pages.length>1);
  const all=pages.join('\n');
  assert.ok(all.includes('(NOTA DE CR\xc9DITO) Tj'));
  assert.ok(all.includes('(Factura C 00005-00000041 del 14/12/2026) Tj'));
  assert.ok(!all.includes('IVA contenido'));
  assert.ok(!all.includes('SIN VALIDEZ FISCAL'));
  for(let i=1;i<=60;i++)assert.ok(all.includes(`(Producto ${i}) Tj`),`producto ${i}`);
  // El total aparece una sola vez, en la última hoja.
  assert.equal(pages.filter(page=>page.includes('(Importe total) Tj')).length,1);
  assert.ok(pages.at(-1).includes('(Importe total) Tj'));
});

test('textos del PDF: medidas, cortes y caracteres',()=>{
  assert.equal(pdf.pdfSafe('Envío “rápido” — 50 %'),'Envío "rápido" - 50 %');
  assert.equal(pdf.pdfSafe('Emoji 😀'),'Emoji ??');
  assert.ok(Math.abs(pdf.textWidth('Hola',10)-(722+556+222+556)/100)<1e-9);
  const lines=pdf.wrapText('una descripción bastante larga para cortar en renglones',9,80);
  assert.ok(lines.length>1);
  assert.ok(lines.every(line=>pdf.textWidth(line,9)<=80));
  assert.equal(pdf.voucherCode(5,42),'00005-00000042');
});

test('mail al comprador con el nombre de la tienda',()=>{
  const email=invoiceEmail({storeName:'Naturae <Beauty>',kind:'factura',voucher:'Factura B 00005-00000042',date:'20261216',totalCents:8650000,orderNumber:'1001',testing:true});
  assert.equal(email.subject,'[PRUEBA] Tu factura de Naturae <Beauty> · compra #1001');
  assert.ok(email.html.includes('Naturae &lt;Beauty&gt;'));
  assert.ok(!email.html.includes('<Beauty>'));
  assert.ok(email.text.includes('Total: $ 86.500,00'));
  assert.ok(email.text.includes('sin validez fiscal'));
  const note=invoiceEmail({storeName:'Naturae',kind:'nota_credito',voucher:'Nota de crédito B 00005-00000001',date:'20261216',totalCents:100,orderNumber:null,testing:false});
  assert.equal(note.subject,'Tu nota de crédito de Naturae');
  assert.equal(rules.looksLikeBusinessBuyer('30719669081',null),true);
  assert.equal(rules.looksLikeBusinessBuyer('20123456786',null),false);
  assert.equal(rules.looksLikeBusinessBuyer('12345678',''),false);
  assert.equal(rules.looksLikeBusinessBuyer(null,'Mayorista SA'),true);
});
