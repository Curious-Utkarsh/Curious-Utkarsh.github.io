/* A 2D pen plotter draws the thing each chapter is about, when the robot on the line reaches it. */
(function(){
  var R=function(x,y,w,h,r){r=Math.min(r||0,w/2,h/2);return 'M'+(x+r)+' '+y+'h'+(w-2*r)+(r?'a'+r+' '+r+' 0 0 1 '+r+' '+r:'')+'v'+(h-2*r)+(r?'a'+r+' '+r+' 0 0 1 '+-r+' '+r:'')+'h'+-(w-2*r)+(r?'a'+r+' '+r+' 0 0 1 '+-r+' '+-r:'')+'v'+-(h-2*r)+(r?'a'+r+' '+r+' 0 0 1 '+r+' '+-r:'')+'z'};
  var C=function(x,y,r){return 'M'+(x+r)+' '+y+'a'+r+' '+r+' 0 1 1 '+-2*r+' 0a'+r+' '+r+' 0 1 1 '+2*r+' 0z'};
  var A=function(x,y,r,a,b){a*=Math.PI/180;b*=Math.PI/180;var f=function(t){return (x+r*Math.cos(t)).toFixed(1)+' '+(y+r*Math.sin(t)).toFixed(1)};return 'M'+f(a)+'A'+r+' '+r+' 0 '+(Math.abs(b-a)>Math.PI?1:0)+' '+(b>a?1:0)+' '+f(b)};
  /* a link: two joints of different size and the straight sides between them */
  var L=function(x1,y1,r1,x2,y2,r2){var t=Math.atan2(y2-y1,x2-x1),d=Math.hypot(x2-x1,y2-y1),k=Math.acos((r1-r2)/d),p=function(x,y,r,a){return (x+r*Math.cos(a)).toFixed(1)+' '+(y+r*Math.sin(a)).toFixed(1)};
    return 'M'+p(x1,y1,r1,t+k)+'A'+r1+' '+r1+' 0 1 1 '+p(x1,y1,r1,t-k)+'L'+p(x2,y2,r2,t-k)+'A'+r2+' '+r2+' 0 0 1 '+p(x2,y2,r2,t+k)+'z'};
  /* MechaBot from the side: x,y is where the wheel meets the floor, s its size */
  var bot=function(x,y,s){return [[R(x-64*s,y-72*s,128*s,64*s,16*s),'fW'],[R(x-52*s,y-88*s,104*s,12*s,2*s),'fK'],[R(x-64*s,y-80*s,128*s,16*s,6*s),'fR'],[R(x-64*s,y-98*s,128*s,11*s,5*s),'fR'],[C(x+6*s,y-20*s,20*s),'fK'],[C(x+6*s,y-20*s,10*s),'fB'],[C(x+6*s,y-20*s,2.5*s),'fW']]};
  var ray='';for(var i=0;i<8;i++){var q=i*Math.PI/4;ray+='M'+(78+29*Math.cos(q)).toFixed(1)+' '+(76+29*Math.sin(q)).toFixed(1)+'L'+(78+38*Math.cos(q)).toFixed(1)+' '+(76+38*Math.sin(q)).toFixed(1)}
  var fin=function(x,y,w,h,n){var d='M'+x+' '+y;for(var i=0;i<n;i++)d+='c'+w*.08+' '+-h*.75+' '+w*.3+' '+-h+' '+w*.5+' '+-h+'c'+w*.08+' '+h*.75+' '+w*.3+' '+h+' '+w*.5+' '+h;return d};
  /* ---- the ball shooter: numbers shared by the drawing and by the thing that fires it ---- */
  var G=(function(){
    var P=[104,150],B=8,W=17,wx=22,wy=W+B-1.5,hoop=[334,92],mz=46,K=.0019;           /* pivot, ball, wheel, wheel position, basket, muzzle, gravity/(2v^2) */
    /* the two angles that put a ball through the basket at this wheel speed */
    function solve(hi){var t=hi?1.25:.7;for(var i=0;i<40;i++){var c=Math.cos(t),s=Math.sin(t),x=hoop[0]-P[0]-mz*c,y=P[1]-hoop[1]-mz*s,q=K*x*x,D=x*x-4*q*(q+y);t=Math.atan((x+(hi?1:-1)*Math.sqrt(Math.max(0,D)))/(2*q))}return t}
    function at(t,x){return [P[0]+mz*Math.cos(t)+x,P[1]-mz*Math.sin(t)-(x*Math.tan(t)-K*x*x*(1+Math.pow(Math.tan(t),2)))]}
    function path(t){var d='',X=hoop[0]-P[0]-mz*Math.cos(t);for(var i=0;i<=24;i++){var p=at(t,X*i/24);d+=(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)}return d}
    return {P:P,B:B,W:W,wx:wx,wy:wy,hoop:hoop,mz:mz,lo:solve(0),hi:solve(1),at:at,path:path};
  })();
  var teeth=(function(){var d='',n=11;for(var i=0;i<=n;i++){var a=(112+i*82/n)*Math.PI/180,b=a+.045,c=a+.08,e=a+.125,f=function(r,t){return (r*Math.cos(t)).toFixed(1)+' '+(r*Math.sin(t)).toFixed(1)};d+=(i?'L':'M')+f(43,a)+'L'+f(48,b)+'L'+f(48,c)+'L'+f(43,e)}for(i=n;i>=0;i--){a=(118+i*82/n)*Math.PI/180;d+='L'+(35*Math.cos(a)).toFixed(1)+' '+(35*Math.sin(a)).toFixed(1)}return d+'z'})();
  var spokes=function(x,y,r){var d='';for(var i=0;i<3;i++){var a=i*Math.PI/3;d+='M'+(x-r*Math.cos(a)).toFixed(1)+' '+(y-r*Math.sin(a)).toFixed(1)+'L'+(x+r*Math.cos(a)).toFixed(1)+' '+(y+r*Math.sin(a)).toFixed(1)}return d};
  var pin='';for(var pi=0;pi<8;pi++){var pa=pi*Math.PI/4;pin+='M'+(7*Math.cos(pa)).toFixed(1)+' '+(7*Math.sin(pa)).toFixed(1)+'L'+(11.5*Math.cos(pa)).toFixed(1)+' '+(11.5*Math.sin(pa)).toFixed(1)}
  /* one wheel with its motor and belt, k = -1 above the ball, 1 below */
  var side=function(k){var y=k*G.wy,m=-20,my=k*(G.wy+3);return [[R(m-11,my-11,22,22,4),'fB','L'],[C(m-7.5,my-7.5,.8),'fS','L'],[C(m+7.5,my+7.5,.8),'fS','L'],[C(m-7.5,my+7.5,.8),'fS','L'],[C(m+7.5,my-7.5,.8),'fS','L'],['M'+m+' '+(my-5)+'L'+G.wx+' '+(y-6)+'M'+m+' '+(my+5)+'L'+G.wx+' '+(y+6),'','L'],[C(m,my,5),'fK','L'],[C(G.wx,y,G.W),'fK',k<0?'U':'D'],[C(G.wx,y,G.W-5),'fR',k<0?'U':'D'],[spokes(G.wx,y,G.W-5),'k',k<0?'U':'D'],[C(G.wx,y,3.4),'fS',k<0?'U':'D']]};
  var SHOOTER=[[R(36,214,146,26,7),'fS'],[R(50,204,40,10,3),'fG'],[C(66,244,18),'fK'],[C(66,244,8),'fR'],[C(152,244,18),'fK'],[C(152,244,8),'fR'],
    ['M92 214L98 150a6 6 0 0 1 12 0L118 214z','fS'],
    [R(334,86,5,176,2),'fS'],[R(339,34,7,60,2),'fB'],['M310 92h29','r'],['M311 93l5 28h15l5-28M320 93l1 28M328 93l-1 28M313 104h21M315 113h18','m'],
    [teeth,'fY','L'],[R(-62,-G.B-5,112,5,2),'fS','L'],[R(-62,G.B,112,5,2),'fS','L']].concat(side(-1),side(1),[[C(-24,0,G.B),'fY','L'],[C(-41,0,G.B),'fY','L'],[C(0,0,4.5),'fS','L'],
    [R(44,170,24,26,4),'fY'],['M48 196v10','m'],[C(0,0,8),'fK','P'],[pin,'k','P'],[C(0,0,2.5),'fS','P'],[G.path(G.lo),'dash b','T']]);
  var S=[
   /* Class 7: the kit crane */
   [[R(92,212,206,24,3),'fS'],[C(128,242,20),'fR'],[C(128,242,6),'fS'],[C(262,242,20),'fR'],[C(262,242,6),'fS'],[R(150,104,28,108,3),'fS'],[R(112,120,38,34,4),'fB'],[L(164,118,15,300,58,7),'fS'],[C(164,118,8),'fK'],[C(300,58,3),'fK'],['M307 58V136','m'],['M307 136v10a11 11 0 1 1-13 11','r'],[C(196,224,3)],[C(218,224,3)],[C(240,224,3)],[C(164,152,3)],[C(164,172,3)],[C(164,192,3)]],
   /* Arduino builds: a line follower */
   [['M22 238C104 238 70 118 164 118S262 226 322 196S372 92 374 40','tape'],[R(112,82,98,72,12),'fB'],[R(126,66,34,14,4),'fK'],[R(126,156,34,14,4),'fK'],[R(212,94,11,48,4),'fR'],[C(217,106,2),'fW'],[C(217,118,2),'fW'],[C(217,130,2),'fW'],[R(130,98,52,40,4),'fG'],[R(152,108,16,20,2),'fK'],[R(124,102,12,12,2),'fS']],
   /* Robocon: a ball shooter. Two motors spin two wheels, the ball is squeezed out between them, a third motor sets the angle */
   SHOOTER,
   /* IoT and embedded: a card on the RFID reader */
   [[R(64,136,176,126,14),'fS'],[R(84,156,136,86,10),'b'],[R(98,170,108,58,7),'b'],[R(112,184,80,30,5),'b'],[R(206,52,142,90,10),'fB'],[R(226,82,28,22,4),'fY'],['M226 93h28'],['M280 118h48'],[A(206,150,34,-168,-102),'m'],[A(206,150,52,-168,-102),'m'],[A(206,150,70,-168,-102),'m']],
   /* e-Yantra: UR5 and the marked boxes */
   [[R(78,238,64,24,4),'fS'],[L(110,220,19,158,96,15),'fS'],[L(158,96,14,276,126,11),'fS'],[C(158,96,7),'fB'],[C(110,220,9),'fB'],[L(276,126,11,276,160,9),'fS'],[C(276,126,5),'fB'],[R(256,170,40,8,3),'fK'],[R(248,180,56,54,3),'fY'],[R(261,192,30,30,1),'fK'],[R(267,198,6,6),'fW'],[R(279,204,6,6),'fW'],[R(267,210,12,6),'fW'],[R(330,208,54,54,3),'fY'],[R(343,220,30,30,1),'fK'],[R(355,226,6,12),'fW'],[R(349,238,6,6),'fW']],
   /* Going deeper: a differential-drive base, from above */
   [['M190 104C190 40 236 22 300 22S378 60 378 112','m dash'],[R(128,92,124,148,22),'fS'],[R(100,122,24,74,8),'fK'],[R(256,122,24,74,8),'fK'],['M124 159h132'],[R(136,144,38,30,4),'fY'],[R(206,144,38,30,4),'fY'],[R(168,186,44,30,4),'fG'],[C(190,228,6),'fS']],
   /* IIT Bombay: the oscilloscope */
   [[R(56,58,288,186,14),'fS'],[R(76,80,178,122,6),'fK'],[fin(86,182,40,52,4),'y'],[fin(86,142,40,44,4),'b'],[C(284,98,13),'fS'],['M284 98v-9'],[C(320,98,8),'fS'],[C(284,140,13),'fS'],['M284 140l7-6'],[C(320,140,8),'fS'],[C(282,186,7),'fY'],[C(306,186,7),'fB'],[R(80,244,34,10,3),'fK'],[R(286,244,34,10,3),'fK'],[C(96,222,6),'fS'],[C(122,222,6),'fS']],
   /* MechaMind Labs: an order that ends with a real robot */
   [[R(34,218,70,44,4),'fY'],[R(104,218,70,44,4),'fG'],[R(174,218,70,44,4),'fB'],[R(244,218,122,44,4),'fS'],[R(104,174,70,44,4),'fG'],[R(174,174,70,44,4),'fB'],[R(244,174,122,44,4),'fS'],[R(174,130,70,44,4),'fB'],[R(244,130,122,44,4),'fS']].concat(bot(305,130,.86)),
   /* The hardest stretch: the job by day, the builds at night */
   [[A(200,204,166,-166,-14),'m dash'],[C(78,76,19),'fY'],[ray,'dash'],['M330 54a25 25 0 1 0 17 40a21 21 0 0 1-17-40z','fU'],[R(84,206,232,9,3),'fS'],['M104 215v47'],['M296 215v47'],[R(118,152,72,46,4),'fS'],[R(126,160,56,30,2),'fB'],['M108 206l8-8h76l8 8']].concat(bot(252,206,.6)),
   /* Choosing one: a fork in the line */
   [['M200 262V170','wide'],['M200 170C200 116 112 128 112 62','m dash'],['M200 170C200 116 288 128 288 62','wide'],[R(105,46,14,14,3),'fS m'],[R(281,46,14,14,3),'fR r'],[R(170,196,10,24,4),'fK'],[R(220,196,10,24,4),'fK'],[R(178,180,44,60,13),'fW'],[R(183,185,34,50,9),'fR'],[C(200,202,8),'fK']],
   /* The SCARA cell */
   [[R(30,240,184,22,5),'fR'],[R(34,232,176,12,6),'fK'],[R(50,212,20,20,2),'fG'],[R(176,212,20,20,2),'fB'],[R(250,236,124,26,12),'fB'],[R(272,212,84,24,7),'fB'],['M286 70v142'],['M302 70v142'],['M326 70v142'],['M342 70v142'],[R(272,46,84,24,7),'fB'],[R(298,20,32,26,3),'fK'],[R(150,104,208,30,15),'fB'],[R(104,134,86,26,13),'fB'],[R(106,160,34,12,3),'fB'],['M108 172h-6v26l8 10v14h7v-20l-3-8v-22z','fW'],['M138 172h6v26l-8 10v14h-7v-20l3-8v-22z','fW'],[R(114,190,18,18,2),'fY']],
   /* Free for everyone: the self-docking robot */
   [['M52 262V122a12 12 0 0 1 12-12h22a14 14 0 0 1 14 14v138z','fB'],[R(78,190,16,34,2),'fW'],[R(82,196,8,8),'fK'],[R(82,210,8,8),'fK']].concat(bot(218,262,1.38),[['M318 252h66','m dash']]),
   /* Working in a team: a can from the right arm to the left */
   [[R(164,250,72,12,4),'fK'],[R(188,62,24,188,4),'fS'],[R(132,66,136,24,10),'fK'],[L(140,80,15,92,150,12),'fS'],[L(92,150,12,162,196,8),'fS'],[L(260,80,15,308,150,12),'fS'],[L(308,150,12,238,196,8),'fS'],[C(140,80,6),'fB'],[C(260,80,6),'fB'],[C(92,150,5),'fB'],[C(308,150,5),'fB'],[R(188,176,24,42,5),'fR'],['M168 186h18v5h-14M170 208h16v-5h-12','k'],['M232 186h-18v5h14M230 208h-16v-5h12','k']],
   /* Next: the foundations under the tools */
   bot(200,140,.94).concat([['M60 140h280'],['M60 180h280M60 220h280M60 140v40M130 140v40M200 140v40M270 140v40M340 140v40M95 180v40M165 180v40M235 180v40M305 180v40M60 220v42M130 220v42M200 220v42M270 220v42M340 220v42','b dash']])
  ];
  var NS='http://www.w3.org/2000/svg',head=document.querySelector('#story .sec-head'),ch=[].slice.call(document.querySelectorAll('.chapter'));
  if(!head||!ch.length)return;
  var room=matchMedia('(min-width:1001px) and (min-height:700px)');
  var calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
  var box=document.createElement('div');box.className='plot';box.setAttribute('aria-hidden','true');
  box.innerHTML='<svg viewBox="0 0 400 270" focusable="false"><g class="sk off"></g><path class="bar" d="M0 0H400"/><g class="car"><rect x="-13" y="-8" width="26" height="16" rx="4"/><circle r="3.4"/></g></svg>';
  head.appendChild(box);
  var sk=box.querySelector('.sk'),bar=box.querySelector('.bar'),car=box.querySelector('.car'),now=-2,raf=0,px=386,py=262;
  function pen(x,y){px=x;py=y;bar.setAttribute('transform','translate(0 '+y.toFixed(1)+')');car.setAttribute('transform','translate('+x.toFixed(1)+' '+y.toFixed(1)+')')}
  pen(px,py);
  function glide(x,y,then){var x0=px,y0=py,d=Math.hypot(x-x0,y-y0),T=Math.max(60,d*.9),t0=0;(function f(t){if(!t){raf=requestAnimationFrame(f);return}t0=t0||t;var k=Math.min(1,(t-t0)/T);k=k*k*(3-2*k);pen(x0+(x-x0)*k,y0+(y-y0)*k);if(k<1)raf=requestAnimationFrame(f);else then&&then()})(0)}
  /* parts marked with a letter live in a group that can turn: L launcher, U and D its wheels, P the angle motor's pinion, T the predicted flight */
  function build(i,host){host=host||sk;host.textContent='';var g={},el=function(n,p){return p.appendChild(document.createElementNS(NS,n))};
    if(i===2){g.T=el('g',host);g.b=el('g',host);g.L=el('g',host);g.U=el('g',g.L);g.D=el('g',g.L);g.F=el('g',host);g.P=el('g',host)}
    var ps=(S[i]||[]).map(function(s){var p=document.createElementNS(NS,'path');p.setAttribute('d',s[0]);p.setAttribute('class',s[1]||'');(g[s[2]]||(i===2?g.F:host)).appendChild(p);if(s[2]&&s[2]!=='T')p._m=s[2];return p});
    if(i===2){host.insertBefore(g.F,g.b);g.ps=ps;g.L.appendChild(g.U);g.L.appendChild(g.D);pose(g,G.lo,0);host._g=g}
    return ps}
  var PIN=[56,183];
  function pose(g,t,spin){var d=-t*180/Math.PI;g.t=t;
    g.L.setAttribute('transform','translate('+G.P+') rotate('+d.toFixed(2)+')');
    g.U.setAttribute('transform','rotate('+(-spin).toFixed(1)+' '+G.wx+' '+-G.wy+')');g.D.setAttribute('transform','rotate('+spin.toFixed(1)+' '+G.wx+' '+G.wy+')');
    g.P.setAttribute('transform','translate('+PIN+') rotate('+(-d*45/9.5).toFixed(1)+')')}
  function where(p,q){if(!p._m)return q;if(p._m==='P')return {x:PIN[0]+q.x,y:PIN[1]+q.y};var c=Math.cos(G.lo),s=Math.sin(G.lo);return {x:G.P[0]+q.x*c+q.y*s,y:G.P[1]-q.x*s+q.y*c}}
  /* fire: feed a ball into the wheels, let it fly the real parabola, drop it through the net, then set the other angle and do it again */
  function fire(host){
    var g=host._g,n=0,t0=0,spin=0,last=0,ph='wait',id=0,from=G.lo,to=G.lo,stop=false,tp=g.T.firstChild,b=document.createElementNS(NS,'path');b.setAttribute('d',C(0,0,G.B));b.setAttribute('class','fY');g.b.appendChild(b);b.style.display='none';
    var q=[].filter.call(g.L.children,function(e){return e.getAttribute('class')==='fY'}).slice(-2),f0=q[0],f1=q[1];
    function put(x,y,o){b.style.display='';b.setAttribute('transform','translate('+x.toFixed(1)+' '+y.toFixed(1)+')');b.style.opacity=o===undefined?1:o}
    function next(p,t){ph=p;t0=t}
    function f(t){if(stop)return;id=requestAnimationFrame(f);if(!last){last=t0=t}var dt=Math.min(50,t-last),e=(t-t0)/1000;last=t;
      spin+=dt*(ph==='wait'?.35+Math.min(1,e/.8)*.75:ph==='feed'?1.1:.9)*.9;
      if(ph==='wait'&&e>.9)next('feed',t);
      else if(ph==='feed'){var k=Math.min(1,e/.34),x=-24+k*k*(G.mz+24);f0.setAttribute('transform','translate('+(x+24).toFixed(1)+' 0)');if(k===1){f0.style.display='none';next('fly',t)}}
      else if(ph==='fly'){var X=G.hoop[0]-10-G.P[0]-G.mz*Math.cos(g.t),v=Math.cos(g.t)*400,xx=Math.min(X,v*e),p=G.at(g.t,xx);put(p[0],p[1]);if(xx>=X)next('net',t)}
      else if(ph==='net'){var y=G.hoop[1]+Math.min(162,20*e+300*e*e);put(G.hoop[0]-11,y,y>240?Math.max(0,(262-y)/22):1);if(y>=253){b.style.display='none';from=g.t;n++;to=n%2?G.hi:G.lo;next('tilt',t)}}
      else if(ph==='tilt'){var m=Math.min(1,e/1.15);m=m*m*(3-2*m);var a=from+(to-from)*m;pose(g,a,spin);tp.setAttribute('d',G.path(a));f0.style.display='';f0.setAttribute('transform','translate('+(-17*(1-m)).toFixed(1)+' 0)');f1.setAttribute('transform','translate('+(-14*(1-m)).toFixed(1)+' 0)');if(m===1)next('wait',t);return}
      pose(g,g.t,spin)}
    id=requestAnimationFrame(f);
    return function(){stop=true;cancelAnimationFrame(id);b.remove()}
  }
  var armed=false,inView=false,off=null;
  function run(){if(armed&&inView&&!off&&!calm&&!document.hidden)off=fire(sk)}
  function halt(){armed=false;if(off){off();off=null}}
  function show(i){
    if(i===now)return;now=i;cancelAnimationFrame(raf);halt();sk.classList.add('off');
    setTimeout(function(){if(now!==i)return;
      var ps=build(i);sk.classList.remove('off','wet');
      if(!ps.length){calm||glide(386,262);return}
      if(calm)return;
      sk.classList.add('wet');
      var len=ps.map(function(p){var l=p.getTotalLength(),d=p.classList.contains('dash');p._d=d;if(d)p.style.opacity=0;else{p.style.strokeDasharray=l+' '+(l+8);p.style.strokeDashoffset=l;p.style.visibility='hidden'}return l}),sum=len.reduce(function(a,b){return a+b},0),T=Math.min(1900,700+sum*.35),n=0,t0=0;
      var at=where(ps[0],ps[0].getPointAtLength(0));
      glide(at.x,at.y,function step(){raf=requestAnimationFrame(function f(t){
        t0=t0||t;var s=Math.min(1,(t-t0)/T);s=s<.5?2*s*s:1-Math.pow(-2*s+2,2)/2;s*=sum;
        var a=0;n=0;while(n<ps.length-1&&a+len[n]<s){done(ps[n]);a+=len[n++]}
        var p=ps[n],l=Math.min(len[n],s-a),q=where(p,p.getPointAtLength(l));
        if(p._d)p.style.opacity=l/len[n];else{p.style.visibility='';p.style.strokeDashoffset=len[n]-l}
        pen(q.x,q.y);
        if(s<sum)raf=requestAnimationFrame(f);else{ps.forEach(done);sk.classList.remove('wet');glide(386,262);armed=i===2;run()}
      })});
    },calm?0:200);
  }
  function done(p){p.style.cssText=''}
  /* the chapter the robot is in: the last one whose waypoint is above it */
  function pick(){var y=innerHeight*.58+24,i=0;for(var j=0;j<ch.length;j++)if(ch[j].getBoundingClientRect().top<y)i=j;return i}
  if(!('IntersectionObserver' in window)){show(0);return}
  function look(){var b=head.getBoundingClientRect();if(room.matches&&b.bottom>0&&b.top<innerHeight)show(pick())}
  room.addEventListener('change',look);
  new IntersectionObserver(look,{rootMargin:'-20% 0px -20% 0px'}).observe(head);
  new IntersectionObserver(function(e){inView=e[e.length-1].isIntersecting;if(inView){if(now===2&&!sk.classList.contains('wet'))run()}else if(off){off();off=null;build(2)}}).observe(box);
  /* smaller screens have no plotter, so this one drawing sits in its own chapter */
  (function(){var c=ch[2];if(!c)return;var f=document.createElement('div'),stop=null;f.className='plot-in';f.setAttribute('aria-hidden','true');f.innerHTML='<svg viewBox="20 8 340 260" focusable="false"><g class="sk"></g><path class="m" d="M24 262.500H356"/></svg>';c.lastElementChild.appendChild(f);var h=f.querySelector('.sk');build(2,h);
    if(!calm)new IntersectionObserver(function(e){if(e[e.length-1].isIntersecting){if(!stop)stop=fire(h)}else if(stop){stop();stop=null;build(2,h)}},{threshold:.2}).observe(f)})();
  var io=new IntersectionObserver(look,{rootMargin:'-60% 0px -39% 0px'});ch.forEach(function(c){io.observe(c)});
})();

/* The SPI clock from the bench photo: a square wave into breadboard capacitance. The slider sets how much of it there is. */
(function(){
 var sc=document.querySelector('.scope');if(!sc)return;
 var tr=sc.querySelector('.trace'),id=sc.querySelector('.ideal'),inp=sc.querySelector('input'),H=63,top=38,bot2=152,d='M-20 '+bot2;
 for(var i=0;i<4;i++)d+='H'+(i*126+20)+'V'+top+'H'+(i*126+20+H)+'V'+bot2;id.setAttribute('d',d+'H524');
 /* steady state of a square wave into an RC line; k = time constant in half periods */
 function draw(v){var k=.004+Math.pow(v/100,1.7)*1.15,e=Math.exp(-1/k),lo=e/(1+e),hi=1/(1+e),o='';
  for(var x=-20;x<=524;x+=1.5){var u=(x-20)/H,n=Math.floor(u),f=u-n,q=Math.exp(-f/k),y=(n&1)?hi*q:1-(1-lo)*q;o+=(o?'L':'M')+x.toFixed(1)+' '+(bot2-(bot2-top)*y).toFixed(1)}tr.setAttribute('d',o)}
 draw(+inp.value);
 var used=false;inp.addEventListener('input',function(){used=true;draw(+inp.value)});
 if(matchMedia('(prefers-reduced-motion: reduce)').matches||!('IntersectionObserver' in window))return;
 var end=+inp.value;inp.value=0;draw(0);
 new IntersectionObserver(function(es,io){if(!es[0].isIntersecting)return;io.disconnect();var t0=0;requestAnimationFrame(function f(t){if(used)return;t0=t0||t;var k=Math.min(1,Math.max(0,(t-t0-500)/1500));k=k*k*(3-2*k);inp.value=end*k;draw(end*k);if(k<1)requestAnimationFrame(f)})},{threshold:.6}).observe(sc);
})();
