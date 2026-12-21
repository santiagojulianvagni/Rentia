import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {ARG_MAP_VIEWBOX,ARG_PROVINCES,ARG_CABA_INSET,ARG_CITIES,projectArg,matchProvince,matchCity}=await import('../lib/argentina-map.ts');

// Lee los trazados (M absoluto + l relativo + z) y devuelve los anillos.
function rings(d){
  const tokens=[...d.matchAll(/([Mlz])|(-?\d*\.?\d+)/g)].map((m)=>m[1]??Number(m[2]));
  const out=[];let ring=null,x=0,y=0,i=0;
  while(i<tokens.length){
    const t=tokens[i];
    if(t==='M'){x=tokens[i+1];y=tokens[i+2];ring=[[x,y]];out.push(ring);i+=3;}
    else if(t==='l'||t==='z'){i++;}
    else{x+=tokens[i];y+=tokens[i+1];ring.push([x,y]);i+=2;}
  }
  return out;
}
function bbox(d){
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const r of rings(d))for(const[x,y]of r){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
  return{minX,minY,maxX,maxY};
}
const inBox=({x,y},b)=>x>=b.minX&&x<=b.maxX&&y>=b.minY&&y<=b.maxY;
const byId=(id)=>ARG_PROVINCES.find((p)=>p.id===id);

test('24 jurisdicciones con trazados válidos dentro del viewBox',()=>{
  assert.equal(ARG_PROVINCES.length,24);
  assert.equal(new Set(ARG_PROVINCES.map((p)=>p.id)).size,24);
  const[, , w,h]=ARG_MAP_VIEWBOX.split(' ').map(Number);
  for(const p of ARG_PROVINCES){
    assert.ok(p.d.length>10,`${p.id} sin trazado`);
    assert.match(p.d,/^M/);
    const b=bbox(p.d);
    assert.ok(b.minX>=0&&b.minY>=0&&b.maxX<=w&&b.maxY<=h,`${p.id} fuera del viewBox`);
    assert.ok(inBox({x:p.cx,y:p.cy},b),`${p.id} etiqueta fuera`);
  }
  assert.ok(byId('caba')&&byId('tierra-del-fuego'));
  assert.equal(ARG_CABA_INSET.id,'caba');
  assert.ok(ARG_CABA_INSET.r>=5);
});

test('matchProvince reconoce cómo escriben las tiendas',()=>{
  const cases={
    'CABA':'caba','Capital Federal':'caba','C.A.B.A.':'caba','Ciudad Autónoma de Buenos Aires':'caba','ciudad autonoma de buenos aires':'caba',
    'Buenos Aires':'buenos-aires','Provincia de Buenos Aires':'buenos-aires','Bs As':'buenos-aires','Bs. As.':'buenos-aires','buenos aires province':'buenos-aires',
    'Córdoba':'cordoba','CORDOBA':'cordoba','Cordoba Capital':'cordoba','Entre Rios':'entre-rios','Tucuman':'tucuman','Neuquen':'neuquen','Río Negro':'rio-negro',
    'Santa Fé':'santa-fe','Santiago del Estero':'santiago-del-estero','Tierra del Fuego, Antártida e Islas del Atlántico Sur':'tierra-del-fuego',
    'Rosario, Santa Fe, Argentina':'santa-fe','AR-X':'cordoba','pcia. de Mendoza':'mendoza','  la   pampa ':'la-pampa',
  };
  for(const[input,id]of Object.entries(cases))assert.equal(matchProvince(input),id,input);
  assert.equal(matchProvince(''),null);
  assert.equal(matchProvince('Montevideo'),null);
});

test('matchCity devuelve coordenadas y respeta la provincia',()=>{
  for(const name of['Córdoba','rosario','Mendoza','La Plata','San Miguel de Tucuman','Mar del Plata','Salta','Neuquen','Ushuaia','Bariloche','Bahia Blanca','Comodoro Rivadavia']){
    const hit=matchCity(name);
    assert.ok(hit,name);
    assert.ok(hit.lat<-21&&hit.lat>-56&&hit.lon<-53&&hit.lon>-74,name);
  }
  assert.equal(matchCity('San Rafael (Mendoza)')?.province,'mendoza');
  assert.equal(matchCity('San Martín','mendoza')?.province,'mendoza');
  assert.equal(matchCity('San Martín','buenos-aires')?.province,'buenos-aires');
  assert.equal(matchCity('Rawson','san-juan')?.province,'san-juan');
  assert.equal(matchCity('Mercedes','Corrientes')?.province,'corrientes');
  assert.equal(matchCity('Palermo','caba')?.province,'caba');
  assert.equal(matchCity('Rosario','cordoba'),null);
  assert.equal(matchCity('Ciudad inventada'),null);
  assert.ok(ARG_CITIES.length>=150);
});

test('la proyección cae dentro de la provincia correcta',()=>{
  const cordoba=matchCity('Córdoba');
  assert.ok(inBox(projectArg(cordoba.lat,cordoba.lon),bbox(byId('cordoba').d)));
  const ushuaia=matchCity('Ushuaia');
  assert.ok(inBox(projectArg(ushuaia.lat,ushuaia.lon),bbox(byId('tierra-del-fuego').d)));
  const caba=matchCity('CABA');
  const p=projectArg(caba.lat,caba.lon);
  assert.ok(Math.hypot(p.x-ARG_CABA_INSET.cx,p.y-ARG_CABA_INSET.cy)<ARG_CABA_INSET.r);
});
