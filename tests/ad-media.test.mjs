import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const media=await import('../lib/ad-media.ts');
const {launchChecks,pricesInText}=await import('../lib/ad-launch-checks.ts');
const links=await import('../server/link-check.ts');

const file=(name,shape='feed',kind='image')=>({key:name,name,kind,shape,width:1080});
test('two sizes of the same piece become one ad; different pieces and kinds stay apart',()=>{
  const pairs=media.pairMedia([file('Promo 4x5.jpg'),file('otra.jpg'),file('promo_9x16.JPG','vertical'),file('promo-reel.mp4','vertical','video'),file('sola historia.jpg','vertical')]);
  assert.deepEqual(pairs,[{feed:'Promo 4x5.jpg',vertical:'promo_9x16.JPG'},{feed:'otra.jpg',vertical:null},{feed:null,vertical:'promo-reel.mp4'},{feed:null,vertical:'sola historia.jpg'}]);
  // Dos del mismo tamaño no se juntan, y sin un nombre que las una tampoco se adivina.
  assert.equal(media.pairMedia([file('deo 1x1.jpg'),file('deo 4x5.jpg')]).length,2);
  assert.equal(media.pairMedia([file('1x1.jpg'),file('9x16.jpg','vertical')]).length,2);
  assert.equal(media.pairMedia([file('deo 1.jpg'),file('deo 2 9x16.jpg','vertical')]).length,2);
});
test('the shape comes from the size, or from the name when the browser cannot open the file',()=>{
  assert.deepEqual([[1080,1920],[1080,1350],[1080,1080],[1920,1080]].map(([w,h])=>media.shapeOf(w,h,'historia.jpg')),['vertical','feed','feed','feed']);
  assert.deepEqual(['a_9x16.mov','a historia.mov','a 1080x1920.mov','a.mov','autostory2.mov'].map(name=>media.shapeOf(0,0,name)).slice(0,4),['vertical','vertical','vertical','feed']);
});
test('ad names are readable and never repeated',()=>{
  assert.equal(media.mediaTitle('antes_y_despues_9x16.mp4',1),'Antes y despues');
  for(const name of ['IMG_1234.JPG','WhatsApp Image 2026-12-01 at 10.10.10.jpeg','20261201_1010.mp4','9x16.mp4'])assert.equal(media.mediaTitle(name,3),'Anuncio 3');
  assert.equal(media.mediaTitle('Video testimonio.mp4',2),'Video testimonio');
  assert.equal(media.uniqueName('Deo',['Deo','Deo 2'],100),'Deo 3');
  assert.equal(media.uniqueName('x'.repeat(100),['x'.repeat(100)],100).length,100);
});

const product={key:'t:1',provider:'tiendanube',id:'1',name:'Deo',units:10,maxPerSale:8200,minRoas:2,stock:400,stockDays:32,missingCost:false};
const base={account:{id:'act_1',name:'Marca',status:1},link:'ok',ownTracking:false,messages:['Hola','Hoy a $ 18.500'],repeated:0,title:'Deo',prices:[18500],product,adsets:[{active:true}],money:value=>`$${value}`,ads:[{feed:true,vertical:true,small:false}]};
const levels=values=>Object.fromEntries(launchChecks({...base,...values}).map(row=>[row.key,row.level]));
test('the review says what is fine and what is not, worst first',()=>{
  assert.deepEqual(levels({}),{account:'ok',link:'ok',price:'ok',stock:'ok',length:'ok',sizes:'ok'});
  const bad=launchChecks({...base,account:{id:'act_1',name:'Marca',status:3},link:'broken',messages:['Hola',`${'x'.repeat(130)} $ 20.000`],product:{...product,stock:0,maxPerSale:0},adsets:[{active:false}],ads:[{feed:true,vertical:false,small:true},{feed:false,vertical:true,small:false}]});
  assert.deepEqual(bad.map(row=>[row.key,row.level]),[['account','bad'],['link','bad'],['stock','bad'],['margin','bad'],['price','warn'],['length','warn'],['vertical','warn'],['feed','warn'],['small','warn'],['adsets','warn']]);
  assert.deepEqual([levels({account:{...base.account,status:null},link:'unknown'}).account,levels({link:'unknown'}).link],['unknown','unknown']);
  // Sin precio en el texto, o sin saber el de la tienda, no se opina.
  assert.equal(levels({messages:['Hola']}).price,undefined);
  assert.equal(levels({prices:[]}).price,undefined);
  assert.equal(levels({product:null}).stock,undefined);
  // Solo ganadores: salen tal cual, así que alcanza con mirar la cuenta y dónde van.
  assert.deepEqual(levels({ads:[],repeated:1}),{account:'ok',repeated:'warn'});
  assert.deepEqual(pricesInText('$18.500, $ 1.250.000 y $999,50; 20.000 sin signo'),[18500,1250000,999.5]);
});

test('a link is opened only on public https sites, following its redirects',async()=>{
  for(const address of ['127.0.0.1','10.1.2.3','169.254.169.254','172.20.0.1','192.168.1.1','100.64.0.1','::1','0.0.0.0'])assert.equal(links.publicAddress(address),false,address);
  assert.equal(links.publicAddress('8.8.8.8'),true);
  const visited=[],open=answers=>async url=>{visited.push(url.href);const [status,location='']=answers.shift();return {status,location};};
  assert.equal(await links.checkLink('https://a.test/x',open([[301,'/y'],[200]])),'ok');
  assert.deepEqual(visited.splice(0),['https://a.test/x','https://a.test/y']);
  assert.equal(await links.checkLink('https://a.test',open([[404]])),'broken');
  assert.equal(await links.checkLink('https://a.test',open([[403]])),'unknown');
  visited.length=0;
  for(const to of ['http://a.test','https://169.254.169.254/latest','https://a.test:8443/'])assert.equal(await links.checkLink('https://a.test',open([[302,to]])),'unknown');
  assert.equal(visited.length,3);
  assert.equal(await links.checkLink('https://a.test',open(Array(9).fill([302,'/z']))),'unknown');
  assert.equal(await links.checkLink('https://a.test',async()=>{throw Object.assign(new Error(),{code:'ENOTFOUND'});}),'broken');
  assert.equal(await links.checkLink('https://a.test',async()=>{throw new Error('timeout');}),'unknown');
});
