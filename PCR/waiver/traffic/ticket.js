/* Traffic Fines · RTA ticket image (v35)
   Same drawing as the fines workflow project (index.html → drawTicket / renderTicket):
   a replica of the RTA "Fines" search result for one ticket, drawn on a canvas.
   t = {no, plate, cat, code, when, src, fee, off, days, status}   opt = {emirate}  */
(function (root) {
"use strict";
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const FONT='"Segoe UI",Tahoma,Arial,sans-serif';
const hasArabic=s=>/[\u0600-\u06FF]/.test(s);
function rr(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
function wrap(ctx,text,maxW){
  const words=String(text).split(/\s+/).filter(Boolean),lines=[];let cur='';
  for(const w of words){
    const t=cur?cur+' '+w:w;
    if(cur&&ctx.measureText(t).width>maxW){lines.push(cur);cur=w}else cur=t;
  }
  if(cur)lines.push(cur);return lines.length?lines:[''];
}
function T(ctx,s,x,y,o={}){
  ctx.font=o.font||`13px ${FONT}`;ctx.fillStyle=o.color||'#222';
  ctx.textAlign=o.align||'left';ctx.textBaseline='middle';ctx.direction=o.dir||'ltr';
  ctx.fillText(s,x,y);
}
const B=`600 13px ${FONT}`,G='#7b7b7b';

// amount shown ON THE TICKET ONLY: Dubai Police / RTA (Parking Fines) amounts in the Excel include a AED 20 RTA fee, so it is taken off here.
// (t.fee itself is untouched, so invoices, e-mails and totals still use the Excel amount.)
function ticketShownFee(t){
  const n=norm(t.src);
  const dubai=n.includes('dubaipolice')||n.includes('rtaparkingfine');
  const v=parseFloat(String(t.fee).replace(/[,\s]/g,''));
  if(dubai&&!isNaN(v)&&v>=20){const r=v-20;return String(Math.round(r*100)/100)}
  return t.fee;
}
function drawTicket(ctx,t,opt){
  const W=1087,DIV=723;
  const title=`${t.cat||'Vehicle'}${t.code?', Code '+t.code:''}, ${t.plate}`;
  const fee=ticketShownFee(t);
  const pay=norm(t.status)==='yes';                       // red "Pay now" only for Ticket Status = Yes
  const V=`600 12.5px ${FONT}`;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,W,2000);

  // ---------- left: list row ----------
  ctx.font=B;
  const srcLines=wrap(ctx,t.src||'-',128).slice(0,3);
  ctx.font=V;const dtLines=wrap(ctx,t.when,134);
  const rowH=Math.max(72,50+srcLines.length*17,43+dtLines.length*17);
  ctx.strokeStyle='#8a8a8a';ctx.lineWidth=1;ctx.strokeRect(10.5,rowH/2-11.5,22,22);            // checkbox
  ctx.fillStyle='#fff';ctx.fillRect(11,rowH/2-11,21,21);ctx.strokeRect(10.5,rowH/2-11.5,22,22);
  wrap(ctx,title,118).slice(0,3).forEach((l,i)=>T(ctx,l,54,17+i*18,{font:B,color:'#111'}));
  const lab=(s,x,y)=>T(ctx,s,x,y,{font:`12px ${FONT}`,color:G});
  lab('Date and Time of',180,17);lab('Issuing The Fine',180,35);
  dtLines.forEach((l,i)=>T(ctx,l,180,52+i*17,{font:V,color:'#111'}));
  lab('Amount',317,17);T(ctx,'AED '+fee,317,35,{font:V,color:'#111'});
  lab('Source',391,17);srcLines.forEach((l,i)=>T(ctx,l,391,35+i*17,{font:V,color:'#111'}));
  lab('Black points',517,17);T(ctx,'-',517,35,{font:V,color:'#111'});
  ctx.strokeStyle='#555';ctx.lineWidth=1.3;ctx.beginPath();ctx.moveTo(705,30);ctx.lineTo(710,35);ctx.lineTo(705,40);ctx.stroke();
  // soft shadow under the row + pagination strip
  const sh=ctx.createLinearGradient(0,rowH,0,rowH+62);sh.addColorStop(0,'#ececf2');sh.addColorStop(.12,'#f8f8fb');sh.addColorStop(1,'#fff');
  ctx.fillStyle=sh;ctx.fillRect(0,rowH,DIV,62);
  ctx.fillStyle='#e4e4e8';ctx.fillRect(0,rowH,DIV,1);
  const py=rowH+15;
  const btn=(x,w,s)=>{ctx.fillStyle='#4a545f';ctx.fillRect(x,py,w,26);T(ctx,s,x+w/2,py+13,{font:`600 14px ${FONT}`,color:'#fff',align:'center'})};
  btn(15,63,'First');btn(84,63,'Previous');btn(572,63,'Next');btn(641,62,'Last');
  ctx.fillStyle='#1a1a8c';ctx.fillRect(348,py,23,26);T(ctx,'1',359.5,py+13,{font:`600 14px ${FONT}`,color:'#fff',align:'center'});

  // ---------- right: detail panel ----------
  const X0=740,XV=889,XR=1072;
  let y0=31;
  if(pay){
    ctx.fillStyle='#ee0000';ctx.fillRect(738,y0,334,35);
    T(ctx,'Pay now',905,y0+18,{font:`14px ${FONT}`,color:'#fff',align:'center'});
    y0+=49;
  }
  ctx.font=B;const tl=wrap(ctx,title,180).slice(0,3);
  const cardH=Math.max(65,24+tl.length*18);
  ctx.fillStyle='#f3f3f3';ctx.fillRect(738,y0,334,cardH);ctx.strokeStyle='#ddd';ctx.lineWidth=1;ctx.strokeRect(738.5,y0+.5,333,cardH-1);
  tl.forEach((l,i)=>T(ctx,l,747,y0+16+i*18,{font:B,color:'#111'}));
  // plate (Dubai style: emirate + code on top, number below)
  const px=940,py2=y0+13,pw=88,ph=44;
  rr(ctx,px,py2,pw,ph,3);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#111';ctx.lineWidth=1.2;ctx.stroke();
  if(opt.emirate)T(ctx,opt.emirate.toUpperCase(),px+8,py2+10,{font:`bold 8px ${FONT}`,color:'#111'});
  if(t.code)T(ctx,t.code,px+pw-9,py2+11,{font:`bold 13px ${FONT}`,color:'#111',align:'right'});
  let pf=21;ctx.font=`bold ${pf}px Arial,${FONT}`;
  while(ctx.measureText(t.plate).width>pw-14&&pf>10){pf--;ctx.font=`bold ${pf}px Arial,${FONT}`}
  T(ctx,t.plate,px+pw/2,py2+31,{font:ctx.font,color:'#111',align:'center'});

  let y=y0+cardH+21;
  const kv=(label,value)=>{
    T(ctx,label,X0,y,{color:G});
    ctx.font=B;const vl=wrap(ctx,value,XR-XV);
    vl.forEach((s,i)=>T(ctx,s,XV,y+i*18,{font:B,color:'#111'}));
    y+=Math.max(22.5,vl.length*18+4.5);
  };
  T(ctx,'Date and Time of Issuing',X0,y,{color:G});T(ctx,'The Fine:',X0,y+18,{color:G});
  ctx.font=B;const wl=wrap(ctx,t.when,XR-XV);wl.forEach((s,i)=>T(ctx,s,XV,y+i*18,{font:B,color:'#111'}));
  y+=Math.max(41,wl.length*18+4.5);
  kv('Location:','-');
  kv('Source:',t.src||'-');
  kv('Amount:','AED '+fee);
  kv('Payable Black Points:','-');
  kv('Online declaration:','NO');
  kv('Fine Number:',t.no);
  if(t.days)kv('Booking days:',t.days);
  T(ctx,'Details:',X0,y,{color:G});y+=22.5;
  // details text: Arabic part (RTL, right aligned) then English part
  const off=t.off||'-';const cut=off.lastIndexOf('/');
  let ar='',en=off;
  if(hasArabic(off)&&cut>0){ar=off.slice(0,cut).trim()+' /';en=off.slice(cut+1).trim()}
  else if(hasArabic(off)){ar=off;en=''}
  ctx.font=`600 13px ${FONT}`;
  if(ar){wrap(ctx,ar,XR-X0).forEach(l=>{T(ctx,l,XR,y,{font:`600 13px ${FONT}`,color:'#111',align:'right',dir:'rtl'});y+=18})}
  if(en){wrap(ctx,en,XR-X0).forEach(l=>{T(ctx,l,X0,y,{font:`600 13px ${FONT}`,color:'#111'});y+=18})}
  const H=Math.max(373,Math.ceil(y+14));
  ctx.fillStyle='#e4e4e8';ctx.fillRect(DIV,-60,1,H+120);                       // divider
  return {W,H};
}
function renderTicket(t,scale,opt){
  const probe=document.createElement('canvas');probe.width=1130;probe.height=2000;
  const {W,H}=drawTicket(probe.getContext('2d'),t,opt);
  // grey frame around the ticket with breathing room (extra space at the top and sides)
  const M=18,SP=16,TP=26,BP=18;                         // outer margin, side / top / bottom padding inside the frame
  const FW=W+2*SP,FH=H+TP+BP;                           // frame size
  const CW=FW+2*M,CH=FH+2*M;                            // whole image
  const cv=document.createElement('canvas');cv.width=Math.round(CW*scale);cv.height=Math.round(CH*scale);
  const ctx=cv.getContext('2d');ctx.setTransform(scale,0,0,scale,0,0);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,CW,CH);
  ctx.fillStyle='#fff';ctx.fillRect(M,M,FW,FH);
  ctx.save();ctx.beginPath();ctx.rect(M,M,FW,FH);ctx.clip();
  ctx.translate(M+SP,M+TP);
  drawTicket(ctx,t,opt);
  ctx.restore();
  ctx.strokeStyle='#b8b8b8';ctx.lineWidth=2;ctx.strokeRect(M+1,M+1,FW-2,FH-2);
  return cv;
}

root.TrTicket = { render: renderTicket, shownFee: ticketShownFee };
})(window);
