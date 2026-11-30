const el=id=>document.getElementById(id);
const canvas=el('scene'), ctx=canvas.getContext('2d'), music=el('score');
const LENGTH=240, DURATION=192, STEP=1/120;
const CAMERA_DISTANCE=8.8, POLE_HALF_LENGTH=2.55;
const gusts=[[12,0.76],[30,-0.9],[49,0.92],[67,-0.83],[84,1.06],[99,-1.1],[116,0.91],[130,-1.04],[147,1.12],[163,-0.96],[176,1.05],[185,-1.22]];
let phase='ready', time=0, angle=0, speed=0, pole=0, fallTime=0, width=1,height=1;
let authorized=false;
const inputs=new Map();
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
function wind(t){
 return gusts.reduce((sum,[peak,strength])=>{
  const distance=Math.abs(t-peak);
  return sum+(distance<4?strength*(1+Math.cos(distance*Math.PI/4))/2:0);
 },0);
}
function advance(){
 const input=clamp([...inputs.values()].reduce((a,b)=>a+b,0),-1,1);
 pole+=(input-pole)*STEP*5;
 const force=wind(time)+.075*Math.sin(time*2.8);
 speed+=(.64*angle+force+1.65*pole-1.9*speed)*STEP;
 angle+=speed*STEP;time+=STEP;
 if(Math.abs(angle)>.97){phase='fall';fallTime=performance.now();music.pause();inputs.clear();el('controls').hidden=true}
}
function result(won){
 phase=won?'won':'lost';inputs.clear();el('controls').hidden=true;
 el('title').textContent=won?'Crossing complete':'Off the wire';
 el('copy').textContent=won?'Both feet on stone. You crossed all '+LENGTH+' meters.':Math.floor(time*LENGTH/DURATION)+' meters across. Hold the opposite side as the walker begins to lean.';
 el('start').textContent=won?'Cross again':'Try again';el('panel').hidden=false;
}
async function start(){
 if(!authorized||el('start').disabled)return;
 el('start').disabled=true;el('status').textContent='';inputs.clear();
 time=angle=speed=pole=0;music.currentTime=0;
 try{await music.play();phase='walk';el('panel').hidden=true;el('controls').hidden=false;el('hud').hidden=false;el('meter').textContent='0 / '+LENGTH+' m'}
 catch{el('status').textContent='Couldn’t play the score. Tap to retry.'}
 finally{el('start').disabled=false}
}
async function gate(){
 try{
  const {data}=await criloDB.auth.getUser(),id=data.user?.id;
  if(!id)throw Error('Sign in to the Crilo owner account to playtest.');
  const result=await criloDB.from('profiles').select('id,is_owner').eq('id',id).maybeSingle();
  if(result.error||!result.data?.is_owner)throw Error('This playtest requires the Crilo owner account.');
  authorized=true;music.preload='auto';music.load();el('start').disabled=false;el('start').textContent='Begin crossing';
  criloDB.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||(session?.user&&session.user.id!==id))location.replace('/test-games.html')});
 }catch(error){el('start').hidden=true;el('status').textContent=error.message||'Couldn’t verify playtest access.'}
}
el('start').onclick=start;
el('sound').onclick=()=>{music.muted=!music.muted;el('sound').textContent=music.muted?'Sound off':'Sound on';el('sound').setAttribute('aria-pressed',String(!music.muted))};
const keys={ArrowLeft:-1,KeyA:-1,ArrowRight:1,KeyD:1};
window.addEventListener('keydown',e=>{if(phase==='walk'&&keys[e.code]){e.preventDefault();inputs.set(e.code,keys[e.code])}});
window.addEventListener('keyup',e=>inputs.delete(e.code));
for(const btn of document.querySelectorAll('[data-side]')){
 btn.onpointerdown=e=>{btn.setPointerCapture(e.pointerId);inputs.set(e.pointerId,Number(btn.dataset.side))};
 btn.onlostpointercapture=btn.onpointerup=btn.onpointercancel=e=>inputs.delete(e.pointerId);
}
function pause(){
 inputs.clear();
 if(phase!=='walk')return;
 music.pause();phase='paused';el('panel').hidden=false;el('controls').hidden=true;
 el('title').textContent='Paused';el('copy').textContent='Resume from this step.';el('start').textContent='Resume crossing';
}
el('start').onclick=async()=>{
 if(phase!=='paused')return start();
 try{await music.play();phase='walk';el('panel').hidden=true;el('controls').hidden=false}catch{el('status').textContent='Tap to resume the score.'}
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
window.addEventListener('blur',pause);
function resize(){
 width=canvas.clientWidth;height=canvas.clientHeight;const d=Math.min(devicePixelRatio||1,2);
 canvas.width=Math.round(width*d);canvas.height=Math.round(height*d);ctx.setTransform(d,0,0,d,0,0);
}
new ResizeObserver(resize).observe(canvas);
function sag(z){return -1.35*Math.sin(Math.PI*clamp(z/LENGTH,0,1))}
let travel=0,fall=0;
function project(x,y,z){
 const dz=z-travel, depth=.819*dz-.574*x, f=Math.min(width*.88,height*1.12);
 const scale=f/Math.max(1.1,CAMERA_DISTANCE+depth*.978-(y-sag(travel))*.208);
 return [width*.34+(.819*x+.574*dz)*scale,height*.58-((y-sag(travel))*.978+depth*.208)*scale];
}
function path(points,color,stroke=0){
 ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
 if(stroke){ctx.lineWidth=stroke;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=color;ctx.stroke()}
 else{ctx.closePath();ctx.fillStyle=color;ctx.fill()}
}
function cliff(z,dir){
 const ring=[],bottom=[],tones=['#273238','#192328','#354147','#1f2a30','#414c50','#212a31','#161d23'];
 for(let i=0;i<7;i++){
  const a=i*2*Math.PI/7,r=1.9+.32*Math.sin(i*6.8);
  const x=r*Math.cos(a),forward=z+dir*2.0+r*1.2*Math.sin(a);
  ring.push([x,-.08,forward]);bottom.push([x*.55,-3.7-.85*(i%3),forward+.4]);
 }
 const faces=ring.map((p,i)=>({i,depth:(p[2]+ring[(i+1)%7][2])*.819-(p[0]+ring[(i+1)%7][0])*.574})).sort((a,b)=>b.depth-a.depth);
 for(const {i} of faces){const j=(i+1)%7;
  path([bottom[i],bottom[j],[.1,-12,z+2*dir],bottom[i]].map(p=>project(...p)),tones[(i+1)%7]);
  path([ring[i],ring[j],bottom[j],bottom[i]].map(p=>project(...p)),tones[i]);
 }
 path(ring.map(p=>project(...p)),'#697575');
 const ringPt=project(0,.04,z);ctx.beginPath();ctx.arc(...ringPt,Math.max(1,Math.abs(project(.06,.04,z)[0]-ringPt[0])),0,Math.PI*2);ctx.strokeStyle='#c4ab83';ctx.lineWidth=2;ctx.stroke();
}
function walker(){
 const z=travel,y=sag(z),step=Math.sin(time*5.2),tilt=angle*(1-finishEase()), bob=.025*Math.abs(step);
 const body=(x,h,d)=>project(x+h*Math.sin(tilt)*.68,y+h*Math.cos(tilt*.5)+bob-fall,z+d);
 const rod=(a,b,color,r)=>path([body(...a),body(...b)],color,r);
 const px=Math.min(width*.88,height*1.12)/CAMERA_DISTANCE;
 const limb=(a,b,c,r)=>rod(a,b,c,Math.max(1,r*px));
 const stride=(1-finishEase())*.17*step;
 for(const side of [-1,1]){
  const d=side*stride;
  limb([side*.073,.64,0],[side*.08,.31,d*.55],'#293239',.107);
  limb([side*.08,.31,d*.55],[side*.027,.055+Math.max(0,d)*.42,d],'#414a50',.083);
  limb([side*.027,.055+Math.max(0,d)*.42,d],[side*.027,.045+Math.max(0,d)*.42,d+.11],'#bba186',.077);
 }
 const coat=[[-.13,1.01,0],[-.20,.57,-.055],[.19,.58,-.055],[.14,1.01,0]];
 path(coat.map(a=>body(...a)),'#648782');
 path([[-.13,.99,-.02],[.03,.90,-.10],[.05,.59,-.08],[-.19,.57,-.05]].map(a=>body(...a)),'#3f635e');
 const tip=.32*pole+.26*tilt;
 for(const side of [-1,1])limb([side*.13,.96,0],[side*.32,.79-side*.32*tip,.085],'#91a79b',.09);
 const vertices=[];
 for(let i=-10;i<=10;i++){const x=i*POLE_HALF_LENGTH/10;vertices.push(body(x,.82-x*tip-.022*x*x-.28*finishEase(),.10))}
 path(vertices,'#261d18',Math.max(3,px*.043));path(vertices,'#d4b88e',Math.max(1.5,px*.022));
 const head=body(0,1.13,.006);ctx.beginPath();ctx.arc(...head,px*.123,0,2*Math.PI);ctx.fillStyle='#c1a088';ctx.fill();
 path([[-.13,1.11,-.06],[-.11,1.24,-.02],[.025,1.29,.01],[.12,1.21,.055],[.1,1.14,0],[0,1.06,-.08]].map(a=>body(...a)),'#475752');
 path([[-.11,1.025,0],[.11,1.04,0],[.065,.99,-.05],[-.08,.98,-.1],[-.16+.08*wind(time),.92,-.27]].map(a=>body(...a)),'#d29460');
}
function finishEase(){return clamp((time-(DURATION-1.2))/1.2,0,1)}
// Stable particle lanes repeat with the score. Time stops advancing on pause.
function drawWind(){
 const gust=wind(time);
 const intensity=Math.abs(gust);
 if(intensity<.025)return;
 const direction=Math.sign(gust);
 const span=width+100;
 for(let i=0;i<48;i++){
  const depth=((i*37)%47)/47;
  const rate=(.23+.39*depth)*span;
  const progress=(time*rate+i*.618034*span)%span;
  const x=(direction>0?progress:span-progress)-50;
  const y=height*(.12+.79*((i*.754878)%1))+
    (3+depth*5)*Math.sin(time*1.7+i);
  const length=direction*(8+depth*23)*Math.min(width/420,1.8);
  ctx.strokeStyle='rgba(192,215,219,'+Math.min(.55,intensity*(.12+.30*depth))+')';
  ctx.lineWidth=.65+depth*.8;
  ctx.beginPath();ctx.moveTo(x-length,y+length*.09);
  ctx.quadraticCurveTo(x-length*.45,y+length*.035,x,y);
  ctx.stroke();
 }
}
function draw(){
 travel=phase==='ready'?0:clamp(time/DURATION,0,1)*LENGTH;
 fall=phase==='fall'?Math.pow((performance.now()-fallTime)/330,2):phase==='lost'?12:0;
 const g=ctx.createLinearGradient(0,0,0,height);g.addColorStop(0,'#263239');g.addColorStop(.44,'#121a20');g.addColorStop(.87,'#050709');g.addColorStop(1,'#020304');ctx.fillStyle=g;ctx.fillRect(0,0,width,height);
 for(let layer=0;layer<3;layer++){
  const pts=[[0,height]];
  for(let i=-1;i<=75;i++){const x=i/74;const n=x*11+layer*2.1+travel*.0009;
   pts.push([x*width,height*(.33+layer*.055+.045*Math.sin(n*2.2)+.035*Math.cos(n*3.4)+.013*Math.sin(n*13))])}
  pts.push([width,height]);path(pts,['#233036','#1a252b','#11191e'][layer]);
 }
 cliff(LENGTH,1);
 const rope=[];
 for(let z=Math.max(0,travel-8.2);z<LENGTH;z+=Math.max(.23,(z-travel)*.028)){
  const w=wind(time+(z-travel)*.75), shake=.10*w*Math.sin((z-travel)*1.4+time*3)*Math.sin(Math.PI*z/LENGTH);
  rope.push(project(shake,sag(z),z))
 }
 rope.push(project(0,0,LENGTH));path(rope,'#827d71',2);
 if(travel<9)cliff(0,-1);
 drawWind();
 walker();
}
function frame(){
 if(phase==='walk'){
  const target=Math.min(DURATION,music.currentTime);
  while(phase==='walk'&&time+STEP<=target+.00001)advance();
  if(phase==='walk'&&target>=DURATION-.001){time=DURATION;phase='landing';el('controls').hidden=true}
  el('meter').textContent=Math.min(LENGTH,Math.floor(time*LENGTH/DURATION))+' / '+LENGTH+' m';
  const strength=wind(time);el('wind').textContent=Math.abs(strength)>.2?(strength>0?'Wind →':'← Wind'):'';
 }
 if(phase==='landing'&&music.ended)result(true);
 if(phase==='fall'&&performance.now()-fallTime>880)result(false);
 draw();requestAnimationFrame(frame);
}
resize();requestAnimationFrame(frame);gate();
