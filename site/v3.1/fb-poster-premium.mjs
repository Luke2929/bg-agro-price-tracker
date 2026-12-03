// Deterministic SKY AGRO poster renderer. No data fetching or price calculation.
import {logoURL,farmURL} from './fb-poster-assets.mjs';
const W=1080,H=1350;
const FONT='Arial, "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const assets={logo:null,farm:null};
let pending;
function loadImage(url){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('海报素材加载失败'));img.src=url;});}
export function loadPosterAssets(){
  if(!pending)pending=Promise.all([loadImage(logoURL),loadImage(farmURL),document.fonts?.ready]).then(([logo,farm])=>{assets.logo=logo;assets.farm=farm;}).catch(e=>{pending=null;throw e;});
  return pending;
}
function gradient(c,x1,y1,x2,y2,stops){const g=c.createLinearGradient(x1,y1,x2,y2);stops.forEach(([p,v])=>g.addColorStop(p,v));return g;}
function rr(c,x,y,w,h,r,fill){c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();}
function type(c,s,x,y,w,size,{color='#103b29',weight=700,align='left',min=15}={}){
  c.textAlign=align;c.fillStyle=color;c.textBaseline='alphabetic';
  let n=size;c.font=weight+' '+n+'px '+FONT;
  while(n>min&&c.measureText(s).width>w){n--;c.font=weight+' '+n+'px '+FONT;}
  c.fillText(s,x,y,w);
}
function leaf(c,x,y,w,h,angle){c.save();c.translate(x,y);c.rotate(angle);c.beginPath();c.moveTo(0,0);c.bezierCurveTo(w*.2,-h,w*.85,-h,w,0);c.bezierCurveTo(w*.65,h*.65,w*.15,h*.5,0,0);c.fillStyle=gradient(c,0,-h,w,h,[[0,'#76a747'],[1,'#124b31']]);c.fill();c.strokeStyle='#b8ce76';c.globalAlpha=.45;c.lineWidth=1.5;c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(w*.4,-h*.15,w,0);c.stroke();c.restore();}
function logo(c,x,y,d){c.save();c.beginPath();c.arc(x+d/2,y+d/2,d/2,0,Math.PI*2);c.clip();c.drawImage(assets.logo,x,y,d,d);c.restore();}
function header(c,s,zh,stateName,levelLabels){
  c.fillStyle=gradient(c,0,0,W,310,[[0,'#022e20'],[.58,'#075337'],[1,'#0e3c2a']]);c.fillRect(0,0,W,310);
  c.save();c.beginPath();c.moveTo(810,0);c.lineTo(W,0);c.lineTo(W,229);c.bezierCurveTo(980,218,780,230,660,195);c.bezierCurveTo(675,105,735,30,810,0);c.clip();
  c.drawImage(assets.farm,650,0,430,247);c.restore();
  c.fillStyle=gradient(c,0,0,880,0,[[0,'#032f22'],[.61,'#06432d'],[.82,'#06432d55'],[1,'#06432d00']]);c.fillRect(0,0,880,228);
  c.beginPath();c.moveTo(0,210);c.bezierCurveTo(295,110,460,260,685,206);c.bezierCurveTo(820,166,945,216,1080,232);c.lineTo(W,307);c.lineTo(0,307);c.closePath();c.fillStyle=gradient(c,0,180,0,310,[[0,'#216b3b'],[.55,'#07492f'],[1,'#043623']]);c.fill();
  c.beginPath();c.moveTo(0,218);c.bezierCurveTo(290,123,460,261,686,208);c.strokeStyle='#d6bf69';c.lineWidth=2;c.stroke();
  logo(c,47,24,78);c.strokeStyle='#f4e3b1';c.lineWidth=1.5;c.beginPath();c.moveTo(145,24);c.lineTo(145,99);c.stroke();
  type(c,'SKY AGRO · 天順農業',165,59,570,37,{color:'#fffdf2'});
  type(c,zh?'农业用品 · 肥料 · 种子':'PERTANIAN · BAJA · BENIH',165,90,540,22,{color:'#e1ebd8',weight:600});
  type(c,zh?'蔬菜市场价格':'HARGA PASARAN SAYUR',52,177,720,zh?73:56,{color:'#fff9df',min:30});
  const gold=gradient(c,48,231,220,285,[[0,'#fff2b3'],[.5,'#e7c66b'],[1,'#cda64b']]);
  rr(c,48,230,192,54,27,gold);type(c,stateName(s.state,s.lang).toUpperCase(),144,266,172,31,{align:'center',min:16});
  rr(c,255,230,430,54,27,'#fffbee');type(c,levelLabels[s.level][zh?1:0]+' | RM',470,266,400,30,{align:'center',min:18});
  rr(c,741,230,291,54,27,'#fffbee');type(c,s.date.split('-').reverse().join('/'),886,266,263,31,{align:'center'});
  c.fillStyle=gradient(c,0,300,W,300,[[0,'#ad8539'],[.5,'#fff1a2'],[1,'#bf9448']]);c.fillRect(0,301,W,8);
}
function footer(c,s,zh){
  rr(c,40,1140,1000,165,26,gradient(c,40,1140,1040,1305,[[0,'#18543a'],[.6,'#073d2c'],[1,'#032a20']]));
  c.save();c.beginPath();c.roundRect(40,1140,1000,165,26);c.clip();leaf(c,806,1292,173,48,-.45);leaf(c,873,1276,139,35,-.75);c.restore();
  logo(c,63,1170,79);c.strokeStyle='#dabb61';c.lineWidth=2;c.beginPath();c.moveTo(162,1160);c.lineTo(162,1285);c.stroke();
  type(c,zh?'你当地的价格是多少？欢迎留言！':'Harga di kawasan anda macam mana? Komen di bawah!',187,1184,808,zh?32:27,{color:'#fffdf2'});
  type(c,zh?'来源：FAMA AMI · 仅供参考，非本店售价':'Sumber: FAMA AMI · Rujukan sahaja, bukan harga kedai',187,1218,800,20,{color:'#e2ebdf',weight:400});
  type(c,zh?'不同地区、等级、日期和单位会影响报价':'Harga berbeza ikut lokasi, gred, tarikh & unit',187,1246,800,20,{color:'#e2ebdf',weight:400});
  type(c,'SKY AGRO · Batu Gajah Perdana, Perak',187,1278,650,22,{color:'#f2d77d'});
  type(c,(s.page+1)+' / '+s.pages,1008,1280,124,26,{color:'#f2d77d',align:'right'});
}
export function drawPremiumPoster(canvas,s,{stateName,unitLabel,money,translateVegetableZH,levelLabels}){
  if(!assets.logo||!assets.farm)throw new Error('海报素材尚未加载');
  if(s.items.length>18)throw new Error('海报每页最多 18 项');
  canvas.width=W;canvas.height=H;const c=canvas.getContext('2d');const zh=s.lang==='zh';
  c.fillStyle=gradient(c,0,310,W,H,[[0,'#fbf9ed'],[.5,'#f5f0e0'],[1,'#fffdf5']]);c.fillRect(0,0,W,H);
  header(c,s,zh,stateName,levelLabels);
  rr(c,48,333,10,66,5,gradient(c,0,333,0,399,[[0,'#00452b'],[1,'#78a34a']]));
  type(c,zh?'真实 FAMA 报价区间':'JULAT HARGA REKOD FAMA',79,362,950,37);
  type(c,zh?'同品种 / 等级 / 单位，按州内记录最低至最高价':'Minimum – maksimum mengikut negeri, gred & unit',79,397,950,23,{weight:400,color:'#4c5145'});
  if(!s.items.length){rr(c,40,425,1000,500,24,'#ffffff');type(c,zh?'本日没有对应报价':'Tiada rekod harga bagi pilihan ini',540,620,920,38,{align:'center'});type(c,zh?'不使用旧日期或估算价格':'Tiada harga dianggarkan / tarikh lama',540,670,920,27,{align:'center',weight:400});}
  const perCol=s.items.length<=9?s.items.length:Math.ceil(s.items.length/2);
  s.items.forEach((item,i)=>{
    const single=s.items.length<=9;const col=single?0:Math.floor(i/perCol),row=single?i:i%perCol;
    const w=single?1000:484,x=40+col*516,y=422+row*78;
    c.save();c.shadowColor='#7b6a3929';c.shadowBlur=7;c.shadowOffsetY=4;rr(c,x,y,w,70,15,'#fffefa');c.restore();
    rr(c,x+13,y+12,7,46,3,gradient(c,0,y,0,y+70,[[0,'#0d623b'],[1,'#a2bd55']]));
    const title=zh?translateVegetableZH(item.varieti):item.varieti;if(!title)throw new Error('找不到蔬菜中文名称：'+item.varieti);
    const grade=item.gred&&item.gred!=='F.A.Q'?item.gred+' · ':'';
    const price='RM '+money(item.min)+(item.min!==item.max?' – '+money(item.max):'');
    type(c,title,x+34,y+29,w-54,zh?27:23,{min:13});
    type(c,grade+unitLabel(item.unit,s.lang),x+34,y+56,single?420:170,19,{weight:400,color:'#414a3c',min:11});
    type(c,price,x+w-21,y+56,single?500:258,27,{align:'right',min:16});
  });
  footer(c,s,zh);
  c.beginPath();c.moveTo(0,1330);c.bezierCurveTo(220,1285,330,1372,590,1325);c.bezierCurveTo(785,1287,950,1345,1080,1310);c.lineTo(W,H);c.lineTo(0,H);c.closePath();c.fillStyle=gradient(c,0,1310,W,H,[[0,'#f0e2b4'],[.5,'#fff9e6'],[1,'#d4b568']]);c.fill();
}
