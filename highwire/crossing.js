const el=id=>document.getElementById(id);
const canvas=el('scene'), ctx=canvas.getContext('2d'), music=el('score');
const backdrop=new Image();
backdrop.src=new URL('afterglow.webp',import.meta.url).href;
const LENGTH=240, DURATION=192, STEP=1/120;
const CAMERA_DISTANCE=8.8, POLE_HALF_LENGTH=2.55;
const gusts=[[12,0.76],[30,-0.9],[49,0.92],[67,-0.83],[84,1.06],[99,-1.1],[116,0.91],[130,-1.04],[147,1.12],[163,-0.96],[176,1.05],[185,-1.22]];
let phase='ready', time=0, angle=0, speed=0, pole=0, fallTime=0, width=1,height=1;
let authorized=false;
const inputs=new Map();
const STRIDE=.42, STEP_TIME=.34;
let feet=[-STRIDE/2,STRIDE/2], swing=null, lift=[0,0], lastAudio=0;
let landingAt=0, dip=0, weight=0;
let cadenceStarted=false;
function movement(){
 const actions=[...inputs.values()];
 return Number(actions.includes('walk'))-Number(actions.includes('back'));
}
function stepWalker(){
 if(!swing){
  const direction=movement();
  if(!direction || (travel<=0 && direction<0))return;
  const foot=(feet[0]-feet[1])*direction<=0?0:1;
  swing={foot,from:feet[foot],to:feet[1-foot]+direction*STRIDE,progress:0};
 }
 const step=swing;
 step.progress=Math.min(1,step.progress+STEP/STEP_TIME);
 const u=step.progress, blend=u*u*(3-2*u);
 feet[step.foot]=step.from+(step.to-step.from)*blend;
 lift[step.foot]=.14*Math.sin(Math.PI*u)**1.4;
 // The hips carry forward between steps while the trailing boot accelerates past them.
 const transfer=u-.24*Math.sin(2*Math.PI*u)/(2*Math.PI);
 const hipZ=(feet[1-step.foot]+step.from+(step.to-step.from)*transfer)/2;
 travel=clamp(hipZ,0,LENGTH);
 const arc=Math.sin(Math.PI*u);
 dip=.035*arc;
 weight=(step.foot===0?1:-1)*.048*arc;
 if(u===1){lift[step.foot]=0;swing=null}
}
function clearInputs(){
 inputs.clear();
 for(const button of document.querySelectorAll('#controls button'))button.classList.remove('held');
}
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
function wind(t){
 return gusts.reduce((sum,[peak,strength])=>{
  const distance=Math.abs(t-peak);
  return sum+(distance<4?strength*(1+Math.cos(distance*Math.PI/4))/2:0);
 },0);
}
function advance(){
 stepWalker();
 const input=clamp([...inputs.values()].reduce((a,b)=>a+(typeof b==='number'?b:0),0),-1,1);
 const section=travel/LENGTH;
 pole+=(input-pole)*STEP*4.3;
 const gust=wind(time);
 const gustForce=gust*(1.3+.36*section+.23*Math.sin(time*3.1));
 const sway=.16*Math.sin(time*1.43)+.11*Math.sin(time*2.53)+weight*4.8;
 const instability=(swing?1.85:1.25)+.55*section;
 speed+=(instability*angle+gustForce+sway+2.9*pole-(swing?1.02:1.5)*speed)*STEP;
 angle+=speed*STEP;time+=STEP;
 if(travel>=LENGTH && !swing){land();return}
 if(Math.abs(angle)>.79){phase='fall';fallTime=performance.now();music.pause();clearInputs();el('controls').hidden=true}
}
function result(won){
 phase=won?'won':'lost';inputs.clear();el('controls').hidden=true;
 el('title').textContent=won?'Crossing complete':'Off the wire';
 el('copy').textContent=won?'Both feet on stone. You crossed all '+LENGTH+' meters.':Math.floor(travel)+' meters across. Hold the opposite side as the walker begins to lean.';
 el('start').textContent=won?'Cross again':'Try again';el('panel').hidden=false;
}
async function start(){
 if(!authorized||el('start').disabled)return;
 el('start').disabled=true;el('status').textContent='';inputs.clear();
 travel=time=angle=speed=pole=dip=weight=lastAudio=0;
 feet=[-STRIDE/2,STRIDE/2];lift=[0,0];swing=null;
 cadenceStarted=false;music.volume=1;music.currentTime=0;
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
const keys={ArrowLeft:-1,KeyA:-1,ArrowRight:1,KeyD:1,KeyW:'walk',ArrowUp:'walk',KeyS:'back',ArrowDown:'back'};
window.addEventListener('keydown',e=>{if(phase==='walk'&&keys[e.code]){e.preventDefault();inputs.set(e.code,keys[e.code])}});
window.addEventListener('keyup',e=>inputs.delete(e.code));
for(const btn of document.querySelectorAll('#controls button')){
 btn.onpointerdown=e=>{if(phase!=='walk')return;btn.setPointerCapture(e.pointerId);btn.classList.add('held');inputs.set(e.pointerId,btn.dataset.action||Number(btn.dataset.side))};
 btn.onlostpointercapture=btn.onpointerup=btn.onpointercancel=e=>{inputs.delete(e.pointerId);btn.classList.remove('held')};
}
function pause(){
 clearInputs();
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
 const rim=[],ledge=[],base=[],count=13,center=z+1.9*dir;
 for(let i=0;i<count;i++){
  const a=i*2*Math.PI/count,r=1.80+.17*Math.sin(i*4.1+.8);
  const x=r*Math.cos(a),offset=r*1.22*Math.sin(a);
  rim.push([x,-.045-.046*(1+Math.sin(i*2.5)),center+offset]);
  ledge.push([x*.96+.09,-.51-.26*(1+Math.sin(i*4.7)),center+offset*.96]);
  base.push([x*.66-.16,-3.1-.85*(1+Math.cos(i*2.3)),center+offset*.78]);
 }
 const face=(points,tone)=>path(points.map(p=>project(...p)),tone);
 const order=rim.map((p,i)=>({i,depth:(p[2]+rim[(i+1)%count][2])*.819-(p[0]+rim[(i+1)%count][0])*.574})).sort((a,b)=>b.depth-a.depth);
 const facets=['#404049','#30323c','#494950','#3c3c44','#383843'];
 const strata=['#57545b','#4b4951','#626066','#524e54'];
 const between=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
 const fissures=['#373740','#34363e','#404049','#3c3d46'];
 for(const {i} of order){
  const j=(i+1)%count;
  face([base[i],base[j],[-.22,-14,center+.4]],facets[(i+2)%5]);
  face([ledge[i],ledge[j],base[j],base[i]],facets[i%5]);
  face([rim[i],rim[j],ledge[j],ledge[i]],strata[i%4]);
  // Fracture planes and sediment bands follow the local surface of each facet.
  const at=(u,v)=>between(between(ledge[i],ledge[j],u),between(base[i],base[j],u),v);
  const split=.25+.12*Math.sin(i*2.8);
  face([at(split,0),at(split+.13,.28),at(split+.08,.54),at(split+.21,.78),at(split+.08,.64),at(split+.025,.49)],fissures[i%4]);
  for(let band=0;band<3;band++){
   const level=.17+band*.235, rise=.06*Math.sin(i+band);
   face([at(.02,level),at(.52,level+rise),at(.91,level+rise*.7),at(.67,level+.024+rise),at(.12,level+.019)],'rgba(179,165,166,.115)');
  }
  const edge=between(rim[i],rim[j],.76), low=between(ledge[i],ledge[j],.41);
  face([between(rim[i],rim[j],.19),edge,between(edge,low,.43),between(rim[i],low,.25)],'rgba(226,203,180,.095)');
 }
 const crown=[-.14,-.012,center];
 for(const {i} of order)face([rim[i],rim[(i+1)%count],crown],['#696468','#716b6d','#766f71','#706969'][i%4]);
 for(const {i} of order){
  const j=(i+1)%count, inner=between(crown,rim[i],.40+.16*Math.sin(i));
  const start=between(rim[i],rim[j],.34),turn=between(start,inner,.44);
  face([start,between(rim[i],rim[j],.365),turn,inner,between(turn,rim[j],.018)],'#605c61');
  const flake=between(crown,rim[j],.69);
  face([flake,between(flake,rim[j],.28),between(flake,rim[i],.13)],'#82797a');
 }
 const pin=project(0,.02,z), top=project(0,.105,z);
 path([pin,top],'#c0a380',Math.max(1,Math.hypot(pin[0]-top[0],pin[1]-top[1])*.55));
 if(dir===1){
  const foot=project(-.62,0,center+.35),lamp=project(-.62,.83,center+.35);
  const h=Math.hypot(foot[0]-lamp[0],foot[1]-lamp[1]),radius=clamp(h*.16,1,8);
  path([foot,lamp],'#393941',Math.max(1,h*.068));
  const glow=ctx.createRadialGradient(...lamp,0,...lamp,radius*3.8);
  glow.addColorStop(0,'rgba(255,196,120,.60)');glow.addColorStop(1,'rgba(255,196,120,0)');
  ctx.fillStyle=glow;ctx.fillRect(lamp[0]-radius*4,lamp[1]-radius*4,radius*8,radius*8);
  ctx.fillStyle='#ffe0a1';ctx.beginPath();ctx.arc(...lamp,radius*.55,0,Math.PI*2);ctx.fill();
 }
}
function panel(points,color,rounding=.23){
 const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
 ctx.fillStyle=color;ctx.beginPath();
 for(let i=0;i<points.length;i++){
  const p=points[i],before=points[(i+points.length-1)%points.length],after=points[(i+1)%points.length];
  const entry=mix(p,before,rounding),exit=mix(p,after,rounding);
  if(i===0)ctx.moveTo(...entry);else ctx.lineTo(...entry);
  ctx.quadraticCurveTo(...p,...exit);
 }
 ctx.closePath();ctx.fill();
}
function tapered(a,b,r,s,color){
 const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy)||1;
 const x=-dy/length,y=dx/length;
 panel([[a[0]+x*r,a[1]+y*r],[b[0]+x*s,b[1]+y*s],
  [b[0]+dx/length*s,b[1]+dy/length*s],[b[0]-x*s,b[1]-y*s],
  [a[0]-x*r,a[1]-y*r],[a[0]-dx/length*r,a[1]-dy/length*r]],color,.32);
}
function walker(){
 const z=travel,y=sag(z),landing=finishEase(),fallSign=Math.sign(angle);
 const drop=Math.min(fall,6),tilt=angle*(1-landing)+fallSign*Math.min(.9,drop*.32);
 const stepPhase=swing?swing.progress:0,direction=swing?Math.sign(swing.to-swing.from):0;
 const push=Math.sin(stepPhase*Math.PI)**2;
 const bob=-dip*.70+Math.sin(time*2.65)*.005;
 const twist=weight*1.7;
 const sway=lateral(z)+weight+fallSign*drop*.32;
 const gust=wind(time);
 const body=(x,h,d)=>project(sway+x+h*Math.sin(tilt)*.78,
  y+h*Math.cos(tilt*.66)+bob-fall,z+d+x*twist+h*(.030*direction*push));
 const px=Math.min(width*.88,height*1.12)/CAMERA_DISTANCE;
 const shape=(pts,col,r)=>panel(pts.map(p=>body(...p)),col,r);
 const ball=(p,rx,ry,col)=>{
  ctx.beginPath();ctx.ellipse(...p,rx*px,ry*px,0,0,2*Math.PI);ctx.fillStyle=col;ctx.fill();
 };
 for(let foot=0;foot<2;foot++){
  const side=foot*2-1;
  const settling=feet[foot]<LENGTH && landing>0?landing*landing*(3-2*landing):0;
  const footZ=feet[foot]+settling*(LENGTH+.06-feet[foot]),dz=footZ-z;
  const hipY=.73*Math.cos(tilt*.66)+bob;
  const ankleY=sag(footZ)-y+.065+lift[foot]+.085*Math.sin(Math.PI*settling);
  const dy=ankleY-hipY,reach=Math.hypot(dy,dz)||1;
  const bend=Math.sqrt(Math.max(0,.373**2-(reach*.5)**2));
  const hipX=sway+side*.086+.73*Math.sin(tilt)*.78;
  const ankleX=lateral(footZ)+side*.014+fallSign*drop*.32;
  const knee=project((hipX+ankleX)/2+side*.025,y+(hipY+ankleY)/2+bend*dz/reach-fall,z+dz*.5-bend*dy/reach);
  const ankle=project(ankleX,y+ankleY-fall,footZ);
  tapered(body(side*.086,.73,0),knee,px*.080,px*.056,foot?'#435567':'#293947');
  tapered(knee,ankle,px*.057,px*.039,foot?'#556773':'#374751');
  const pitch=swing?.foot===foot?-Math.sin(2*Math.PI*stepPhase)*.48*direction:0;
  const boot=(h,d)=>project(ankleX,y+ankleY-fall+h*Math.cos(pitch)+d*Math.sin(pitch),footZ+d);
  panel([[.066,-.052],[.060,.039],[-.010,.074],[-.017,.15],[-.060,.15],[-.062,-.060]].map(p=>boot(...p)),foot?'#ab7957':'#805c49');
  path([boot(-.054,-.048),boot(-.057,.115),boot(-.047,.15)],'#352e32',Math.max(1,px*.016));
 }
 const tip=.37*pole+.29*tilt;
 const gripHeight=x=>.98-x*tip-.019*x*x-.28*landing;
 const polePoint=x=>body(x,gripHeight(x),.15);
 const pts=Array.from({length:25},(_,i)=>polePoint(POLE_HALF_LENGTH*(i/12-1)));
 path(pts,'#312932',Math.max(2.7,px*.039));path(pts,'#d7b389',Math.max(1.4,px*.023));
 for(const side of [-1,1]){
  for(const d of [.42,2.38])path([polePoint(side*d),polePoint(side*(d+.09))],'#896e5e',Math.max(1.8,px*.031));
 }
 const arm=side=>{
  const hand=polePoint(side*.365);
  const elbow=body(side*(.265+.035*Math.abs(tilt)),.89-side*.13*tip,-.023);
  tapered(body(side*.153,1.13,.014),elbow,.071*px,.054*px,side<0?'#805742':'#c68a59');
  tapered(elbow,hand,.053*px,.035*px,side<0?'#ac7851':'#e2a76e');
  ball(hand,.046,.043,'#684c3f');
 };
 arm(-1);
 shape([[-.14,1.16,.02],[.12,1.18,.01],[.21,1.08,0],[.15,.90,-.015],[.18,.69,-.07],[-.16,.67,-.10],[-.19,.79,-.09],[-.18,1.06,-.04]],'#b97e53');
 shape([[-.16,1.12,-.045],[-.07,1.15,-.08],[-.04,.74,-.12],[-.16,.69,-.10],[-.19,.81,-.09]],'#8e5c49');
 shape([[-.16,1.13,-.04],[0,1.19,-.06],[.16,1.15,0],[.19,1.09,.04],[.06,1.05,-.07],[-.16,1.02,-.07]],'#d9a273');
 shape([[-.13,1.07,-.08],[.065,1.095,-.105],[.108,1.018,-.13],[.09,.858,-.14],[-.11,.835,-.135],[-.15,.92,-.12]],'#46585a');
 shape([[-.14,1.067,-.125],[.064,1.09,-.143],[.083,1.015,-.15],[-.035,.986,-.16],[-.14,1.004,-.14]],'#71837d');
 shape([[-.04,1.01,-.163],[-.011,1.014,-.163],[-.012,.955,-.157],[-.039,.95,-.157]],'#d9b385',.08);
 arm(1);
 shape([[-.075,1.25,0],[.063,1.30,.04],[.116,1.28,.078],[.12,1.249,.127],[.102,1.24,.152],[.094,1.212,.11],[.034,1.183,.08],[-.074,1.205,-.014]],'#dbab8a',.22);
 ball(body(.086,1.249,.025),.024,.031,'#bb846c');
 shape([[-.113,1.257,-.043],[-.10,1.361,-.031],[-.035,1.405,-.05],[.055,1.391,-.002],[.116,1.337,.046],[.112,1.292,.082],[.022,1.273,.005],[-.075,1.245,-.063]],'#334b5b',.35);
 shape([[-.117,1.293,-.052],[-.009,1.313,-.052],[.113,1.326,.069],[.124,1.29,.077],[.008,1.272,-.033],[-.107,1.252,-.067]],'#6a818a');
 const flutter=Math.sin(time*4-z*.09)*(.018+.04*Math.abs(gust));
 const tailX=-.14+gust*.19;
 shape([[-.1,1.184,-.064],[.064,1.197,.041],[.090,1.154,.044],[-.05,1.129,-.07],[-.12,1.15,-.094]],'#f2bd6b');
 shape([[-.078,1.163,-.09],[-.12,1.16,-.18],[tailX,1.091+flutter,-.29],[tailX-.026,1.10+flutter*1.4,-.41],[tailX+.038,1.05+flutter,-.37],[-.07,1.078,-.19]],'#d99557');
}
function finishEase(){return phase==='won'?1:phase==='landing'?clamp((performance.now()-landingAt)/1200,0,1):0}
function lateral(z){
 return .10*wind(time+(z-travel)*.75)*Math.sin((z-travel)*1.4+time*3)*Math.sin(Math.PI*z/LENGTH);
}
function land(){
 phase='landing';landingAt=performance.now();clearInputs();el('controls').hidden=true;

}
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

 fall=phase==='fall'?Math.pow((performance.now()-fallTime)/330,2):phase==='lost'?12:0;
 if(backdrop.complete && backdrop.naturalWidth){
  const scale=Math.max(width/backdrop.naturalWidth,height/backdrop.naturalHeight)*1.045;
  const w=backdrop.naturalWidth*scale,h=backdrop.naturalHeight*scale;
  ctx.drawImage(backdrop,(width-w)*(.30+.12*travel/LENGTH),(height-h)*.38,w,h);
 }else{
  const sky=ctx.createLinearGradient(0,0,0,height);sky.addColorStop(0,'#373545');sky.addColorStop(.42,'#252936');sky.addColorStop(1,'#050609');ctx.fillStyle=sky;ctx.fillRect(0,0,width,height);
 }
 cliff(LENGTH,1);
 const rope=[];
 for(let z=Math.max(0,travel-8.2);z<LENGTH;z+=Math.max(.23,(z-travel)*.028)){
  rope.push(project(lateral(z),sag(z),z))
 }
 rope.push(project(0,0,LENGTH));path(rope,'#292b32',3);path(rope,'#c3a88d',1.35);
 if(travel<9)cliff(0,-1);
 drawWind();
 walker();
}
function frame(){
 if(phase==='walk'){
  // Repeat a score passage if the player lingers. Gust cues follow that passage.
  const clock=music.currentTime;
  if((clock>=188 && travel<LENGTH-5) || music.ended){
   music.currentTime=60;lastAudio=time=60;
   if(music.paused)music.play().catch(pause);
  }else{
   if(clock<lastAudio)time=clock;
   lastAudio=clock;
   while(phase==='walk' && time+STEP<=clock+.00001)advance();
  }
  el('meter').textContent=Math.min(LENGTH,Math.floor(travel))+' / '+LENGTH+' m';
  const strength=wind(time);el('wind').textContent=Math.abs(strength)>.2?(strength>0?'Wind →':'← Wind'):'';
 }
 if(phase==='landing'){
  const elapsed=(performance.now()-landingAt)/1000;
  if(!cadenceStarted){
   music.volume=clamp(1-elapsed/.15,0,1);
   if(elapsed>=.15){
    music.currentTime=DURATION-2;cadenceStarted=true;
    if(music.paused)music.play().catch(()=>result(true));
   }
  }else{
   music.volume=clamp((elapsed-.15)/.2,0,1);
   if(music.ended)result(true);
  }
 }
 if(phase==='fall'&&performance.now()-fallTime>880)result(false);
 draw();requestAnimationFrame(frame);
}
resize();requestAnimationFrame(frame);gate();
