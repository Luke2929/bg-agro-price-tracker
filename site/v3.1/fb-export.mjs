import {drawPremiumPoster,loadPosterAssets} from './fb-poster-premium.mjs?rev=2026-12-03-premium-v1';
import {parseCSV,canonicalDailyRows,validPrice} from './engine.mjs?rev=v3-5-completeness-1';
import {translateVegetableZH,untranslatedVegetables} from './fb-zh-names.mjs?rev=2026-11-19-full-zh-audit-v1';

const RAW = 'https://raw.githubusercontent.com/Luke2929/bg-agro-price-tracker/master/data/daily/';
const $ = id => document.getElementById(id);
const STATES = [
  ['JOHOR','Johor','柔佛'],['KEDAH','Kedah','吉打'],['KELANTAN','Kelantan','吉兰丹'],
  ['MELAKA','Melaka','马六甲'],['NEGERI SEMBILAN','Negeri Sembilan','森美兰'],
  ['PAHANG','Pahang','彭亨'],['PERAK','Perak','霹雳'],
  ['PERLIS','Perlis','玻璃市'],['PULAU PINANG','Pulau Pinang','槟城'],
  ['SABAH','Sabah','沙巴'],['SARAWAK','Sarawak','砂拉越'],
  ['SELANGOR','Selangor','雪兰莪'],['TERENGGANU','Terengganu','登嘉楼'],
  ['W.P. KUALA LUMPUR','Kuala Lumpur','吉隆坡'],
  ['W.P. PUTRAJAYA','Putrajaya','布城'],['W.P. LABUAN','Labuan','纳闽']
];
const FEATURED = [
  'CILI MERAH','TIMUN','SAWI','KACANG PANJANG','BAYAM','KANGKUNG',
  'TERUNG','KACANG BENDI','TOMATO','KUBIS','KOBIS','CILI HIJAU'
];
const LEVEL_LABELS = {
  Ladang:['Harga Ladang (L)','农场价 (L)'],
  Borong:['Harga Borong (B)','批发价 (B)'],
  Runcit:['Harga Runcit (R)','零售价 (R)']
};
const BY_DATE = new Map();
const PER_PAGE = 18;
const WIDTH = 1080, HEIGHT = 1350;
let meta = null;
let busy = false;
let previewData = null;
let previewIndex = 0;

function stateName(key,lang) {
  const found=STATES.find(s=>s[0]===key);
  return found ? found[lang==='zh'?2:1] : key;
}
function unitLabel(v,lang) {
  const key=String(v||'').trim().toLowerCase();
  const bm={kilogram:'kg',gram:'g',ikat:'ikat',biji:'biji',ekor:'ekor',pek:'pek'};
  const zh={kilogram:'公斤',gram:'克',ikat:'束',biji:'粒',ekor:'只',pek:'包'};
  return (lang==='zh'?zh:bm)[key]||String(v||'unit');
}
function money(v){return Number(v).toFixed(2);}
function dataKey(row){
  return JSON.stringify([String(row.varieti).trim(),String(row.gred).trim(),String(row.unit).trim()]);
}
function buildGroups(rows,date,level) {
  const groups=new Map();
  for(const row of canonicalDailyRows(rows,meta?.superseded_priceids?.[date]||[])) {
    if(String(row.kategori||'').trim().toLowerCase()!=='sayur-sayuran' ||
       String(row.peringkat||'').trim()!==level)continue;
    const price=validPrice(row.harga);
    if(price===null||price<=0||!String(row.varieti||'').trim())continue;
    const state=String(row.negeri||'').trim();
    if(!groups.has(state))groups.set(state,new Map());
    const bucket=groups.get(state), key=dataKey(row);
    if(!bucket.has(key))bucket.set(key,{varieti:String(row.varieti).trim(),gred:String(row.gred).trim(),
      unit:String(row.unit).trim(),min:price,max:price,count:0,markets:new Set()});
    const item=bucket.get(key);
    item.min=Math.min(item.min,price);item.max=Math.max(item.max,price);item.count++;
    item.markets.add(JSON.stringify([row.daerah,row.lokasi,row.sublevel]));
  }
  return groups;
}
function pickProducts(groups,state,mode) {
  let items=[...(groups.get(state)?.values()||[])];
  items.sort((a,b)=>a.varieti.localeCompare(b.varieti,'ms')||a.gred.localeCompare(b.gred,'ms'));
  if(mode==='popular'){
    items.sort((a,b)=>{
      const rank=x=>{const i=FEATURED.findIndex(s=>x.varieti.toUpperCase().startsWith(s));return i<0?999:i;};
      return rank(a)-rank(b)||b.count-a.count||a.varieti.localeCompare(b.varieti);
    });
    items=items.slice(0,12);
  }
  return items;
}
function paginate(items) {
  if(!items.length)return [[]];
  const pages=[];
  for(let i=0;i<items.length;i+=PER_PAGE)pages.push(items.slice(i,i+PER_PAGE));
  return pages;
}
// Never silently print raw Malay names on Chinese posters.
function requireChineseTranslations(groups,states,mode,languages) {
  if(!languages.includes('zh'))return;
  const visible=states.flatMap(state=>pickProducts(groups,state,mode).map(item=>item.varieti));
  const missing=untranslatedVegetables(visible);
  if(missing.length)throw Error('发现 '+missing.length+' 个尚未审核的蔬菜中文名称，请先更新 fb-zh-names.mjs：'+
    missing.slice(0,6).join('、')+(missing.length>6?' 等':'')+'。已停止中文海报生成，防止误将马来文当作中文。');
}
async function getArchive() {
  if(meta)return meta;
  const response=await fetch('../data/meta.json?fb='+Date.now(),{cache:'no-store'});
  if(!response.ok)throw Error('无法读取 FAMA 存档目录 ('+response.status+')');
  const info=await response.json();
  if(!Array.isArray(info.archive_dates)||!info.archive_dates.length)throw Error('FAMA 存档日期清单无效');
  meta=info;return meta;
}
async function getDate(date) {
  if(!meta?.archive_dates?.includes(date))throw Error('所选日期没有归档 CSV，不能用旧数据代替');
  if(!BY_DATE.has(date)) {
    const pending=(async()=>{
      const response=await fetch(RAW+encodeURIComponent(date)+'.csv',{cache:'no-store'});
      if(!response.ok)throw Error(date+' 的原始 CSV 下载失败 ('+response.status+')');
      const raw=await response.text();
      const rows=parseCSV(raw,date); // All 17 columns and each survey date are validated.
      if(!rows.length)throw Error('该日期 CSV 没有有效记录');
      return rows;
    })();
    BY_DATE.set(date,pending);
    pending.catch(()=>{if(BY_DATE.get(date)===pending)BY_DATE.delete(date);});
  }
  return BY_DATE.get(date);
}
function setStatus(message,isError=false) {
  const el=$('fb-post-status');
  el.textContent=message;el.classList.toggle('fb-post-error',isError);
}
function values() {
  return {date:$('fb-post-date').value,state:$('fb-post-state').value,
    levels:[...document.querySelectorAll('.fb-post-level-check:checked')].map(el=>el.value),
    language:$('fb-post-language').value,mode:$('fb-post-mode').value,template:$('fb-post-template').value};
}
function setBusy(flag) {
  busy=flag;
  for(const id of ['fb-post-preview','fb-post-single','fb-post-zip','fb-post-copy',
    'fb-post-date','fb-post-state','fb-post-language','fb-post-mode','fb-post-template'])
    $(id).disabled=flag;
  for(const checkbox of document.querySelectorAll('.fb-post-level-check'))checkbox.disabled=flag;
  updateGalleryControls();
}
function roundRect(ctx,x,y,w,h,r,color) {
  ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
}
function textFit(ctx,text,x,y,maxWidth,size,min=15) {
  let s=size;
  while(s>min) {
    ctx.font='700 '+s+'px Arial, "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    if(ctx.measureText(text).width<=maxWidth)break;
    s--;
  }
  let result=text;
  if(ctx.measureText(result).width>maxWidth){
    while(result.length>2 && ctx.measureText(result+'…').width>maxWidth)result=result.slice(0,-1);
    result+='…';
  }
  ctx.fillText(result,x,y);
}
const THEMES={
  "classic": {
    "label": "经典原版",
    "bg": "#f7f3e8",
    "ink": "#103b29"
  },
  "minimal": {
    "label": "简约白绿 · 线条图标",
    "bg": "#f5faf6",
    "ink": "#073e29",
    "header": "#ffffff",
    "light": "#e7f4e7",
    "accent": "#05603b",
    "price": "#06603e",
    "priceText": "#fff",
    "footer": "#07543a"
  },
  "gold": {
    "label": "高级金绿 · 彩色蔬菜",
    "bg": "#e9e6ce",
    "ink": "#103b29",
    "header": "#073e29",
    "light": "#fff6dc",
    "accent": "#d6b355",
    "price": "#075338",
    "priceText": "#fff8df",
    "footer": "#073e29"
  },
  "vivid": {
    "label": "红黄醒目 · 彩色蔬菜",
    "bg": "#fff5dc",
    "ink": "#143c24",
    "header": "#07532b",
    "light": "#fff4d2",
    "accent": "#f5c400",
    "price": "#c81719",
    "priceText": "#fff2a0",
    "footer": "#07532b"
  },
  "cute": {
    "label": "清新卡通 · 彩色蔬菜",
    "bg": "#e5f3cc",
    "ink": "#184426",
    "header": "#cceaa9",
    "light": "#e7f5c6",
    "accent": "#78b63d",
    "price": "#d8efa8",
    "priceText": "#173e24",
    "footer": "#186139"
  }
};
function vegetableKind(value){
 const n=String(value||'').trim().toUpperCase();
 if(/^CILI|^LADA SOLOK/.test(n))return /HIJAU/.test(n)?'green-chili':'chili';
 if(/^KACANG BENDI/.test(n))return 'okra';
 if(/^KACANG PANJANG/.test(n))return 'longbean';
 if(/^TIMUN/.test(n))return 'cucumber';
 if(/^BAYAM/.test(n))return 'amaranth';
 if(/^TOMATO/.test(n))return 'tomato';
 if(/^TERUNG/.test(n))return 'eggplant';
 if(/^LOBAK MERAH/.test(n))return 'carrot';
 if(/^KUBIS BULAT|^SALAD BULAT/.test(n))return 'cabbage';
 if(/^BROKOLI/.test(n))return 'broccoli';
 if(/^SAWI|^KAILAN|^KANGKUNG|^SALAD|^POH CHOY|^TONG HO/.test(n))return 'leafy';
 return 'generic';
}

function posterIcon(c,kind,x,y,size,mono){
 c.save();c.translate(x,y);c.scale(size/100,size/100);
 const green=mono?'#176a3c':'#4e922f',dark='#226235',lime=mono?'#176a3c':'#9cc94c',red=mono?'#176a3c':'#d92c29',purple=mono?'#176a3c':'#813a87';
 const p=(d,fill,stroke=null,width=2)=>{const shape=new Path2D(d);if(fill){c.fillStyle=fill;c.fill(shape);}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.lineCap='round';c.lineJoin='round';c.stroke(shape);}};
 const oval=(cx,cy,rx,ry,fill)=>{c.beginPath();c.ellipse(cx,cy,rx,ry,0,0,Math.PI*2);c.fillStyle=fill;c.fill();};
 const vein=mono?'#e4f4e4':'#c3e593';
 if(kind==='chili'||kind==='green-chili'){
  const f=kind==='chili'?red:green;
  p('M72 21 C48 14 48 48 17 61 Q2 66 8 70 C47 81 77 54 80 30Z',f,dark);
  p('M87 39 C65 27 61 61 34 77 Q19 85 22 88 C60 97 92 71 94 49Z',f,dark);
  p('M73 24 Q90 12 79 5 M87 43 Q99 30 92 25',null,dark,5);
  p('M17 67 Q48 65 66 38 M33 84 Q65 79 82 55',null,mono?vein:'#ffad83',3);
 }else if(kind==='okra'){
  p('M11 76 L31 33 67 9 77 18 58 53 20 85Z',green,dark);
  p('M20 77 L69 18 M16 73 L50 35',null,vein,3);
  p('M39 80 L52 45 83 26 91 38 74 68 47 87Z',lime,dark);
  p('M47 80 L84 36',null,vein,3);
  p('M77 65 L91 70 96 84 85 95 70 91 64 77Z',green,dark);
  oval(80,80,10,10,'#e6f1bd');for(let i=0;i<5;i++){const a=i*Math.PI*2/5;oval(80+5*Math.cos(a),80+5*Math.sin(a),2,2,dark);}
 }else if(kind==='longbean'){
  for(let i=0;i<3;i++){const d='M'+(14+i*9)+' '+(77+i*5)+' C'+(22+i*7)+' '+(27+i*6)+' 70 88 '+(77+i*6)+' '+(14+i*6);p(d,null,dark,9);p(d,null,green,6);}
 }else if(kind==='cucumber'){
  c.save();c.translate(41,43);c.rotate(-.68);oval(0,0,40,19,dark);oval(-1,-3,34,13,green);for(let i=-25;i<=25;i+=12)oval(i,-5,2,2,lime);c.restore();
  oval(73,74,20,20,dark);oval(73,74,16,16,'#d8efa6');for(let i=0;i<6;i++){const a=i*Math.PI/3;oval(73+8*Math.cos(a),74+8*Math.sin(a),2,3,green);}
 }else if(kind==='amaranth'||kind==='leafy'||kind==='generic'){
  const stem=kind==='amaranth'&&!mono?'#a04a68':dark;
  p('M46 88 Q45 46 32 31 M46 88 Q48 49 60 19 M46 88 Q64 58 79 39',null,stem,5);
  p('M35 49 Q6 44 15 17 Q37 13 42 39Z',green,dark);
  p('M47 44 Q39 10 64 7 Q82 33 47 57Z',lime,dark);
  p('M53 63 Q68 29 90 38 Q94 63 53 67Z',green,dark);
  p('M23 27 L37 45 M60 19 L50 44 M79 46 L59 61',null,vein,2.5);
 }else if(kind==='tomato'){
  oval(50,58,36,31,red);p('M50 31 L36 17 50 22 62 11 61 27 78 33 56 36 49 45 45 34 29 34Z',green,dark);
  oval(34,47,9,5,mono?vein:'#ff9183');
 }else if(kind==='eggplant'){
  p('M69 19 Q85 32 62 65 Q37 99 17 78 Q0 58 30 42 Q53 29 57 18Z',purple,dark);
  p('M57 18 L63 8 68 15 81 20 68 29 59 26 51 35 49 23Z',green,dark);
 }else if(kind==='carrot'){
  p('M37 30 Q56 17 76 39 Q69 60 19 91 Q16 60 37 30Z',mono?green:'#e98635',dark);
  p('M55 32 Q40 10 51 8 L61 28 68 3 74 9 68 34 87 17 92 23 74 40',green,dark);
  p('M33 56 L45 61 M45 43 L57 48',null,vein,3);
 }else if(kind==='cabbage'){
  oval(50,51,40,37,green);oval(49,49,30,30,lime);
  p('M50 87 Q20 63 28 34 M50 87 Q82 63 72 34 M50 86 Q47 58 50 25',null,dark,3);
 }else if(kind==='broccoli'){
  p('M40 83 L42 43 57 43 63 84Z',lime,dark);
  for(const [cx,cy,r] of [[26,37,18],[48,24,22],[73,37,18],[48,47,23]])oval(cx,cy,r,r,green);
 }
 c.restore();
}

function themedPoster(canvas,s){
 // Start with the audited original renderer, including its locally loaded exact brand logo.
 drawPremiumPoster(canvas,s,{stateName,unitLabel,money,translateVegetableZH,levelLabels:LEVEL_LABELS});
 const t=THEMES[s.template]||THEMES.classic;
 if(!s.template||s.template==='classic'||t===THEMES.classic)return;
 const c=canvas.getContext('2d'),zh=s.lang==='zh',mono=s.template==='minimal',gold=s.template==='gold',vivid=s.template==='vivid',cute=s.template==='cute';
 const logo=document.createElement('canvas');logo.width=78;logo.height=78;logo.getContext('2d').drawImage(canvas,47,24,78,78,0,0,78,78);
 const farm=document.createElement('canvas');farm.width=330;farm.height=190;farm.getContext('2d').drawImage(canvas,750,0,330,190,0,0,330,190);
 const fill=(x,y,w,h,r,col)=>roundRect(c,x,y,w,h,r,col);
 const write=(str,x,y,w,size,color=t.ink,align='left',weight=700,min=13)=>{
  c.textAlign=align;c.textBaseline='alphabetic';c.fillStyle=color;
  let n=size;const font='px Arial, "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  c.font=weight+' '+n+font;while(n>min&&c.measureText(str).width>w)c.font=weight+' '+(--n)+font;
  c.fillText(str,x,y,w);
 };
 const showLogo=(x,y,d)=>{c.save();c.beginPath();c.arc(x+d/2,y+d/2,d/2,0,Math.PI*2);c.clip();c.drawImage(logo,x,y,d,d);c.restore();};
 c.fillStyle=t.bg;c.fillRect(0,0,1080,1350);
 const headText=mono||cute?t.ink:'#fffbee';
 c.fillStyle=t.header;c.fillRect(0,0,1080,310);
 c.save();c.beginPath();c.moveTo(815,0);c.lineTo(1080,0);c.lineTo(1080,205);c.quadraticCurveTo(890,225,735,178);c.quadraticCurveTo(735,72,815,0);c.clip();c.drawImage(farm,735,0,345,205);c.restore();
 showLogo(45,23,82);
 write('SKY AGRO · 天順農業',145,57,595,37,headText);
 write(zh?'农业用品 · 肥料 · 种子':'PERTANIAN · BAJA · BENIH',145,91,575,24,headText,'left',500);
 if(vivid){fill(38,113,715,95,16,'#c81719');}
 else if(cute){fill(38,112,710,96,34,'#f7ffe8');}
 write(zh?'蔬菜市场价格':'HARGA PASARAN SAYUR',52,187,685,zh?72:55,vivid?'#fff4a4':gold?'#ffe4a0':headText,'left',800,25);
 const pills=[[40,220,stateName(s.state,s.lang).toUpperCase()],[268,408,LEVEL_LABELS[s.level][zh?1:0]+' | RM'],[704,336,s.date.split('-').reverse().join('/')]];
 for(let i=0;i<pills.length;i++){const [x,w,label]=pills[i];fill(x,232,w,56,28,i===0?t.accent:'#fffef5');write(label,x+w/2,268,w-22,30,i===0&&mono?'#ffffff':t.ink,'center',700,15);}
 c.fillStyle=t.accent;c.fillRect(0,306,1080,5);
 fill(32,326,1016,808,26,gold?'#fff9e8':mono?'#ffffff':cute?'#fcfff1':'#fffdf5');
 fill(49,347,10,67,5,t.accent);
 write(zh?'真实 FAMA 报价区间':'JULAT HARGA REKOD FAMA',76,377,930,38);
 write(zh?'同品种 / 等级 / 单位，按州内记录最低至最高价':'Minimum – maksimum mengikut negeri, gred & unit',76,410,930,23,'#4d5d49','left',400);
 if(!s.items.length){
  write(zh?'本日没有对应报价':'Tiada rekod harga bagi pilihan ini',540,650,930,37,t.ink,'center');
  write(zh?'不使用旧日期或估算价格':'Tiada harga dianggarkan / tarikh lama',540,699,930,24,t.ink,'center',400);
 }
 const n=s.items.length,single=n<=9,perCol=single?n:Math.ceil(n/2);
 const rowH=Math.min(126,Math.floor(690/Math.max(1,perCol))-7);
 s.items.forEach((item,i)=>{
  const col=single?0:Math.floor(i/perCol),row=single?i:i%perCol;
  const w=single?984:484,x=48+col*500,y=432+row*(rowH+7);
  c.save();c.shadowColor='#103b291e';c.shadowBlur=6;c.shadowOffsetY=3;fill(x,y,w,rowH,cute?23:13,'#ffffff');c.restore();
  const iconSize=Math.min(rowH-12,single?100:62);
  fill(x+7,y+6,iconSize+8,rowH-12,11,t.light);
  posterIcon(c,vegetableKind(item.varieti),x+11,y+(rowH-iconSize)/2,iconSize,mono);
  const title=zh?translateVegetableZH(item.varieti):item.varieti;
  if(!title)throw new Error('找不到蔬菜中文名称：'+item.varieti);
  const grade=(item.gred&&item.gred!=='F.A.Q'?item.gred+' · ':'')+unitLabel(item.unit,s.lang);
  const price='RM '+money(item.min)+(item.min!==item.max?' – '+money(item.max):'');
  const tx=x+iconSize+24,pw=single?330:210,px=x+w-pw-10;
  if(single){
   const middle=y+rowH/2;
   write(title,tx,middle-2,px-tx-12,zh?34:29,t.ink,'left',700,13);
   write(grade,tx,middle+26,px-tx-12,22,'#4d5d49','left',400,11);
   fill(px,y+(rowH-50)/2,pw,50,20,t.price);
   write(price,px+pw/2,middle+12,pw-16,32,t.priceText,'center',800,15);
  }else{
   write(title,tx,y+25,x+w-tx-10,zh?25:22,t.ink,'left',700,12);
   write(grade,tx,y+52,px-tx-5,17,'#4d5d49','left',400,10);
   fill(px,y+30,pw,33,13,t.price);
   write(price,px+pw/2,y+54,pw-12,23,t.priceText,'center',800,12);
  }
 });
 fill(28,1146,1024,172,25,t.footer);
 showLogo(48,1181,85);
 write(zh?'你当地的价格是多少？欢迎留言！':'Harga di kawasan anda macam mana? Komen di bawah!',151,1187,875,zh?32:28,'#fffef5');
 write(zh?'来源：FAMA AMI · 仅供参考，非本店售价':'Sumber: FAMA AMI · Rujukan sahaja, bukan harga kedai',151,1220,850,20,'#edf5e7','left',400);
 write(zh?'不同地区、等级、日期和单位会影响报价':'Harga berbeza ikut lokasi, gred, tarikh & unit',151,1248,850,20,'#edf5e7','left',400);
 write('SKY AGRO · Batu Gajah Perdana, Perak',151,1280,730,23,'#f6e38f');
 write((s.page+1)+' / '+s.pages,1026,1280,100,25,'#f6e38f','right');
}

function installTemplatePicker(){
 const wrap=document.querySelector('#sky-fb-post-export .sky-fb-preview-wrap');
 if(!wrap)throw new Error('找不到海报预览区域');
 const panel=document.createElement('div');
 panel.style.cssText='margin-top:12px;padding:10px;background:#fff;border:1px solid #cddfd1;border-radius:10px;display:grid;gap:6px';
 const label=document.createElement('label');label.htmlFor='fb-post-template';label.textContent='海报设计模板 / Poster style';label.style.cssText='font-size:12px;color:#234a35;font-weight:750';
 const select=document.createElement('select');select.id='fb-post-template';select.style.cssText='width:100%;min-width:0;height:40px;border:1px solid #cddfd1;border-radius:8px;color:#224a37;background:#fff;padding:0 8px;font-size:12px';
 for(const [key,theme] of Object.entries(THEMES))select.add(new Option(theme.label,key));
 try{const saved=localStorage.getItem('sky-agro-fb-template');if(Object.hasOwn(THEMES,saved))select.value=saved;}catch{}
 const hint=document.createElement('small');hint.textContent='切换模板即更新预览；PNG / ZIP 同步使用所选风格。';hint.style.cssText='font-size:10px;color:#607664;line-height:1.5';
 panel.append(label,select,hint);wrap.append(panel);
 select.addEventListener('change',()=>{
  try{localStorage.setItem('sky-agro-fb-template',select.value);}catch{}
  if(previewData&&!busy){previewData.v.template=select.value;for(const spec of previewData.gallery)spec.template=select.value;renderPreviewSelection();setStatus('已切换模板：'+THEMES[select.value].label+' · '+galleryLabel(selectedSpec()));}
  else if(!busy)preview();
 });
}
function drawPoster(canvas,spec) { themedPoster(canvas,spec); }
function auditCSV(groupsByLevel,states,options) {
  const esc=value=>{
    let t=String(value??'');
    if(/^[=+@-]/.test(t))t="'"+t;
    return '"'+t.replaceAll('"','""')+'"';
  };
  const rows=[['Survey date','State','Price level','Variety (FAMA)','Grade','Unit','Min (RM)','Max (RM)','Observations','Distinct source markets']];
  for(const level of options.levels) {
    const groups=groupsByLevel.get(level);
    for(const state of states)for(const item of pickProducts(groups,state,options.mode))
      rows.push([options.date,state,level,item.varieti,item.gred,item.unit,
        money(item.min),money(item.max),item.count,item.markets.size]);
  }
  return new TextEncoder().encode('\uFEFF'+rows.map(r=>r.map(esc).join(',')).join('\r\n')+'\r\n');
}
function createCaption({date,state,level,lang,items}) {
  const loc=stateName(state,lang),dateDisplay=date.split('-').reverse().join('/');
  if(lang==='zh')return '🌱 SKY AGRO｜'+loc+'蔬菜价格\n📅 '+dateDisplay+' · '+LEVEL_LABELS[level][1]+
    '\n\n'+(items.length?'本图根据 FAMA 当日真实记录整理，显示各品种同等级及单位的最低—最高报价。':'当日此地区／价格层级没有符合条件的蔬菜报价。')+
    '\n\n你当地卖什么价？欢迎留言交流！\n\n数据来源：FAMA AMI。价格随地区、等级、日期、单位而不同，并非 SKY AGRO 店内售价。\n#SkyAgro #农业价格 #马来西亚农民';
  return '🌱 SKY AGRO | HARGA SAYUR '+loc.toUpperCase()+'\n📅 '+dateDisplay+' · '+LEVEL_LABELS[level][0]+
    '\n\n'+(items.length?'Julat harga minimum–maksimum daripada rekod FAMA sebenar mengikut produk, gred dan unit.':'Tiada rekod harga sayur bagi negeri dan peringkat terpilih pada tarikh ini.')+
    '\n\nKawasan korang harga macam mana? Jom komen! 👇\n\nSumber: FAMA AMI. Harga ikut lokasi, gred, tarikh & unit. Bukan harga jualan SKY AGRO.\n#SkyAgro #HargaSayur #HargaPasaran #PetaniMalaysia';
}
async function posterBytes(spec) {
  const canvas=document.createElement('canvas');
  drawPoster(canvas,spec);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(Error('PNG 生成失败')),'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}
function saveBlob(blob,filename) {
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function u16(d,o,v){d.setUint16(o,v,true);}
function u32(d,o,v){d.setUint32(o,v>>>0,true);}
function crc32(bytes) {
  let crc=0xffffffff;
  for(const b of bytes){crc^=b;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  return (crc^0xffffffff)>>>0;
}
function zip(files) {
  const encoder=new TextEncoder(),localParts=[],centralParts=[];
  let offset=0;
  for(const f of files){
    const name=encoder.encode(f.name),data=f.data,checksum=crc32(data);
    const head=new Uint8Array(30+name.length),h=new DataView(head.buffer);
    u32(h,0,0x04034b50);u16(h,4,20);u16(h,6,0x0800);u16(h,8,0);
    u32(h,14,checksum);u32(h,18,data.length);u32(h,22,data.length);
    u16(h,26,name.length);head.set(name,30);
    localParts.push(head,data);
    const entry=new Uint8Array(46+name.length),c=new DataView(entry.buffer);
    u32(c,0,0x02014b50);u16(c,4,20);u16(c,6,20);u16(c,8,0x0800);
    u32(c,16,checksum);u32(c,20,data.length);u32(c,24,data.length);
    u16(c,28,name.length);u32(c,42,offset);entry.set(name,46);
    centralParts.push(entry);offset+=head.length+data.length;
  }
  const centralSize=centralParts.reduce((n,p)=>n+p.length,0),tail=new Uint8Array(22),e=new DataView(tail.buffer);
  u32(e,0,0x06054b50);u16(e,8,files.length);u16(e,10,files.length);
  u32(e,12,centralSize);u32(e,16,offset);
  return new Blob([...localParts,...centralParts,tail],{type:'application/zip'});
}
async function dataForForm() {
  await loadPosterAssets();
  const v=values();
  if(!v.levels.length)throw Error('请至少勾选一个价格层级（L / B / R）');
  await getArchive();
  const rows=await getDate(v.date);
  const groupsByLevel=new Map(v.levels.map(level=>[level,buildGroups(rows,v.date,level)]));
  return {v,groupsByLevel};
}
// Gallery descriptors only: draw canvases on demand to keep multi-level preview responsive.
function buildPreviewGallery(v,groupsByLevel) {
  const states=v.state==='ALL'?STATES.map(s=>s[0]):[v.state];
  const languages=v.language==='both'?['bm','zh']:[v.language];
  const gallery=[];
  for(const level of v.levels) {
    const groups=groupsByLevel.get(level);
    requireChineseTranslations(groups,states,v.mode,languages);
    for(const state of states) {
      const allItems=pickProducts(groups,state,v.mode),pages=paginate(allItems);
      for(const lang of languages)for(let page=0;page<pages.length;page++)
        gallery.push({date:v.date,state,level,lang,items:pages[page],allItems,
          page,pages:pages.length,mode:v.mode,template:v.template});
    }
  }
  return gallery;
}
function selectedSpec() {
  return previewData?.gallery?.[previewIndex]||null;
}
function galleryLabel(spec) {
  if(!spec)return '等待预览…';
  return stateName(spec.state,'zh')+' · '+LEVEL_LABELS[spec.level][1]+
    ' · '+(spec.lang==='bm'?'BM':'中文')+
    ' · 第 '+(spec.page+1)+' / '+spec.pages+' 页';
}
function updateGalleryControls() {
  const count=previewData?.gallery?.length||0,canUse=!busy&&count>0;
  $('fb-post-expand').disabled=!canUse;
  for(const id of ['fb-post-prev','fb-lightbox-prev'])$(id).disabled=!canUse||previewIndex<=0;
  for(const id of ['fb-post-next','fb-lightbox-next'])$(id).disabled=!canUse||previewIndex>=count-1;
}
function renderPreviewSelection() {
  const spec=selectedSpec();
  if(!spec)return;
  drawPoster($('fb-post-canvas'),spec);
  if($('fb-preview-dialog').open)drawPoster($('fb-lightbox-canvas'),spec);
  previewData.state=spec.state;
  previewData.items=spec.allItems;
  $('fb-post-page-label').textContent=(previewIndex+1)+' / '+previewData.gallery.length;
  $('fb-lightbox-count').textContent=(previewIndex+1)+' / '+previewData.gallery.length;
  $('fb-lightbox-subtitle').textContent=galleryLabel(spec);
  updateGalleryControls();
}
function changePreview(step) {
  if(busy||!previewData)return;
  const next=previewIndex+step;
  if(next<0||next>=previewData.gallery.length)return;
  previewIndex=next;
  renderPreviewSelection();
}
function openPreviewDialog() {
  if(busy||!selectedSpec())return;
  const dialog=$('fb-preview-dialog');
  if(!dialog.open)dialog.showModal();
  drawPoster($('fb-lightbox-canvas'),selectedSpec());
  $('fb-lightbox-close').focus();
}
async function preview() {
  if(busy)return;
  setBusy(true);
  try {
    setStatus('正在读取并验证所选日期 FAMA CSV…');
    const {v,groupsByLevel}=await dataForForm();
    const gallery=buildPreviewGallery(v,groupsByLevel);
    if(!gallery.length)throw Error('没有可预览的州属或语言');
    previewData={v,gallery,state:null,items:null};
    previewIndex=v.state==='ALL'?Math.max(0,gallery.findIndex(x=>x.state==='PERAK'&&x.lang===(v.language==='zh'?'zh':'bm'))):0;
    renderPreviewSelection();
    setStatus('已载入 '+gallery.length+' 张预览 · 当前 '+galleryLabel(selectedSpec())+
      '。点击图片放大，使用左右箭头切换地区、语言及分页；所有报价来自当天 CSV。');
  }catch(error){
    previewData=null;previewIndex=0;
    $('fb-post-page-label').textContent='预览不可用';
    $('fb-lightbox-count').textContent='0 / 0';
    if($('fb-preview-dialog').open)$('fb-preview-dialog').close();
    setStatus('预览失败：'+error.message,true);
  }
  finally{setBusy(false);}
}
async function generate(single) {
  if(busy)return;
  setBusy(true);
  try{
    setStatus('正在验证全部原始 CSV 报价与所选价格层级…');
    const {v,groupsByLevel}=await dataForForm();
    const states=single
      ? [v.state==='ALL'?(previewData?.state||'PERAK'):v.state]
      : (v.state==='ALL'?STATES.map(s=>s[0]):[v.state]);
    const langs=v.language==='both'?['bm','zh']:[v.language];
    // Check all requested translations before saving any files.
    for(const level of v.levels)requireChineseTranslations(groupsByLevel.get(level),states,v.mode,langs);
    const files=[];
    let completed=0;
    const total=states.length*v.levels.length;
    for(const level of v.levels) {
      const groups=groupsByLevel.get(level);
      const levelDir=({Ladang:'L_Ladang',Borong:'B_Borong',Runcit:'R_Runcit'})[level];
      for(const state of states) {
        const items=pickProducts(groups,state,v.mode),pages=paginate(items);
        for(const lang of langs)for(let page=0;page<pages.length;page++){
          const basename=state.replaceAll(/[^a-zA-Z0-9]+/g,'_')+'_'+lang.toUpperCase()+
            (pages.length>1?'_P'+(page+1):'')+(v.template==='classic'?'':'_'+v.template)+'.png';
          files.push({name:levelDir+'/'+basename,
            data:await posterBytes({date:v.date,state,level,lang,items:pages[page],
              page,pages:pages.length,mode:v.mode,template:v.template})});
        }
        completed++;
        setStatus('正在批量生成：'+completed+' / '+total+' 组；已完成 '+files.length+' 张 PNG…');
        await new Promise(resolve=>setTimeout(resolve,0));
      }
    }
    files.push({name:'FAMA_PRICE_AUDIT_'+v.date+'.csv',data:auditCSV(groupsByLevel,states,v)});
    const pictures=files.filter(f=>f.name.endsWith('.png'));
    const levelCode=v.levels.map(level=>level[0].toUpperCase()).join('');
    if(single && pictures.length===1){
      const picture=pictures[0],baseName=picture.name.split('/').at(-1);
      saveBlob(new Blob([picture.data],{type:'image/png'}),
        'SKY_AGRO_'+v.date+'_'+levelCode+'_'+baseName);
    }else{
      saveBlob(zip(files),'SKY_AGRO_FAMA_FB_'+v.date+'_'+levelCode+'_'+v.language+(v.template==='classic'?'':'_'+v.template)+'.zip');
    }
    setStatus('已完成 '+pictures.length+' 张图片（'+states.length+' 个地区 × '+v.levels.length+
      ' 个价格层级）；'+(single&&pictures.length===1?'已下载 PNG':'已打包一个 ZIP')+'。请检查浏览器下载。');
  }catch(error){setStatus('导出失败：'+error.message,true);}
  finally{setBusy(false);}
}
async function copyCaption() {
  if(busy)return;
  try{
    let d=previewData;
    const v=values();
    if(!d || JSON.stringify(d.v)!==JSON.stringify(v)) {
      await preview();d=previewData;
    }
    if(!d)throw Error('请先生成有效预览');
    const spec=selectedSpec();
    if(!spec)throw Error('没有选中的海报');
    const languages=v.language==='both'?['bm','zh']:[v.language];
    const result=languages.map(lang=>createCaption({
      date:spec.date,state:spec.state,level:spec.level,lang,items:spec.allItems
    })).join('\n\n--------------------\n\n');
    await navigator.clipboard.writeText(result);
    setStatus('已复制当前预览 '+LEVEL_LABELS[spec.level][1]+' 的'+
      (languages.length===2?'马来文及中文':languages[0]==='zh'?'中文':'马来文')+' Facebook 文案。');
  }catch(error){setStatus('复制失败：'+error.message,true);}
}
async function init() {
  const container=$('sky-fb-post-export');if(!container)return;
  installTemplatePicker();
  const state=$('fb-post-state');
  for(const [key,bm,zh] of STATES)state.add(new Option(bm+' / '+zh,key));
  try{
    const m=await getArchive(), select=$('fb-post-date');
    for(const date of [...m.archive_dates].reverse())select.add(new Option(date,date));
    select.value=m.window?.max&&m.archive_dates.includes(m.window.max)?m.window.max:m.archive_dates.at(-1);
    const refresh=()=>{previewData=null;previewIndex=0;preview();};
    for(const id of ['fb-post-date','fb-post-state','fb-post-language','fb-post-mode'])
      $(id).addEventListener('change',refresh);
    for(const checkbox of document.querySelectorAll('.fb-post-level-check'))
      checkbox.addEventListener('change',refresh);
    $('fb-post-expand').addEventListener('click',openPreviewDialog);
    $('fb-post-prev').addEventListener('click',()=>changePreview(-1));
    $('fb-post-next').addEventListener('click',()=>changePreview(1));
    $('fb-lightbox-prev').addEventListener('click',()=>changePreview(-1));
    $('fb-lightbox-next').addEventListener('click',()=>changePreview(1));
    $('fb-lightbox-close').addEventListener('click',()=>$('fb-preview-dialog').close());
    $('fb-preview-dialog').addEventListener('click',event=>{
      if(event.target===$('fb-preview-dialog'))$('fb-preview-dialog').close();
    });
    document.addEventListener('keydown',event=>{
      if(!$('fb-preview-dialog').open)return;
      if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
        event.preventDefault();
        changePreview(event.key==='ArrowLeft'?-1:1);
      }
    });
    $('fb-post-preview').addEventListener('click',preview);
    $('fb-post-single').addEventListener('click',()=>generate(true));
    $('fb-post-zip').addEventListener('click',()=>generate(false));
    $('fb-post-copy').addEventListener('click',copyCaption);
    await preview();
  }catch(error){setStatus('初始化失败：'+error.message,true);}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
else init();
