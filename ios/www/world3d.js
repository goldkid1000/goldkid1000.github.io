/* world3d.js - Nova's isometric 3D town for the phone World tab.
   Ported from the live nova-phone-app/index.html ("world town canvas",
   isometric town); drawing code unchanged. Lazy-loaded by index.html only
   the first time the user taps "3D view". Draws on its own canvas
   (#world3dCanvas) with the same /api/app world data and keys v2 uses:
   world.areas[id,label,color,center{x,y},radius,node_count,empty],
   world.nodes[id,title,area,kind,detail,source,modified,weight,x,y],
   world.links[source,target,bridge]. Tap a building -> v2 node sheet. */
(function(){
'use strict';
var host=window.__novaWorld3DHost;
if(!host||window.NovaWorld3D)return;
var $=function(id){return document.getElementById(id);};
var worldView={scale:1,ox:0,oy:0},worldSelected=null,worldHits=[],active=false;
function reduced(){return !!host.reduced();}
function worldData(){var w=host.data()||{};
  return {areas:w.areas||[],nodes:w.nodes||[],links:w.links||[],stats:w.stats||{}};}
function worldVisible(){return active&&host.tab()==='world'&&!document.hidden;}
function isoFit(W,H){
  /* fit the real district bounds (plus the river to the south)
     into the frame, headroom for roofs and sky */
  var areas=worldData().areas.filter(function(a){return a.center;});
  var loD=1e9,hiD=-1e9,loS=1e9,hiS=-1e9;
  if(!areas.length)areas=[{center:{x:500,y:500},radius:420}];
  function eat(x,y){var d=x-y,sm=x+y;
    loD=Math.min(loD,d);hiD=Math.max(hiD,d);
    loS=Math.min(loS,sm);hiS=Math.max(hiS,sm);}
  areas.forEach(function(a){var rad=(a.radius||110)*1.04;
    eat(a.center.x,a.center.y-rad);eat(a.center.x+rad,a.center.y);
    eat(a.center.x,a.center.y+rad);eat(a.center.x-rad,a.center.y);});
  eat(500,1055);eat(500,-30);
  var scale=Math.min(W/((hiD-loD)*.866+46),H/((hiS-loS)*.5+150));
  scale=Math.min(scale,.58);
  return{scale:scale,
    cx:W/2-(loD+hiD)/2*.866*scale,
    cy:H*.55-(loS+hiS)/2*.5*scale};}
function isoProject(x,y,W,H){
  var f=isoFit(W,H);
  return{x:f.cx+(x-y)*.866*f.scale*worldView.scale+worldView.ox,
         y:f.cy+(x+y)*.5*f.scale*worldView.scale+worldView.oy,
         s:f.scale*worldView.scale};}
function shade(hex,f){var m=/^#([0-9a-f]{6})$/i.exec(hex||'');
  if(!m)return hex;var n=parseInt(m[1],16);
  function c(v){return Math.max(0,Math.min(255,Math.round(v*f)));}
  return 'rgb('+c((n>>16)&255)+','+c((n>>8)&255)+','+c(n&255)+')';}
function poly(ctx,pts,fill,stroke,lw){
  ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);
  for(var i=1;i<pts.length;i++)ctx.lineTo(pts[i].x,pts[i].y);
  ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill();}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=lw||1;ctx.stroke();}}
function hash01(s,salt){var h=2166136261,str=String(s)+'|'+(salt||'');
  for(var i=0;i<str.length;i++){h^=str.charCodeAt(i);
    h=Math.imul(h,16777619);}
  return ((h>>>0)%10000)/10000;}
function hexRgb(hex){var m=/^#([0-9a-f]{6})$/i.exec(hex||'');
  if(!m)return[128,128,128];var n=parseInt(m[1],16);
  return[(n>>16)&255,(n>>8)&255,n&255];}
function mixHex(a,b,f){var A=hexRgb(a),B=hexRgb(b);
  function c(i){return Math.round(A[i]+(B[i]-A[i])*f);}
  return 'rgb('+c(0)+','+c(1)+','+c(2)+')';}
/* Day/night palette from the phone's local clock: night, dawn,
   day, dusk keyframes, smoothly mixed. night: 0 day .. 1 night. */
function townPalette(d){
  var stops=[
   [0,'#060a22','#1a2148','#16382a','#0e2a1e','#12345c',1],
   [5,'#0a1030','#2a3264','#1c4531','#123324','#1a4470',.92],
   [6.7,'#46609e','#f4a95e','#2f6240','#1f4c30','#2f6d8c',.5],
   [8.6,'#74b6ea','#d3eef8','#5cab60','#418c4e','#3f9ec6',0],
   [16.4,'#6db0e6','#ffe6ba','#57a35c','#3f874b','#3d99c2',0],
   [18.8,'#403d80','#ff8d5c','#2e5c3c','#1e4630','#2c5d84',.52],
   [20.4,'#0a1030','#252c58','#1a4030','#102e22','#163c66',.95],
   [24,'#060a22','#1a2148','#16382a','#0e2a1e','#12345c',1]];
  var h=d.getHours()+d.getMinutes()/60+d.getSeconds()/3600;
  var i=0;while(i<stops.length-2&&h>stops[i+1][0])i++;
  var a=stops[i],b=stops[i+1],
      f=Math.max(0,Math.min(1,(h-a[0])/(b[0]-a[0])));
  return{hour:h,night:a[6]+(b[6]-a[6])*f,
    skyTop:mixHex(a[1],b[1],f),skyBot:mixHex(a[2],b[2],f),
    grass:mixHex(a[3],b[3],f),grass2:mixHex(a[4],b[4],f),
    water:mixHex(a[5],b[5],f)};}
var worldAnimOn=false;
function worldAnimate(){
  if(worldAnimOn||reduced())return;worldAnimOn=true;
  var last=0;
  function step(t){
    if(!worldVisible()){
      worldAnimOn=false;return;}
    if(t-last>33){drawWorld(t);last=t;}
    requestAnimationFrame(step);}
  requestAnimationFrame(step);}
function drawWorld(now){
  var cv=$('world3dCanvas');if(!cv||!worldVisible())return;
  var wrap=$('worldWrap'),r=wrap.getBoundingClientRect();
  if(r.width<10)return;
  var dpr=Math.min(2,window.devicePixelRatio||1);
  if(cv.width!==Math.round(r.width*dpr)){
    cv.width=Math.round(r.width*dpr);
    cv.height=Math.round(r.height*dpr);}
  var ctx=cv.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
  var W=r.width,H=r.height,w=worldData();
  var tt=reduced()?9000:(now||9000);
  var date=new Date(),pal=townPalette(date),night=pal.night;
  var accent=getComputedStyle(document.body)
    .getPropertyValue('--accent').trim()||'#d4af37';
  function P(x,y){return isoProject(x,y,W,H);}
  var unit=isoFit(W,H).scale*worldView.scale;
  var k=unit*2.6; /* sprite scale: trees, people, cars, lamps */
  function dc(hex){ /* dim a colour toward night blue */
    return mixHex(hex,'#1a2244',night*.48);}
  function lerp(a,b,f){return a+(b-a)*f;}
  function rr(x,y,ww,hh,rad){ctx.beginPath();
    ctx.moveTo(x+rad,y);ctx.arcTo(x+ww,y,x+ww,y+hh,rad);
    ctx.arcTo(x+ww,y+hh,x,y+hh,rad);ctx.arcTo(x,y+hh,x,y,rad);
    ctx.arcTo(x,y,x+ww,y,rad);ctx.closePath();}
  ctx.clearRect(0,0,W,H);
  /* ---------- sky, sun/moon, stars, clouds, hills ---------- */
  var sky=ctx.createLinearGradient(0,0,0,H*.72);
  sky.addColorStop(0,pal.skyTop);sky.addColorStop(1,pal.skyBot);
  ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
  if(night>.25){ctx.fillStyle='#ffffff';
    for(var si=0;si<70;si++){var sx=(si*137.5)%W,sy=(si*83.3)%(H*.5);
      ctx.globalAlpha=night*(.25+.6*Math.abs(Math.sin(si*2.7+tt/2600)));
      ctx.fillRect(sx,sy,1.5,1.5);}
    ctx.globalAlpha=1;}
  var dayFrac=(pal.hour-6)/13;
  if(dayFrac>0&&dayFrac<1){ /* sun on its arc */
    var sunX=W*(.08+.84*dayFrac),
        sunY=H*.3-Math.sin(Math.PI*dayFrac)*H*.22;
    var glow=ctx.createRadialGradient(sunX,sunY,2,sunX,sunY,44);
    glow.addColorStop(0,'rgba(255,236,170,.95)');
    glow.addColorStop(.35,'rgba(255,205,110,.45)');
    glow.addColorStop(1,'rgba(255,205,110,0)');
    ctx.fillStyle=glow;ctx.beginPath();
    ctx.arc(sunX,sunY,44,0,6.283);ctx.fill();
    ctx.fillStyle='#fff3c4';ctx.beginPath();
    ctx.arc(sunX,sunY,11,0,6.283);ctx.fill();}
  if(night>.45){ /* moon */
    var mf=((pal.hour+24-19)%24)/11;
    var moonX=W*(.1+.8*Math.max(0,Math.min(1,mf))),
        moonY=H*.3-Math.sin(Math.PI*Math.max(0,Math.min(1,mf)))*H*.2;
    ctx.fillStyle='rgba(240,244,255,.95)';ctx.beginPath();
    ctx.arc(moonX,moonY,11,0,6.283);ctx.fill();
    ctx.fillStyle=pal.skyTop;ctx.beginPath();
    ctx.arc(moonX+5,moonY-3,9.5,0,6.283);ctx.fill();}
  /* clouds drifting (still under reduced() motion) */
  for(var ci=0;ci<5;ci++){
    var cx0=((ci*197+ (reduced()?0:tt/90*(1+ci*.22)))%(W+180))-90;
    var cy0=26+ci*30+(ci%2)*12,cs=.7+hash01(ci,'cloud')*.7;
    ctx.fillStyle=night>.6?'rgba(200,210,240,.14)'
      :'rgba(255,255,255,'+(.82-night*.4)+')';
    [[0,0,26],[22,3,19],[-22,4,18],[8,-7,17]].forEach(function(o){
      ctx.beginPath();
      ctx.ellipse(cx0+o[0]*cs+worldView.ox*.06,cy0+o[1]*cs,
        o[2]*cs,o[2]*.42*cs,0,0,6.283);ctx.fill();});}
  if(night<.5){ /* birds by day */
    ctx.strokeStyle='rgba(40,50,80,'+(.65-night)+')';
    ctx.lineWidth=1.4;
    for(var bi=0;bi<3;bi++){
      var bx=((tt/38+bi*130)%(W+80))-40,
          by=44+bi*22+Math.sin(tt/300+bi)*3,
          flap=Math.sin(tt/130+bi*2)*3;
      ctx.beginPath();
      ctx.moveTo(bx-6,by+flap);ctx.quadraticCurveTo(bx-2,by-3,bx,by);
      ctx.quadraticCurveTo(bx+2,by-3,bx+6,by+flap);ctx.stroke();}}
  /* hills behind the town, slight parallax with pan */
  function hills(baseY,amp,col,seed){
    ctx.fillStyle=col;ctx.beginPath();ctx.moveTo(-4,H);
    for(var x=-4;x<=W+8;x+=16){
      var y=baseY-Math.abs(Math.sin((x+worldView.ox*.14+seed)/130))*amp
        -Math.sin((x+seed)/47)*amp*.22;
      ctx.lineTo(x,y);}
    ctx.lineTo(W+4,H);ctx.closePath();ctx.fill();}
  hills(H*.36,H*.11,mixHex('#3d6b8a','#101a38',night*.7),300);
  hills(H*.42,H*.08,mixHex('#2f6b4a','#0d2a20',night*.7),60);
  /* ---------- town ground island ---------- */
  var island=[[90,20],[910,20],[990,110],[990,895],[905,1035],
              [105,1035],[20,895],[20,110]];
  var isl=island.map(function(p){return P(p[0],p[1]);});
  var depth=16*k+6;
  for(var ei=3;ei<7;ei++){ /* extruded cliff sides (south edges) */
    var e1=isl[ei],e2=isl[(ei+1)%8];
    poly(ctx,[e1,e2,{x:e2.x,y:e2.y+depth},{x:e1.x,y:e1.y+depth}],
      ei<5?mixHex('#5c4a38','#141c34',night*.6)
           :mixHex('#4a3b2e','#101830',night*.6));}
  var gg=ctx.createLinearGradient(0,isl[0].y,0,isl[5].y);
  gg.addColorStop(0,pal.grass);gg.addColorStop(1,pal.grass2);
  poly(ctx,isl,gg,'rgba(0,0,0,.25)',1);
  /* mowing stripes clipped to the island */
  ctx.save();ctx.beginPath();
  isl.forEach(function(p,i){if(i)ctx.lineTo(p.x,p.y);
    else ctx.moveTo(p.x,p.y);});
  ctx.closePath();ctx.clip();
  ctx.fillStyle='rgba(255,255,255,.045)';
  for(var mi=-8;mi<16;mi+=2){
    var m1=P(mi*90,-60),m2=P(mi*90+90,-60),
        m3=P(mi*90+90,1120),m4=P(mi*90,1120);
    poly(ctx,[m1,m2,m3,m4],'rgba(255,255,255,.045)');}
  ctx.restore();
  /* ---------- district plots / honest empty lots ---------- */
  var byId={},areaById={},countByArea={};
  w.nodes.forEach(function(n){byId[n.id]=n;
    countByArea[n.area]=(countByArea[n.area]||0)+1;});
  w.areas.forEach(function(a){areaById[a.id]=a;});
  var areas=w.areas.filter(function(a){return a.center;});
  function plotPts(a,rad){
    return[P(a.center.x,a.center.y-rad),P(a.center.x+rad,a.center.y),
           P(a.center.x,a.center.y+rad),P(a.center.x-rad,a.center.y)];}
  areas.slice().sort(function(a,b){
    return (a.center.x+a.center.y)-(b.center.x+b.center.y);})
  .forEach(function(a){
    var rad=(a.radius||110)*1.02,col=a.color||accent;
    var empty=!(countByArea[a.id]>0);
    var pts=plotPts(a,rad);
    if(empty){ /* vacant lot: dirt, fence, tufts, rocks */
      poly(ctx,pts,dc('#8a7355'),'rgba(0,0,0,.3)',1);
      poly(ctx,plotPts(a,rad*.72),dc('#7d9a58'));
      ctx.strokeStyle=dc('#6b4f33');ctx.lineWidth=Math.max(1,1.6*k);
      for(var fi=0;fi<4;fi++){
        var fp1=pts[fi],fp2=pts[(fi+1)%4];
        ctx.beginPath();
        ctx.moveTo(fp1.x,fp1.y-6*k);ctx.lineTo(fp2.x,fp2.y-6*k);
        ctx.stroke();
        for(var fj=0;fj<=6;fj++){
          var fx=lerp(fp1.x,fp2.x,fj/6),fy=lerp(fp1.y,fp2.y,fj/6);
          ctx.beginPath();ctx.moveTo(fx,fy);
          ctx.lineTo(fx,fy-8*k);ctx.stroke();}}
      for(var ti=0;ti<14;ti++){
        var ta=hash01(a.id,'tuft'+ti)*6.283,
            tr=rad*(.25+hash01(a.id,'tuftR'+ti)*.6);
        var tp=P(a.center.x+Math.cos(ta)*tr,
                 a.center.y+Math.sin(ta)*tr);
        ctx.strokeStyle=dc('#4e7d3a');ctx.lineWidth=1.2;
        ctx.beginPath();
        ctx.moveTo(tp.x-2,tp.y);ctx.lineTo(tp.x-3,tp.y-5*k);
        ctx.moveTo(tp.x,tp.y);ctx.lineTo(tp.x,tp.y-7*k);
        ctx.moveTo(tp.x+2,tp.y);ctx.lineTo(tp.x+3,tp.y-5*k);
        ctx.stroke();}
    }else{
      ctx.globalAlpha=.30;
      poly(ctx,pts,mixHex(col,'#2e6b3e',.45));
      ctx.globalAlpha=1;
      poly(ctx,plotPts(a,rad*.8),'rgba(255,255,255,.05)');
      ctx.strokeStyle=mixHex(col,'#ffffff',.15);
      ctx.globalAlpha=.5;ctx.lineWidth=1.4;
      ctx.setLineDash([5,5]);ctx.beginPath();
      pts.forEach(function(p,i){if(i)ctx.lineTo(p.x,p.y);
        else ctx.moveTo(p.x,p.y);});
      ctx.closePath();ctx.stroke();ctx.setLineDash([]);
      ctx.globalAlpha=1;
      /* park paths crossing the plot */
      ctx.strokeStyle=dc('#cbb98f');ctx.globalAlpha=.55;
      ctx.lineWidth=Math.max(2,7*unit*2);
      ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);
      ctx.lineTo(pts[2].x,pts[2].y);ctx.stroke();
      ctx.beginPath();ctx.moveTo(pts[3].x,pts[3].y);
      ctx.lineTo(pts[1].x,pts[1].y);ctx.stroke();
      ctx.globalAlpha=1;}
  });
  /* ---------- river + arched bridge (south shore) ---------- */
  var river=[[0,968],[220,1012],[470,972],[720,1016],[1000,966]];
  function riverLine(width,style,alpha){
    ctx.strokeStyle=style;ctx.globalAlpha=alpha;
    ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();
    river.forEach(function(p,i){var q=P(p[0],p[1]);
      if(i){var prev=P(river[i-1][0],river[i-1][1]);
        ctx.quadraticCurveTo(prev.x,prev.y,
          (prev.x+q.x)/2,(prev.y+q.y)/2);}
      else ctx.moveTo(q.x,q.y);});
    var last=P(river[4][0],river[4][1]);ctx.lineTo(last.x,last.y);
    ctx.stroke();ctx.globalAlpha=1;}
  riverLine(74*unit*2.2,dc('#c9b184'),.95);       /* sandy banks */
  riverLine(58*unit*2.2,pal.water,1);             /* water */
  riverLine(30*unit*2.2,mixHex('#7fd4f2','#1a3a66',night*.6),.4);
  ctx.strokeStyle='rgba(255,255,255,'+(.5-night*.25)+')';
  ctx.lineWidth=1.6;ctx.setLineDash([7,11]);
  ctx.lineDashOffset=reduced()?0:-tt/46;
  ctx.beginPath();
  river.forEach(function(p,i){var q=P(p[0],p[1]-8);
    if(i)ctx.lineTo(q.x,q.y);else ctx.moveTo(q.x,q.y);});
  ctx.stroke();ctx.setLineDash([]);ctx.lineDashOffset=0;
  /* little boat drifting the river */
  if(w.nodes.length){
    var bu=reduced()?.32:((tt/42000)%1),
        bxw=lerp(90,910,bu),
        byw=986+Math.sin(bu*9.4)*16,
        bp=P(bxw,byw);
    ctx.fillStyle=dc('#8a4b2d');ctx.beginPath();
    ctx.moveTo(bp.x-11*k,bp.y);ctx.lineTo(bp.x+11*k,bp.y);
    ctx.lineTo(bp.x+7*k,bp.y+4.5*k);ctx.lineTo(bp.x-7*k,bp.y+4.5*k);
    ctx.closePath();ctx.fill();
    ctx.strokeStyle=dc('#5c3a22');ctx.lineWidth=1.6;
    ctx.beginPath();ctx.moveTo(bp.x,bp.y);ctx.lineTo(bp.x,bp.y-13*k);
    ctx.stroke();
    ctx.fillStyle=dc('#f6efdd');ctx.beginPath();
    ctx.moveTo(bp.x,bp.y-13*k);ctx.lineTo(bp.x,bp.y-2*k);
    ctx.lineTo(bp.x+8*k,bp.y-2*k);ctx.closePath();ctx.fill();}
  /* ---------- streets: avenues, ring road, link streets ---------- */
  var CENTER={x:500,y:500},PLAZA={x:500,y:655};
  var avenues=[];
  areas.forEach(function(a){
    avenues.push([CENTER,a.center]);});
  var ring=areas.slice().sort(function(a,b){
    return Math.atan2(a.center.y-500,a.center.x-500)-
           Math.atan2(b.center.y-500,b.center.x-500);});
  for(var ri=0;ri<ring.length;ri++)
    avenues.push([ring[ri].center,ring[(ri+1)%ring.length].center]);
  avenues.push([CENTER,{x:500,y:1035}]); /* main street to bridge */
  function ribbon(a,b,width,fill,alpha){
    var dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
    var nx=-dy/len*width/2,ny=dx/len*width/2;
    ctx.globalAlpha=alpha==null?1:alpha;
    poly(ctx,[P(a.x+nx,a.y+ny),P(b.x+nx,b.y+ny),
              P(b.x-nx,b.y-ny),P(a.x-nx,a.y-ny)],fill);
    ctx.globalAlpha=1;}
  function dashes(a,b,width){
    var dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
    if(len<40)return;
    ctx.strokeStyle='rgba(255,240,190,'+(.85-night*.3)+')';
    ctx.lineWidth=Math.max(1.2,width*unit*.9);
    ctx.setLineDash([9*k,8*k]);ctx.beginPath();
    var p1=P(a.x+dx*.06,a.y+dy*.06),p2=P(b.x-dx*.06,b.y-dy*.06);
    ctx.moveTo(p1.x,p1.y);ctx.lineTo(p2.x,p2.y);ctx.stroke();
    ctx.setLineDash([]);}
  function crosswalk(c,dir,width){
    var dx=dir.x,dy=dir.y,len=Math.hypot(dx,dy)||1;
    dx/=len;dy/=len;var nx=-dy,ny=dx;
    ctx.strokeStyle='rgba(245,245,245,'+(.8-night*.3)+')';
    ctx.lineWidth=Math.max(1.6,3.4*k);
    for(var i=-2;i<=2;i++){
      var ox=c.x+dx*i*9,oy=c.y+dy*i*9;
      var q1=P(ox+nx*width*.42,oy+ny*width*.42),
          q2=P(ox-nx*width*.42,oy-ny*width*.42);
      ctx.beginPath();ctx.moveTo(q1.x,q1.y);ctx.lineTo(q2.x,q2.y);
      ctx.stroke();}}
  function street(a,b,width,alpha){
    ribbon(a,b,width+13,dc('#b9b3a4'),alpha);       /* sidewalks */
    ribbon(a,b,width,dc('#3c414d'),alpha);          /* asphalt */
    dashes(a,b,width*.16);}
  avenues.forEach(function(s,i){street(s[0],s[1],i<areas.length?25:19,.96);});
  /* park paths to the east meadow */
  ribbon({x:840,y:560},{x:880,y:1010},13,dc('#cbb98f'),.8);
  ribbon({x:620,y:850},{x:845,y:895},13,dc('#cbb98f'),.8);
  /* plaza paving + crosswalks around it */
  var plazaP=P(PLAZA.x,PLAZA.y);
  ctx.fillStyle=dc('#c8b490');ctx.beginPath();
  ctx.ellipse(plazaP.x,plazaP.y,66*unit*1.73,66*unit,0,0,6.283);
  ctx.fill();
  ctx.strokeStyle=dc('#a8906a');ctx.lineWidth=1.4;
  [.78,.55,.32].forEach(function(f){ctx.beginPath();
    ctx.ellipse(plazaP.x,plazaP.y,66*unit*1.73*f,66*unit*f,
      0,0,6.283);ctx.stroke();});
  crosswalk({x:500,y:585},{x:0,y:1},27);
  crosswalk({x:500,y:728},{x:0,y:1},27);
  areas.forEach(function(a){
    var d={x:a.center.x-500,y:a.center.y-500};
    var len=Math.hypot(d.x,d.y)||1;
    crosswalk({x:a.center.x-d.x/len*70,y:a.center.y-d.y/len*70},
      d,27);});
  /* real links become streets between buildings; bridge links
     become little arched bridges with rails */
  w.links.forEach(function(l){
    var a=byId[l.source],b=byId[l.target];if(!a||!b)return;
    if(l.bridge){
      var p1=P(a.x,a.y),p2=P(b.x,b.y);
      var mx=(p1.x+p2.x)/2,
          my=(p1.y+p2.y)/2-Math.min(40*k,
            Math.hypot(p2.x-p1.x,p2.y-p1.y)*.16);
      ctx.strokeStyle='rgba(0,0,0,.35)';
      ctx.lineWidth=8*k;ctx.lineCap='round';ctx.beginPath();
      ctx.moveTo(p1.x,p1.y+4*k);
      ctx.quadraticCurveTo(mx,my+4*k,p2.x,p2.y+4*k);ctx.stroke();
      ctx.strokeStyle=dc('#9a6b42');ctx.lineWidth=6.5*k;
      ctx.beginPath();ctx.moveTo(p1.x,p1.y);
      ctx.quadraticCurveTo(mx,my,p2.x,p2.y);ctx.stroke();
      ctx.strokeStyle=dc('#c99a63');ctx.lineWidth=1.8*k;
      ctx.beginPath();ctx.moveTo(p1.x,p1.y-5*k);
      ctx.quadraticCurveTo(mx,my-5*k,p2.x,p2.y-5*k);ctx.stroke();
      for(var pi=1;pi<6;pi++){var u=pi/6;
        var qx=(1-u)*(1-u)*p1.x+2*(1-u)*u*mx+u*u*p2.x,
            qy=(1-u)*(1-u)*p1.y+2*(1-u)*u*my+u*u*p2.y;
        ctx.beginPath();ctx.moveTo(qx,qy);
        ctx.lineTo(qx,qy-5*k);ctx.stroke();}
    }else{
      street({x:a.x,y:a.y},{x:b.x,y:b.y},
        7+5*Math.min(1,l.strength||.4),.8);}});
  /* arched stone bridge where main street crosses the river */
  function drawBridge(bx,yt,yb){
    var a=P(bx,yt),b=P(bx,yb),mx=(a.x+b.x)/2,
        my=(a.y+b.y)/2-15*k,hw=24*unit*1.73;
    ctx.fillStyle=dc('#8d8578');ctx.beginPath();
    ctx.moveTo(a.x-hw,a.y);ctx.quadraticCurveTo(mx-hw*.2,my-6*k,
      b.x-hw,b.y);ctx.lineTo(b.x-hw,b.y+13*k);
    ctx.quadraticCurveTo(mx,my+16*k,a.x-hw,a.y+13*k);
    ctx.closePath();ctx.fill();
    ctx.fillStyle=pal.water;ctx.beginPath();
    ctx.ellipse(mx-hw*.45,(a.y+b.y)/2+8*k,hw*.34,9*k,0,3.14,6.283);
    ctx.fill();
    ctx.strokeStyle=dc('#3c414d');ctx.lineWidth=hw*1.15;
    ctx.lineCap='round';ctx.beginPath();
    ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo(mx,my-6*k,b.x,b.y);
    ctx.stroke();
    ctx.strokeStyle='rgba(255,240,190,.85)';
    ctx.lineWidth=1.6;ctx.setLineDash([6,6]);ctx.beginPath();
    ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo(mx,my-6*k,b.x,b.y);
    ctx.stroke();ctx.setLineDash([]);
    ctx.strokeStyle=dc('#6e675c');ctx.lineWidth=2*k;
    [-1,1].forEach(function(s){ctx.beginPath();
      ctx.moveTo(a.x+s*hw*.62,a.y-5*k);
      ctx.quadraticCurveTo(mx+s*hw*.62,my-11*k,b.x+s*hw*.62,b.y-5*k);
      ctx.stroke();});
  }
  drawBridge(500,928,1032);
  drawBridge(880,940,1032);
  /* ---------- depth-sorted town life ---------- */
  var items=[];
  function addItem(x,y,fn){items.push({d:x+y,fn:fn});}
  function shadow(x,y,rx,alpha){
    var p=P(x,y);
    ctx.fillStyle='rgba(10,20,30,'+(alpha*(1-night*.55))+')';
    ctx.beginPath();
    ctx.ellipse(p.x+rx*.35,p.y+rx*.16,rx,rx*.42,0,0,6.283);
    ctx.fill();}
  function tree(x,y,seed,big){
    addItem(x,y,function(){
      var p=P(x,y),s=(big?1.05:.78)*(.8+hash01(seed,'ts')*.45)*k;
      shadow(x,y,11*s,.30);
      ctx.strokeStyle=dc('#6b4a2f');ctx.lineWidth=3*s;
      ctx.lineCap='round';ctx.beginPath();
      ctx.moveTo(p.x,p.y);ctx.lineTo(p.x,p.y-11*s);ctx.stroke();
      if(hash01(seed,'pine')>.62){ /* pine */
        ['#2e6b3e','#35794a','#3f8a54'].forEach(function(c,i){
          var wdt=(13-i*3.4)*s,top=p.y-(30-i*7)*s;
          poly(ctx,[{x:p.x-wdt,y:p.y-(9+i*7)*s},
                    {x:p.x+wdt,y:p.y-(9+i*7)*s},
                    {x:p.x,y:top}],dc(c));});
      }else{ /* round canopy, three soft blobs */
        var greens=['#3f8a4c','#4da35a','#5cb368','#35794a'];
        [[0,-24,12.5],[-8,-17,8.5],[8,-17,8.5],[0,-15,9]]
        .forEach(function(o,i){
          ctx.fillStyle=dc(greens[(i+Math.floor(
            hash01(seed,'tg')*4))%4]);
          ctx.beginPath();
          ctx.arc(p.x+o[0]*s,p.y+o[1]*s,o[2]*s,0,6.283);ctx.fill();});
        if(hash01(seed,'fruit')>.7){ /* blossom/fruit dots */
          ctx.fillStyle=dc('#f2a7c3');
          for(var i=0;i<6;i++){ctx.beginPath();
            ctx.arc(p.x+(hash01(seed,'fx'+i)-.5)*20*s,
              p.y-(14+hash01(seed,'fy'+i)*16)*s,1.7*s,0,6.283);
            ctx.fill();}}}
    });}
  function lamp(x,y){
    addItem(x,y,function(){
      var p=P(x,y),h=27*k;
      ctx.strokeStyle=dc('#2f3542');ctx.lineWidth=2.2*k;
      ctx.beginPath();ctx.moveTo(p.x,p.y);
      ctx.lineTo(p.x,p.y-h);ctx.stroke();
      if(night>.22){var g=ctx.createRadialGradient(
          p.x,p.y-h,1,p.x,p.y-h,14*k);
        g.addColorStop(0,'rgba(255,224,150,'+(.85*night)+')');
        g.addColorStop(1,'rgba(255,224,150,0)');
        ctx.fillStyle=g;ctx.beginPath();
        ctx.arc(p.x,p.y-h,14*k,0,6.283);ctx.fill();}
      ctx.fillStyle=night>.22?'#ffe6a3':dc('#d8dee8');
      ctx.beginPath();ctx.arc(p.x,p.y-h,3*k,0,6.283);ctx.fill();
      ctx.fillStyle=dc('#2f3542');ctx.beginPath();
      ctx.moveTo(p.x-4.4*k,p.y-h-2.6*k);
      ctx.lineTo(p.x+4.4*k,p.y-h-2.6*k);
      ctx.lineTo(p.x,p.y-h-6.4*k);ctx.closePath();ctx.fill();
    });}
  /* trees: district parks, avenues, riverbank, plaza */
  areas.forEach(function(a){
    if(!(countByArea[a.id]>0))return;
    for(var i=0;i<6;i++){
      var ang=hash01(a.id,'tree'+i)*6.283,
          rad=(a.radius||110)*(.88+hash01(a.id,'treeR'+i)*.2);
      var tx=a.center.x+Math.cos(ang)*rad,
          ty=a.center.y+Math.sin(ang)*rad;
      var near=w.nodes.some(function(n){
        return Math.hypot(n.x-tx,n.y-ty)<52;});
      if(!near&&Math.hypot(tx-500,ty-655)>100)tree(tx,ty,a.id+i,false);}});
  avenues.slice(0,areas.length).forEach(function(s,si){
    for(var i=1;i<=2;i++){var f=i/3;
      var dx=s[1].x-s[0].x,dy=s[1].y-s[0].y,len=Math.hypot(dx,dy)||1;
      var side=i%2?1:-1;
      tree(s[0].x+dx*f-dy/len*30*side,
           s[0].y+dy*f+dx/len*30*side,'ave'+si+'-'+i,false);
      lamp(s[0].x+dx*f+dy/len*21*side,
           s[0].y+dy*f-dx/len*21*side);}});
  for(var rbi=0;rbi<9;rbi++)
    tree(70+rbi*108+(rbi%2)*26,930+(rbi%3)*12,'bank'+rbi,true);
  [[-58,-30],[58,-30],[-58,34],[58,34]].forEach(function(o,i){
    lamp(PLAZA.x+o[0],PLAZA.y+o[1]);
    tree(PLAZA.x+o[0]*1.35,PLAZA.y+o[1]*1.2,'plaza'+i,false);});
  lamp(472,962);lamp(528,962);lamp(472,1010);lamp(528,1010);
  [[800,860],[905,800],[745,925],[905,925],[855,780],[960,760],[700,875],
   [120,150],[205,85],[85,235],[300,70]].forEach(function(p2,i){
    tree(p2[0],p2[1],'meadow'+i,i<5);});
  addItem(855,905,function(){ /* meadow pond */
    var pp=P(855,905);
    ctx.fillStyle=dc('#c9b184');ctx.beginPath();
    ctx.ellipse(pp.x,pp.y,52*unit*1.73,52*unit,0,0,6.283);ctx.fill();
    ctx.fillStyle=pal.water;ctx.beginPath();
    ctx.ellipse(pp.x,pp.y,45*unit*1.73,45*unit,0,0,6.283);ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,'+(.55-night*.25)+')';
    ctx.lineWidth=1.5;ctx.setLineDash([6,9]);
    ctx.lineDashOffset=reduced()?0:-tt/60;ctx.beginPath();
    ctx.ellipse(pp.x,pp.y,32*unit*1.73,32*unit,0,0,6.283);
    ctx.stroke();ctx.setLineDash([]);ctx.lineDashOffset=0;});
  /* fountain + benches + flower beds on the plaza */
  addItem(PLAZA.x,PLAZA.y,function(){
    var p=plazaP;
    ctx.fillStyle=dc('#9aa3ad');ctx.beginPath();
    ctx.ellipse(p.x,p.y,29*k,12.5*k,0,0,6.283);ctx.fill();
    ctx.fillStyle=pal.water;ctx.beginPath();
    ctx.ellipse(p.x,p.y-2*k,24*k,9.8*k,0,0,6.283);ctx.fill();
    var rip=reduced()?.5:((tt/1600)%1);
    ctx.strokeStyle='rgba(255,255,255,.55)';ctx.lineWidth=1.3;
    ctx.beginPath();
    ctx.ellipse(p.x,p.y-2*k,21*k*rip,8.6*k*rip,0,0,6.283);
    ctx.stroke();
    ctx.fillStyle=dc('#7d8794');
    ctx.fillRect(p.x-2.4*k,p.y-17*k,4.8*k,15*k);
    ctx.beginPath();ctx.ellipse(p.x,p.y-17*k,8*k,3.4*k,0,0,6.283);
    ctx.fill();
    ctx.strokeStyle='rgba(190,230,255,'+(.85-night*.3)+')';
    ctx.lineWidth=1.6;
    [-1,-.45,.45,1].forEach(function(s){
      ctx.beginPath();ctx.moveTo(p.x,p.y-20*k);
      ctx.quadraticCurveTo(p.x+s*11*k,p.y-27*k,
        p.x+s*17*k,p.y-3*k);ctx.stroke();});
    ctx.fillStyle='rgba(220,242,255,.9)';ctx.beginPath();
    ctx.arc(p.x,p.y-21*k,2.6*k,0,6.283);ctx.fill();
    [[-44,16],[44,16],[-44,-20],[44,-20]].forEach(function(o){
      var bp=P(PLAZA.x+o[0],PLAZA.y+o[1]);
      ctx.fillStyle=dc('#8a5a38');
      ctx.fillRect(bp.x-8*k,bp.y-3.4*k,16*k,3*k);
      ctx.fillRect(bp.x-8*k,bp.y-7*k,16*k,2.2*k);});
    [[-30,34],[30,34]].forEach(function(o,bi){
      var fp=P(PLAZA.x+o[0],PLAZA.y+o[1]);
      ctx.fillStyle=dc('#3f7d46');ctx.beginPath();
      ctx.ellipse(fp.x,fp.y,14*k,5.4*k,0,0,6.283);ctx.fill();
      ['#f26d8d','#ffd166','#c39bff','#ffffff'].forEach(
        function(c,i){for(var j=0;j<4;j++){
          ctx.fillStyle=dc(c);ctx.beginPath();
          ctx.arc(fp.x+(hash01('bed'+bi,i+'-'+j)-.5)*24*k,
            fp.y+(hash01('bed'+bi,'y'+i+j)-.5)*7*k,1.8*k,0,6.283);
          ctx.fill();}});});
  });
  /* ---------- buildings (real nodes only) ---------- */
  worldHits=[];
  var landmark={};
  w.nodes.forEach(function(n){
    if(!landmark[n.area]||
       (n.weight||0)>(landmark[n.area].weight||0))
      landmark[n.area]=n;});
  function buildingType(n,isMark){
    var wc=Math.max(.4,Math.min(1.5,n.weight||.6));
    switch(n.area){
      case 'memory':return isMark?'manor':'house';
      case 'coding':return 'workshop';
      case 'marketing':return (!isMark&&wc<.82)?'stall':'shop';
      case 'knowledge':return 'library';
      case 'research':return 'observatory';
      case 'creations':return 'studio';
      case 'goals':return isMark?'townhall':'civic';
      case 'skills':return isMark?'academy':'gym';
      default:return 'house';}}
  var WALLS={house:['#f3e2c7','#e8cfae','#f6d9d4','#dfe8d8','#f1e6f2'],
    manor:['#f0dfC2'],shop:['#f6e3c2','#f3d9c8','#e2ecd9'],
    library:['#ece1c8'],workshop:['#d9c6ae','#cdbfae'],
    observatory:['#dfe4ee'],studio:['#f3dcc9','#e6dcf2'],
    townhall:['#f2e4c4'],civic:['#eee0c2'],academy:['#e8dcc4'],
    gym:['#dcc7a8'],stall:['#c99a63']};
  var ROOFS=['#b5533c','#8a4b6e','#3e6b8a','#4a7d5a','#c47b3a',
             '#6e4a8a','#a03d3d','#2f5d6b'];
  function drawBuilding(n){
    var isMark=landmark[n.area]===n;
    var type=buildingType(n,isMark);
    var wc=Math.max(.4,Math.min(1.5,n.weight||.6));
    var sel=worldSelected&&worldSelected.id===n.id;
    var col=(areaById[n.area]||{}).color||accent;
    var seed=n.id;
    var big=isMark?1.18:1;
    var hw=(type==='stall'?21:23.5)*big*(.85+wc*.22),
        hd=hw*.84;
    var heights={house:26,manor:34,shop:30,stall:0,library:36,
      workshop:31,observatory:28,studio:31,townhall:46,civic:35,
      academy:38,gym:33};
    var bh=heights[type]*big*(.82+wc*.3)*k;
    var A=P(n.x-hw,n.y-hd),B=P(n.x+hw,n.y-hd),
        C=P(n.x+hw,n.y+hd),D=P(n.x-hw,n.y+hd);
    function up(p,h){return{x:p.x,y:p.y-(h==null?bh:h)};}
    function facePt(face,u,v){
      var p1=face?C:D,p2=face?B:C;
      return{x:lerp(p1.x,p2.x,u),y:lerp(p1.y,p2.y,u)-bh*v};}
    shadow(n.x,n.y,Math.max(B.x-D.x,C.x-A.x)*.52,.34);
    if(sel){ctx.strokeStyle=accent;ctx.lineWidth=2.4;
      ctx.beginPath();
      ctx.ellipse(C.x-(C.x-D.x)/2+(B.x-C.x)/2,C.y+3*k,
        (B.x-D.x)*.62,(B.x-D.x)*.27,0,0,6.283);ctx.stroke();}
    /* construction site: a learn-queue node is honestly
       "being built" — scaffold, crane, barriers, no fake walls */
    if(n.kind==='learn-queue'){
      poly(ctx,[A,B,C,D],dc('#cbb98f'));
      [[A],[B],[C],[D]].forEach(function(corner){
        var p=corner[0];
        ctx.strokeStyle=dc('#7a5a38');ctx.lineWidth=2.6*k;
        ctx.beginPath();ctx.moveTo(p.x,p.y);
        ctx.lineTo(p.x,p.y-bh);ctx.stroke();});
      ctx.strokeStyle=dc('#9a7648');ctx.lineWidth=2*k;
      [.45,.95].forEach(function(v){
        [0,1].forEach(function(face){
          var q1=facePt(face,0,v),q2=facePt(face,1,v);
          ctx.beginPath();ctx.moveTo(q1.x,q1.y);
          ctx.lineTo(q2.x,q2.y);ctx.stroke();});});
      [0,1].forEach(function(face){ /* cross braces */
        var q1=facePt(face,0,.05),q2=facePt(face,1,.95),
            q3=facePt(face,1,.05),q4=facePt(face,0,.95);
        ctx.beginPath();ctx.moveTo(q1.x,q1.y);ctx.lineTo(q2.x,q2.y);
        ctx.moveTo(q3.x,q3.y);ctx.lineTo(q4.x,q4.y);ctx.stroke();});
      poly(ctx,[facePt(0,.08,.02),facePt(0,.55,.02),
        facePt(0,.55,.5),facePt(0,.08,.5)],dc('#e3d3ae'));
      /* crane */
      var mast=P(n.x+hw+16,n.y-hd-6),jibY=mast.y-bh-30*k;
      ctx.strokeStyle=dc('#d9a441');ctx.lineWidth=3*k;
      ctx.beginPath();ctx.moveTo(mast.x,mast.y);
      ctx.lineTo(mast.x,jibY);ctx.lineTo(mast.x-34*k,jibY);
      ctx.moveTo(mast.x,jibY);ctx.lineTo(mast.x+13*k,jibY+4*k);
      ctx.stroke();
      var hookX=mast.x-26*k,hookY=jibY+(reduced()?20:
        18+Math.sin(tt/1400)*5)*k;
      ctx.strokeStyle=dc('#444a55');ctx.lineWidth=1.4;
      ctx.beginPath();ctx.moveTo(hookX,jibY);
      ctx.lineTo(hookX,hookY);ctx.stroke();
      ctx.fillStyle=dc('#b5533c');
      ctx.fillRect(hookX-5*k,hookY,10*k,6*k);
      /* striped barrier */
      for(var bi2=0;bi2<5;bi2++){
        var bp1=facePt(1,bi2/5,0),bp2=facePt(1,(bi2+1)/5,0);
        poly(ctx,[bp1,bp2,{x:bp2.x,y:bp2.y-6*k},
          {x:bp1.x,y:bp1.y-6*k}],
          dc(bi2%2?'#f2f2f2':'#e0643a'));}
      worldHits.push({node:n,x:(A.x+C.x)/2,y:C.y-bh/2,
        r:Math.max(26,(B.x-D.x)*.75)});
      return;}
    /* market stall: posts, striped canopy, counter, crates */
    if(type==='stall'){
      var postH=21*k;
      [A,B,C,D].forEach(function(p){
        ctx.strokeStyle=dc('#7a5a38');ctx.lineWidth=2.4*k;
        ctx.beginPath();ctx.moveTo(p.x,p.y);
        ctx.lineTo(p.x,p.y-postH);ctx.stroke();});
      poly(ctx,[D,C,up(C,10*k),up(D,10*k)],dc('#a97a4c'));
      poly(ctx,[C,B,up(B,10*k),up(C,10*k)],dc('#8a6238'));
      ['#e0643a','#ffd166','#6ab04c'].forEach(function(c,i){
        var cp=facePt(1,.2+i*.3,.16);
        ctx.fillStyle=dc(c);ctx.beginPath();
        ctx.arc(cp.x,cp.y,3.4*k,0,6.283);ctx.fill();});
      var ridge1={x:(A.x+D.x)/2,y:(A.y+D.y)/2-postH-9*k},
          ridge2={x:(B.x+C.x)/2,y:(B.y+C.y)/2-postH-9*k};
      for(var s2=0;s2<6;s2++){ /* canopy stripes */
        var u1=s2/6,u2=(s2+1)/6;
        var e1={x:lerp(D.x,C.x,u1),y:lerp(D.y,C.y,u1)-postH},
            e2={x:lerp(D.x,C.x,u2),y:lerp(D.y,C.y,u2)-postH},
            r1={x:lerp(ridge1.x,ridge2.x,u1),
                y:lerp(ridge1.y,ridge2.y,u1)},
            r2={x:lerp(ridge1.x,ridge2.x,u2),
                y:lerp(ridge1.y,ridge2.y,u2)};
        poly(ctx,[e1,e2,r2,r1],dc(s2%2?'#f6efdd':col));}
      poly(ctx,[{x:C.x,y:C.y-postH},{x:B.x,y:B.y-postH},ridge2],
        dc(col));
      worldHits.push({node:n,x:(A.x+C.x)/2,y:C.y-postH/2,
        r:Math.max(25,(B.x-D.x)*.75)});
      return;}
    var wallPick=WALLS[type]||WALLS.house;
    var wall=wallPick[Math.floor(hash01(seed,'wall')*wallPick.length)];
    var roofCol=type==='library'||type==='townhall'||type==='civic'
        ||type==='academy'?'#5a6e8a'
      :type==='observatory'?'#8fa3bd'
      :ROOFS[Math.floor(hash01(seed,'roof')*ROOFS.length)];
    /* walls: SW face lighter, SE face shaded */
    poly(ctx,[D,C,up(C),up(D)],dc(wall),
      sel?'#ffffff':'rgba(60,40,20,.35)',sel?2:1);
    poly(ctx,[C,B,up(B),up(C)],mixHex(wall,'#3a2c1c',.28+night*.2),
      sel?'#ffffff':'rgba(60,40,20,.35)',sel?2:1);
    /* district-colour trim band under the roof */
    [0,1].forEach(function(face){
      poly(ctx,[facePt(face,0,.9),facePt(face,1,.9),
        facePt(face,1,.97),facePt(face,0,.97)],dc(col));});
    function win(face,u,v,ww,hh,litSeed){
      var c=facePt(face,u,v);
      var p1=face?C:D,p2=face?B:C;
      var ex=p2.x-p1.x,ey=p2.y-p1.y,el=Math.hypot(ex,ey)||1;
      ex/=el;ey/=el;
      var lit=night>.32&&hash01(seed,litSeed)>.3;
      var fill=lit?'#ffd98a':mixHex('#a8cdea','#22304f',night*.75);
      poly(ctx,[
        {x:c.x-ex*ww/2,y:c.y-ey*ww/2+hh/2},
        {x:c.x+ex*ww/2,y:c.y+ey*ww/2+hh/2},
        {x:c.x+ex*ww/2,y:c.y+ey*ww/2-hh/2},
        {x:c.x-ex*ww/2,y:c.y-ey*ww/2-hh/2}],
        fill,'rgba(70,50,30,.55)',1);
      if(lit){ctx.fillStyle='rgba(255,205,110,.20)';
        ctx.beginPath();ctx.arc(c.x,c.y,ww*1.15,0,6.283);ctx.fill();}}
    function door(face,u,dcol){
      var c=facePt(face,u,0);
      var p1=face?C:D,p2=face?B:C;
      var ex=p2.x-p1.x,ey=p2.y-p1.y,el=Math.hypot(ex,ey)||1;
      ex/=el;ey/=el;var ww=7.5*k,hh=15*k;
      poly(ctx,[
        {x:c.x-ex*ww/2,y:c.y-ey*ww/2},
        {x:c.x+ex*ww/2,y:c.y+ey*ww/2},
        {x:c.x+ex*ww/2,y:c.y+ey*ww/2-hh},
        {x:c.x-ex*ww/2,y:c.y-ey*ww/2-hh}],
        dc(dcol),'rgba(50,35,20,.6)',1);
      ctx.fillStyle='#ffd98a';ctx.beginPath();
      ctx.arc(c.x+ex*ww*.28,c.y+ey*ww*.28-hh*.45,1.3*k,0,6.283);
      ctx.fill();
      /* stone step + path */
      ctx.fillStyle=dc('#b9b3a4');
      ctx.beginPath();
      ctx.ellipse(c.x,c.y+2.6*k,ww*.85,ww*.34,0,0,6.283);ctx.fill();}
    var rows=Math.max(1,Math.round(bh/(17*k)));
    var frontFace=hash01(seed,'front')>.5?1:0;
    for(var face=0;face<2;face++){
      for(var row=0;row<rows;row++){
        var v=.24+row*(.62/Math.max(1,rows));
        if(v>.86)continue;
        [.24,.5,.76].forEach(function(u,ui){
          if(face===frontFace&&row===0&&
             Math.abs(u-.5)<.2&&type!=='workshop')return;
          if(type==='library'&&face===1)return; /* columns there */
          win(face,u,v,6.4*k,8.6*k,'win'+face+row+ui);});}}
    /* type details on the walls */
    if(type==='house'||type==='manor'){
      door(frontFace,.5,roofCol);
      /* garden fence + flowers along the front */
      ctx.strokeStyle=dc('#e8e0cc');ctx.lineWidth=1.7*k;
      for(var gi2=0;gi2<=6;gi2++){
        var gp=facePt(frontFace,.08+gi2*.14,0);
        var out=frontFace?{x:5*k,y:3*k}:{x:-5*k,y:3*k};
        ctx.beginPath();ctx.moveTo(gp.x+out.x,gp.y+out.y);
        ctx.lineTo(gp.x+out.x,gp.y+out.y-6*k);ctx.stroke();}
      ['#f26d8d','#ffd166','#ffffff'].forEach(function(c,i){
        for(var j=0;j<3;j++){
          var fp=facePt(frontFace,.14+hash01(seed,'fl'+i+j)*.72,0);
          ctx.fillStyle=dc(c);ctx.beginPath();
          ctx.arc(fp.x+(frontFace?7:-7)*k,fp.y+4.5*k,1.9*k,
            0,6.283);ctx.fill();}});
    }else if(type==='shop'){
      door(1,.24,roofCol);
      win(1,.62,.26,13*k,11*k,'shopfront');
      /* striped awning over the shopfront */
      for(var ai=0;ai<6;ai++){
        var a1=facePt(1,.34+ai*.105,.44),
            a2=facePt(1,.34+(ai+1)*.105,.44);
        poly(ctx,[a1,a2,{x:a2.x+6*k,y:a2.y+7*k},
          {x:a1.x+6*k,y:a1.y+7*k}],dc(ai%2?'#f6efdd':col));}
      /* sign board with the real first word of the title */
      var sc=facePt(1,.5,.68);
      ctx.fillStyle=dc(col);
      rr(sc.x-17*k,sc.y-6*k,34*k,11*k,3*k);ctx.fill();
      ctx.strokeStyle='rgba(255,255,255,.75)';ctx.lineWidth=1;
      ctx.stroke();
      if(unit*worldView.scale>.16){
        ctx.fillStyle='#ffffff';ctx.textAlign='center';
        ctx.font='700 '+Math.max(6,6.8*k)+'px system-ui,sans-serif';
        var word=String(n.title||'SHOP').split(' ')[0]
          .toUpperCase().slice(0,7);
        ctx.fillText(word,sc.x,sc.y+2.6*k);}
    }else if(type==='library'){
      door(1,.5,'#5a4632');
      /* columns + pediment on the SE face */
      [.14,.36,.64,.86].forEach(function(u){
        var top=facePt(1,u,.92),bot=facePt(1,u,.02);
        ctx.strokeStyle='rgba(90,70,40,.55)';ctx.lineWidth=6*k;
        ctx.lineCap='round';ctx.beginPath();
        ctx.moveTo(bot.x,bot.y);ctx.lineTo(top.x,top.y);
        ctx.stroke();
        ctx.strokeStyle=dc('#fffaf0');ctx.lineWidth=4.2*k;
        ctx.lineCap='round';ctx.beginPath();
        ctx.moveTo(bot.x,bot.y);ctx.lineTo(top.x,top.y);
        ctx.stroke();
        ctx.fillStyle=dc('#e6d9bc');ctx.beginPath();
        ctx.arc(top.x,top.y,3.2*k,0,6.283);ctx.fill();});
      var pl=facePt(1,.02,.97),pr=facePt(1,.98,.97),
          pm=facePt(1,.5,1.16);
      poly(ctx,[pl,pr,pm],dc('#e9dec4'),'rgba(90,70,40,.5)',1);
      ctx.fillStyle=dc(col);ctx.beginPath();
      ctx.arc(pm.x,pm.y+7*k,3*k,0,6.283);ctx.fill();
    }else if(type==='workshop'){
      /* big garage door + sign dot */
      var gc=facePt(1,.5,0);
      poly(ctx,[facePt(1,.22,.02),facePt(1,.78,.02),
        facePt(1,.78,.52),facePt(1,.22,.52)],
        dc('#7d8794'),'rgba(40,45,55,.6)',1.2);
      ctx.strokeStyle='rgba(40,45,55,.55)';ctx.lineWidth=1.2;
      [.15,.28,.41].forEach(function(v){
        var q1=facePt(1,.22,v),q2=facePt(1,.78,v);
        ctx.beginPath();ctx.moveTo(q1.x,q1.y);
        ctx.lineTo(q2.x,q2.y);ctx.stroke();});
      door(0,.5,roofCol);
    }else if(type==='studio'){
      door(1,.5,col);
      /* mural dots on the SW wall */
      ['#f26d8d','#ffd166','#4cc9f0','#8ac926','#c39bff']
      .forEach(function(c,i){for(var j=0;j<3;j++){
        var mp=facePt(0,.18+i*.16,.3+j*.2);
        ctx.fillStyle=dc(c);ctx.globalAlpha=.85;
        ctx.beginPath();ctx.arc(mp.x,mp.y,2.6*k,0,6.283);
        ctx.fill();ctx.globalAlpha=1;}});
    }else if(type==='townhall'||type==='civic'||type==='academy'){
      door(1,.5,'#5a4632');
      win(1,.5,.62,7*k,10*k,'hallwin');
    }else if(type==='gym'){
      door(1,.5,roofCol);
      var rc=facePt(1,.5,.66);
      ctx.fillStyle=night>.32?'#ffd98a':mixHex('#a8cdea','#22304f',
        night*.75);
      ctx.beginPath();ctx.arc(rc.x,rc.y,6*k,0,6.283);ctx.fill();
      ctx.strokeStyle='rgba(70,50,30,.6)';ctx.lineWidth=1.4;
      ctx.stroke();
    }else if(type==='observatory'){
      door(1,.5,'#3c4a63');
    }
    /* ---------- roofs by type ---------- */
    var eA=P(n.x-hw-4,n.y-hd-4),eB=P(n.x+hw+4,n.y-hd-4),
        eC=P(n.x+hw+4,n.y+hd+4),eD=P(n.x-hw-4,n.y+hd+4);
    function pitched(rh){
      var r1={x:(eA.x+eD.x)/2,y:(eA.y+eD.y)/2-bh-rh},
          r2={x:(eB.x+eC.x)/2,y:(eB.y+eC.y)/2-bh-rh};
      poly(ctx,[up(eA),up(eB),r2,r1],mixHex(roofCol,'#000000',
        .18+night*.2));
      poly(ctx,[up(eC),up(eB),r2],dc(wall));
      poly(ctx,[up(eD),up(eC),r2,r1],dc(roofCol),
        'rgba(50,30,20,.4)',1);
      ctx.strokeStyle=mixHex(roofCol,'#ffffff',.35);
      ctx.lineWidth=2*k;ctx.beginPath();
      ctx.moveTo(r1.x,r1.y);ctx.lineTo(r2.x,r2.y);ctx.stroke();
      return{x:(r1.x+r2.x)/2,y:(r1.y+r2.y)/2};}
    function flatRoof(){
      poly(ctx,[up(eA),up(eB),up(eC),up(eD)],
        mixHex(roofCol,'#222222',.12+night*.15),
        'rgba(40,30,20,.45)',1);
      /* parapet lip */
      ctx.strokeStyle=mixHex(roofCol,'#ffffff',.25);
      ctx.lineWidth=1.6*k;ctx.beginPath();
      ctx.moveTo(up(eD).x,up(eD).y);ctx.lineTo(up(eC).x,up(eC).y);
      ctx.lineTo(up(eB).x,up(eB).y);ctx.stroke();
      return{x:(A.x+C.x)/2,y:(A.y+C.y)/2-bh};}
    function chimney(ox,oy,tall,smoke){
      var cp=P(n.x+ox,n.y+oy),cw=6*k,ch=tall*k;
      var baseY=cp.y-bh-6*k;
      ctx.fillStyle=dc('#9a5a48');
      ctx.fillRect(cp.x-cw/2,baseY-ch,cw,ch);
      ctx.fillStyle=dc('#7d4636');
      ctx.fillRect(cp.x-cw/2-1.4*k,baseY-ch-2.6*k,cw+2.8*k,3*k);
      if(smoke)for(var i=0;i<4;i++){
        var ph=reduced()?.3+i*.18:((tt/2600+i*.25+
          hash01(seed,'smoke'))%1);
        ctx.fillStyle='rgba(235,238,245,'+(.5*(1-ph)) +')';
        ctx.beginPath();
        ctx.arc(cp.x+ph*10*k,baseY-ch-6*k-ph*24*k,
          (3+ph*6)*k,0,6.283);ctx.fill();}}
    function flag(px,py,fcol){
      ctx.strokeStyle=dc('#4a4238');ctx.lineWidth=1.8*k;
      ctx.beginPath();ctx.moveTo(px,py);
      ctx.lineTo(px,py-17*k);ctx.stroke();
      var wave=reduced()?2:Math.sin(tt/260+hash01(seed,'flag')*6)*2.4*k;
      poly(ctx,[{x:px,y:py-17*k},{x:px+12*k,y:py-14*k+wave},
        {x:px,y:py-10.5*k}],dc(fcol));}
    var peak;
    if(type==='house'||type==='manor'||type==='academy'||
       type==='civic'||type==='gym'){
      peak=pitched((type==='academy'?17:14)*k);
      if(type==='house'||type==='manor')
        chimney(hw*.45,-hd*.2,13,type==='manor');
      if(type==='manor'){ /* turret with cone roof */
        var tp=P(n.x-hw*.72,n.y+hd*.55);
        ctx.fillStyle=dc(wall);
        ctx.fillRect(tp.x-6.5*k,tp.y-bh-16*k,13*k,bh*.72);
        poly(ctx,[{x:tp.x-8.5*k,y:tp.y-bh-16*k},
          {x:tp.x+8.5*k,y:tp.y-bh-16*k},
          {x:tp.x,y:tp.y-bh-33*k}],dc(roofCol));
        win(0,.16,.72,5*k,7*k,'turret');}
      if(type==='academy'||type==='civic')flag(peak.x,peak.y,col);
      if(type==='gym'){ /* roof vent */
        var vp=P(n.x,n.y);
        ctx.fillStyle=dc('#8d8578');
        ctx.fillRect(vp.x-4*k,vp.y-bh-19*k,8*k,7*k);}
    }else if(type==='townhall'){
      peak=pitched(13*k);
      /* clock tower rising from the roof */
      var tc=P(n.x,n.y),tw=14*k,th=38*k,ty=tc.y-bh-8*k;
      ctx.fillStyle=dc(wall);
      ctx.fillRect(tc.x-tw/2,ty-th,tw,th);
      ctx.fillStyle=mixHex(wall,'#3a2c1c',.25);
      ctx.fillRect(tc.x+tw*.08,ty-th,tw*.42,th);
      poly(ctx,[{x:tc.x-tw*.72,y:ty-th},{x:tc.x+tw*.72,y:ty-th},
        {x:tc.x,y:ty-th-21*k}],dc('#5a6e8a'));
      ctx.fillStyle='#ffd98a';ctx.beginPath();
      ctx.arc(tc.x,ty-th-22*k,2.6*k,0,6.283);ctx.fill();
      /* clock face showing the phone's real time */
      var ccy=ty-th+13*k;
      ctx.fillStyle='#fdf6e0';ctx.beginPath();
      ctx.arc(tc.x,ccy,6.4*k,0,6.283);ctx.fill();
      ctx.strokeStyle=dc('#5a4632');ctx.lineWidth=1.6*k;ctx.stroke();
      var ha=((date.getHours()%12)+date.getMinutes()/60)/12*6.283
             -1.571,
          ma=date.getMinutes()/60*6.283-1.571;
      ctx.strokeStyle='#33302a';ctx.lineWidth=1.7*k;
      ctx.beginPath();ctx.moveTo(tc.x,ccy);
      ctx.lineTo(tc.x+Math.cos(ha)*3.6*k,ccy+Math.sin(ha)*3.6*k);
      ctx.moveTo(tc.x,ccy);
      ctx.lineTo(tc.x+Math.cos(ma)*5.2*k,ccy+Math.sin(ma)*5.2*k);
      ctx.stroke();
      flag(tc.x,ty-th-21*k,col);
    }else if(type==='library'){
      peak=pitched(11*k);
      /* rooftop book-stack block */
      var bp3=P(n.x-hw*.3,n.y-hd*.25);
      ctx.fillStyle=dc(col);
      ctx.fillRect(bp3.x-7*k,bp3.y-bh-15*k,14*k,6*k);
      ctx.fillStyle=dc('#f6efdd');
      ctx.fillRect(bp3.x-6*k,bp3.y-bh-13.6*k,12*k,3.4*k);
    }else if(type==='observatory'){
      flatRoof();
      var oc=P(n.x,n.y),oy=oc.y-bh;
      var domeR=(B.x-D.x)*.54;
      var dg=ctx.createLinearGradient(oc.x-domeR,oy-domeR,
        oc.x+domeR,oy);
      dg.addColorStop(0,mixHex('#c7d3e4','#1a2244',night*.4));
      dg.addColorStop(1,mixHex('#7d92b0','#141c34',night*.4));
      ctx.fillStyle=dg;ctx.beginPath();
      ctx.ellipse(oc.x,oy,domeR,domeR*.86,0,3.14,6.283);
      ctx.closePath();ctx.fill();
      ctx.strokeStyle='rgba(40,55,80,.55)';ctx.lineWidth=1.4;
      ctx.stroke();
      /* dome slit + telescope tube */
      ctx.strokeStyle=dc('#33415c');ctx.lineWidth=4.4*k;
      ctx.beginPath();ctx.moveTo(oc.x,oy-domeR*.84);
      ctx.lineTo(oc.x+domeR*.42,oy-domeR*.3);ctx.stroke();
      ctx.strokeStyle=dc('#e8b84b');ctx.lineWidth=3.4*k;
      ctx.lineCap='round';ctx.beginPath();
      ctx.moveTo(oc.x+domeR*.18,oy-domeR*.52);
      ctx.lineTo(oc.x+domeR*.78,oy-domeR*1.02);ctx.stroke();
      if(night>.4){ctx.fillStyle='#ffffff';
        ctx.beginPath();
        ctx.arc(oc.x+domeR*.86,oy-domeR*1.1,1.8*k,0,6.283);
        ctx.fill();}
    }else if(type==='workshop'){
      /* sawtooth-ish flat roof + tall smoking chimney */
      flatRoof();
      var s1=P(n.x-hw*.5,n.y-hd*.4),s2=P(n.x+hw*.1,n.y+hd*.3);
      poly(ctx,[{x:s1.x,y:s1.y-bh},{x:s2.x,y:s2.y-bh},
        {x:s2.x,y:s2.y-bh-9*k},{x:s1.x,y:s1.y-bh-9*k}],
        mixHex('#a8cdea','#22304f',night*.6));
      chimney(hw*.55,-hd*.35,26,true);
    }else if(type==='studio'){
      peak=flatRoof();
      /* skylight */
      var k1=P(n.x-hw*.45,n.y-hd*.45),k2=P(n.x+hw*.3,n.y-hd*.45),
          k3=P(n.x+hw*.3,n.y+hd*.25),k4=P(n.x-hw*.45,n.y+hd*.25);
      poly(ctx,[up(k1,4*k),up(k2,4*k),up(k3,4*k),up(k4,4*k)],
        mixHex('#bfe6f7','#2a3c5e',night*.65),
        'rgba(70,90,110,.7)',1.4);
      flag(peak.x+10*k,peak.y,col);
    }else{ /* shop */
      peak=pitched(10*k);
      var sp=P(n.x+hw*.4,n.y-hd*.3);
      ctx.fillStyle=dc('#8d8578');
      ctx.fillRect(sp.x-5*k,sp.y-bh-14*k,10*k,8*k);
    }
    if(sel){ /* title pill above the selected building */
      var label=String(n.title||'Building');
      if(label.length>25)label=label.slice(0,24)+'…';
      ctx.font='700 10.5px system-ui,sans-serif';
      var tw2=ctx.measureText(label).width+18;
      var lx=Math.max(4,Math.min(W-tw2-4,(A.x+C.x)/2-tw2/2)),
          ly=Math.max(6,C.y-bh-52*k);
      ctx.fillStyle='rgba(16,12,34,.88)';
      rr(lx,ly,tw2,20,10);ctx.fill();
      ctx.strokeStyle=accent;ctx.lineWidth=1.4;ctx.stroke();
      ctx.fillStyle='#fff8e6';ctx.textAlign='center';
      ctx.fillText(label,lx+tw2/2,ly+14);}
    worldHits.push({node:n,x:(A.x+C.x)/2,y:C.y-bh/2,
      r:Math.max(26,(B.x-D.x)*.78,bh*.55)});}
  w.nodes.forEach(function(n){
    if(n.x==null||n.y==null)return;
    addItem(n.x,n.y,function(){drawBuilding(n);});});
  /* empty-lot signposts */
  areas.forEach(function(a){
    if(countByArea[a.id]>0)return;
    addItem(a.center.x,a.center.y+40,function(){
      var p=P(a.center.x,a.center.y+40);
      ctx.strokeStyle=dc('#6b4f33');ctx.lineWidth=3*k;
      ctx.beginPath();ctx.moveTo(p.x,p.y);
      ctx.lineTo(p.x,p.y-24*k);ctx.stroke();
      ctx.fillStyle=dc('#8a6238');
      rr(p.x-24*k,p.y-36*k,48*k,15*k,3*k);ctx.fill();
      ctx.strokeStyle='rgba(50,35,20,.6)';ctx.lineWidth=1.2;
      ctx.stroke();
      ctx.fillStyle='#fdf3da';ctx.textAlign='center';
      ctx.font='700 '+Math.max(6.5,7.6*k)+'px system-ui,sans-serif';
      ctx.fillText('EMPTY LOT',p.x,p.y-25.6*k);});});
  /* ---------- cars + people (busier as the town grows) ---------- */
  var carCols=['#e0643a','#4cc9f0','#ffd166','#8ac926','#f26d8d',
               '#c39bff'];
  var carCount=Math.min(6,Math.ceil(w.nodes.length/6));
  for(var ci2=0;ci2<carCount;ci2++){
    (function(i){
      var seg=avenues[i%avenues.length];
      var speed=(i%2?1:-1)*(1/(26000+i*5200));
      var u=reduced()?.22+i*.13:((tt*speed+i*.37)%1+1)%1;
      var dx=seg[1].x-seg[0].x,dy=seg[1].y-seg[0].y,
          len=Math.hypot(dx,dy)||1;
      var lane=(speed>0?1:-1)*8;
      var wx=seg[0].x+dx*u-dy/len*lane,
          wy=seg[0].y+dy*u+dx/len*lane;
      addItem(wx,wy,function(){
        var p=P(wx,wy);
        var q=P(wx+dx/len*(speed>0?10:-10),
                wy+dy/len*(speed>0?10:-10));
        var ang=Math.atan2(q.y-p.y,q.x-p.x);
        ctx.save();ctx.translate(p.x,p.y);ctx.rotate(ang);
        ctx.fillStyle='rgba(10,20,30,.32)';ctx.beginPath();
        ctx.ellipse(1.5*k,3.4*k,11*k,4.4*k,0,0,6.283);ctx.fill();
        if(night>.3){var hg=ctx.createRadialGradient(
            11*k,0,1,11*k,0,20*k);
          hg.addColorStop(0,'rgba(255,232,160,'+(.55*night)+')');
          hg.addColorStop(1,'rgba(255,232,160,0)');
          ctx.fillStyle=hg;ctx.beginPath();
          ctx.ellipse(17*k,0,13*k,6*k,0,0,6.283);ctx.fill();}
        ctx.fillStyle=dc(carCols[i%carCols.length]);
        rr(-11*k,-5*k,22*k,10*k,4*k);ctx.fill();
        ctx.fillStyle=mixHex('#bfe0f2','#1c2a44',night*.6);
        rr(-5.5*k,-4*k,10*k,8*k,3*k);ctx.fill();
        ctx.fillStyle=dc(carCols[i%carCols.length]);
        rr(-2*k,-4.4*k,4.6*k,8.8*k,2*k);ctx.fill();
        ctx.fillStyle='#22262e';
        [[-7,-5],[7,-5],[-7,5],[7,5]].forEach(function(o){
          ctx.beginPath();
          ctx.arc(o[0]*k,o[1]*k,2.5*k,0,6.283);ctx.fill();});
        ctx.fillStyle=night>.3?'#ffe9a8':'#f6efdd';
        ctx.beginPath();ctx.arc(10.6*k,-3*k,1.7*k,0,6.283);
        ctx.arc(10.6*k,3*k,1.7*k,0,6.283);ctx.fill();
        ctx.fillStyle='#e04848';
        ctx.beginPath();ctx.arc(-10.6*k,-3*k,1.5*k,0,6.283);
        ctx.arc(-10.6*k,3*k,1.5*k,0,6.283);ctx.fill();
        ctx.restore();});
    })(ci2);}
  var peopleCols=['#e0643a','#4cc9f0','#ffd166','#8ac926',
                  '#f26d8d','#f6efdd','#c39bff'];
  var peopleCount=Math.min(8,Math.ceil(w.nodes.length/4));
  for(var pi2=0;pi2<peopleCount;pi2++){
    (function(i){
      var wx,wy,walking=true;
      if(i<4){ /* around the fountain plaza */
        var ang=(reduced()?.6:tt/15000)*(i%2?1:-1)+i*1.7;
        wx=PLAZA.x+Math.cos(ang)*46;wy=PLAZA.y+Math.sin(ang)*46;
      }else{ /* along an avenue sidewalk */
        var seg=avenues[(i*2)%avenues.length];
        var u=reduced()?.3+i*.1:
          Math.abs(((tt/21000+i*.29)%2)-1);
        var dx=seg[1].x-seg[0].x,dy=seg[1].y-seg[0].y,
            len=Math.hypot(dx,dy)||1;
        wx=seg[0].x+dx*u-dy/len*19;
        wy=seg[0].y+dy*u+dx/len*19;}
      addItem(wx,wy,function(){
        var p=P(wx,wy);
        var bob=walking&&!reduced()?
          Math.abs(Math.sin(tt/190+i*2))*1.6*k:0;
        var swing=walking&&!reduced()?Math.sin(tt/190+i*2)*3.4*k:0;
        ctx.fillStyle='rgba(10,20,30,.3)';ctx.beginPath();
        ctx.ellipse(p.x,p.y+1*k,4.6*k,1.9*k,0,0,6.283);ctx.fill();
        ctx.strokeStyle=dc('#3a4152');ctx.lineWidth=2.2*k;
        ctx.lineCap='round';ctx.beginPath();
        ctx.moveTo(p.x,p.y-6.4*k-bob);
        ctx.lineTo(p.x+swing,p.y);
        ctx.moveTo(p.x,p.y-6.4*k-bob);
        ctx.lineTo(p.x-swing,p.y);ctx.stroke();
        ctx.strokeStyle=dc(peopleCols[i%peopleCols.length]);
        ctx.lineWidth=4.6*k;ctx.beginPath();
        ctx.moveTo(p.x,p.y-6*k-bob);
        ctx.lineTo(p.x,p.y-11.6*k-bob);ctx.stroke();
        ctx.fillStyle=dc('#f0c8a0');ctx.beginPath();
        ctx.arc(p.x,p.y-14.6*k-bob,3.1*k,0,6.283);ctx.fill();
        ctx.fillStyle=dc(peopleCols[(i+3)%peopleCols.length]);
        ctx.beginPath();
        ctx.arc(p.x,p.y-15.6*k-bob,3.1*k,3.14,6.283);ctx.fill();});
    })(pi2);}
  /* draw everything back-to-front */
  items.sort(function(a,b){return a.d-b.d;});
  items.forEach(function(it){it.fn();});
  /* ---------- district name signs ---------- */
  areas.forEach(function(a){
    var rad=(a.radius||110)*1.02;
    var top=P(a.center.x,a.center.y-rad);
    var count=countByArea[a.id]||0;
    var label=String(a.label||a.id||'District')+
      (count?' · '+count:' · empty lot');
    ctx.font='700 10px system-ui,sans-serif';
    var tw3=ctx.measureText(label).width+24;
    var lx=Math.max(3,Math.min(W-tw3-3,top.x-tw3/2)),
        ly=Math.max(4,top.y-24);
    ctx.fillStyle='rgba(14,18,36,'+(.68+night*.2)+')';
    rr(lx,ly,tw3,18,9);ctx.fill();
    ctx.strokeStyle=a.color||accent;ctx.lineWidth=1.3;ctx.stroke();
    ctx.fillStyle=a.color||accent;ctx.beginPath();
    ctx.arc(lx+11,ly+9.5,4,0,6.283);ctx.fill();
    ctx.fillStyle='#f6f1ff';ctx.textAlign='left';
    ctx.fillText(label,lx+18,ly+13);});
  if(!w.nodes.length){
    var msg='No buildings yet — Nova is still learning.';
    ctx.font='700 12.5px system-ui,sans-serif';
    var mw=ctx.measureText(msg).width+28;
    ctx.fillStyle='rgba(14,18,36,.82)';
    rr((W-mw)/2,10,mw,27,13.5);ctx.fill();
    ctx.strokeStyle=accent;ctx.lineWidth=1.3;ctx.stroke();
    ctx.fillStyle='#fff8e6';ctx.textAlign='center';
    ctx.fillText(msg,W/2,27.5);}
  /* soft vignette for depth */
  var vg=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.42,
    W/2,H/2,Math.max(W,H)*.78);
  vg.addColorStop(0,'rgba(0,0,0,0)');
  vg.addColorStop(1,'rgba(4,6,18,'+(.16+night*.2)+')');
  ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);
  worldAnimate();}

function selectWorldNode(n){worldSelected=n;drawWorld();if(host.onNode)host.onNode(n);}
/* gestures on the 3D canvas: drag to pan, pinch to zoom, tap a building */
(function(){
  var cv=$('world3dCanvas'),pts={},start=null,moved=false;
  if(!cv)return;
  cv.addEventListener('pointerdown',function(e){pts[e.pointerId]=[e.clientX,e.clientY];
    var ids=Object.keys(pts);moved=ids.length>1;
    start={ox:worldView.ox,oy:worldView.oy,scale:worldView.scale,p:Object.assign({},pts)};
    try{cv.setPointerCapture(e.pointerId);}catch(_){}});
  cv.addEventListener('pointermove',function(e){if(!pts[e.pointerId]||!start)return;pts[e.pointerId]=[e.clientX,e.clientY];var ids=Object.keys(pts);
    if(ids.length===1){var s0=start.p[ids[0]];if(!s0)return;var dx=e.clientX-s0[0],dy=e.clientY-s0[1];
      if(Math.abs(dx)+Math.abs(dy)>7)moved=true;
      if(moved){worldView.ox=start.ox+dx;worldView.oy=start.oy+dy;drawWorld();}}
    else if(ids.length>=2&&start.p[ids[0]]&&start.p[ids[1]]){var a=start.p[ids[0]],b=start.p[ids[1]],a2=pts[ids[0]],b2=pts[ids[1]];
      moved=true;var d0=Math.hypot(a[0]-b[0],a[1]-b[1]),d1=Math.hypot(a2[0]-b2[0],a2[1]-b2[1]);
      worldView.scale=Math.max(.7,Math.min(3.2,start.scale*d1/Math.max(1,d0)));drawWorld();}});
  function up(e){var was=pts[e.pointerId];delete pts[e.pointerId];
    if(Object.keys(pts).length){start={ox:worldView.ox,oy:worldView.oy,scale:worldView.scale,p:Object.assign({},pts)};}
    else start=null;
    if(!moved&&was&&Object.keys(pts).length===0){
      var r=cv.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top,best=null,bd=1e9;
      worldHits.forEach(function(h){var d=Math.hypot(h.x-px,h.y-py);if(d<h.r&&d<bd){bd=d;best=h.node;}});
      if(best)selectWorldNode(best);}}
  cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',function(e){delete pts[e.pointerId];start=null;});
  cv.addEventListener('wheel',function(e){e.preventDefault();zoom(e.deltaY<0?1.1:0.9);},{passive:false});
})();
function zoom(f){worldView.scale=Math.max(.7,Math.min(3.2,worldView.scale*f));drawWorld();}
window.NovaWorld3D={
  show:function(){active=true;drawWorld();},
  hide:function(){active=false;worldAnimOn=false;},
  update:function(){if(active)drawWorld();},
  zoomIn:function(){zoom(1.3);},
  zoomOut:function(){zoom(1/1.3);},
  reset:function(){worldView={scale:1,ox:0,oy:0};drawWorld();},
  focusArea:function(a){if(!a||!a.center)return;worldView.scale=1.7;worldView.ox=0;worldView.oy=0;
    var r=$('world3dCanvas').getBoundingClientRect();var pp=isoProject(a.center.x,a.center.y,r.width,r.height);
    worldView.ox=r.width/2-pp.x;worldView.oy=r.height/2-pp.y;drawWorld();}
};
document.addEventListener('visibilitychange',function(){if(!document.hidden&&active)drawWorld();});
window.addEventListener('resize',function(){if(worldVisible())drawWorld();});
})();
