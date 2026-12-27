// Fotos y videos para anuncios: qué forma tiene cada archivo y cuáles son la misma pieza en dos tamaños
// (la del inicio y la vertical, para historias y reels). Cálculo puro.
export type MediaKind='image'|'video';
export type MediaShape='feed'|'vertical';
export type MediaFile={key:string;name:string;kind:MediaKind;shape:MediaShape;width:number};
export type MediaPair={feed:string|null;vertical:string|null};

const VERTICAL_WORDS=/9\s*[x:_-]\s*16(?!\d)|1080\s*x\s*1920|720\s*x\s*1280|vertical(?:es)?|stor(?:y|ies)|historias?|reels?/i;
const SIZE_WORDS=/(?:9\s*[x:_-]\s*16|4\s*[x:_-]\s*5|1\s*[x:_-]\s*1|16\s*[x:_-]\s*9)(?!\d)|\d{3,4}\s*x\s*\d{3,4}|vertical(?:es)?|stor(?:y|ies)|historias?|reels?|cuadrad[oa]s?|square|feed|inicio|post/gi;
const strip=(name:string)=>name.replace(/\.[a-z0-9]{2,4}$/i,'').normalize('NFC');

// Sin medidas (hay videos que el navegador no sabe abrir) se mira el nombre del archivo.
export function shapeOf(width:number,height:number,name=''):MediaShape {
  if(width>0&&height>0)return width/height<=.7?'vertical':'feed';
  return VERTICAL_WORDS.test(strip(name))?'vertical':'feed';
}
// El nombre sin la medida: «promo_9x16.mp4» y «promo 4x5.mp4» son la misma pieza.
export const pieceName=(name:string)=>strip(name).replace(SIZE_WORDS,' ').replace(/[\s_\-.()[\]]+/g,' ').trim().toLowerCase();

export function pairMedia(files:MediaFile[]):MediaPair[] {
  const pairs:MediaPair[]=[],used=new Set<string>();
  for(const file of files){
    if(used.has(file.key))continue;
    const piece=pieceName(file.name);
    const other=piece?files.find(item=>item.key!==file.key&&!used.has(item.key)&&item.kind===file.kind&&item.shape!==file.shape&&pieceName(item.name)===piece):undefined;
    used.add(file.key);if(other)used.add(other.key);
    const [feed,vertical]=file.shape==='feed'?[file,other]:[other,file];
    pairs.push({feed:feed?.key||null,vertical:vertical?.key||null});
  }
  return pairs;
}

// Nombre legible para el anuncio. Los que pone la cámara o el celular no dicen nada: se numeran.
export function mediaTitle(name:string,position:number) {
  const piece=strip(name).replace(SIZE_WORDS,' ').replace(/[\s_\-.()[\]]+/g,' ').trim();
  if(piece.length<3||/^(img|dsc|vid|mov|pxl|whatsapp|captura|screenshot|screen|image|video|foto|photo|\d)/i.test(piece)&&/\d|^\S+$/.test(piece))return `Anuncio ${position}`;
  return piece[0].toUpperCase()+piece.slice(1);
}
export function uniqueName(name:string,taken:string[],max:number) {
  let result=name;
  for(let n=2;taken.includes(result);n++)result=`${name.slice(0,max-String(n).length-1)} ${n}`;
  return result;
}
