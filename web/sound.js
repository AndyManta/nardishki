// Короткие звуки дерева и костей, синтезируемые на устройстве.
const defaults={enabled:true,volume:0.55};
function readPrefs(){
  try{
    const saved=JSON.parse(localStorage.getItem('nardi-sound')||'{}');
    return {enabled:typeof saved.enabled==='boolean'?saved.enabled:true,
      volume:Number.isFinite(saved.volume)?Math.max(0,Math.min(1,saved.volume)):defaults.volume};
  }catch{return {...defaults};}
}
export const soundPrefs=readPrefs();
let context=null, master=null, noise=null;

export function saveSoundPrefs(){
  try{localStorage.setItem('nardi-sound',JSON.stringify(soundPrefs));}catch{}
  if(master&&context)master.gain.setTargetAtTime(soundPrefs.enabled?soundPrefs.volume:0,context.currentTime,.025);
}

function setup(){
  if(context)return context;
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)return null;
  context=new Audio();
  master=context.createGain();
  master.gain.value=soundPrefs.enabled?soundPrefs.volume:0;
  const compressor=context.createDynamicsCompressor();
  compressor.threshold.value=-16;compressor.knee.value=18;
  compressor.ratio.value=3;compressor.attack.value=.004;compressor.release.value=.15;
  master.connect(compressor);compressor.connect(context.destination);
  noise=context.createBuffer(1,Math.ceil(context.sampleRate*.16),context.sampleRate);
  const samples=noise.getChannelData(0);
  let seed=7139;
  for(let i=0;i<samples.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    samples[i]=(seed/2147483648-1);
  }
  return context;
}

// Мобильные браузеры разрешают звук после первого касания или нажатия.
export function unlockSound(){
  if(!soundPrefs.enabled)return;
  try{
    const ctx=setup();
    if(ctx?.state==='suspended')void ctx.resume().catch(()=>{});
  }catch{}
}

function wood(at,{pitch=1,level=.22,body=1,pan=0}={}){
  const ctx=context;
  const output=ctx.createGain();
  let destination=master;
  if(ctx.createStereoPanner){
    const p=ctx.createStereoPanner();p.pan.value=pan;p.connect(master);destination=p;
  }
  output.gain.setValueAtTime(1,at);output.connect(destination);
  // Затухающие резонансы дают дереву плотный, короткий отклик.
  for(const [hz,amp,decay] of [[420,.55,.045],[790,.27,.030],[1370,.14,.018],[2190,.065,.012]]){
    const osc=ctx.createOscillator(), gain=ctx.createGain();
    osc.type='sine';osc.frequency.value=hz*pitch;
    gain.gain.setValueAtTime(.0001,at);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0002,level*amp*body),at+.0015);
    gain.gain.exponentialRampToValueAtTime(.0001,at+decay*body);
    osc.connect(gain);gain.connect(output);osc.start(at);osc.stop(at+decay*body+.01);
    osc.onended=()=>{osc.disconnect();gain.disconnect();};
  }
  const src=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), grit=ctx.createGain();
  src.buffer=noise;filter.type='bandpass';filter.frequency.value=1800*pitch;filter.Q.value=.8;
  grit.gain.setValueAtTime(Math.max(.0002,level*.24),at);
  grit.gain.exponentialRampToValueAtTime(.0001,at+.013);
  src.connect(filter);filter.connect(grit);grit.connect(output);
  src.start(at);src.stop(at+.018);
  src.onended=()=>{src.disconnect();filter.disconnect();grit.disconnect();};
  setTimeout(()=>{output.disconnect();if(destination!==master)destination.disconnect();},Math.ceil((at-ctx.currentTime+.18)*1000));
}

function play(kind){
  if(!context||context.state!=='running'||!soundPrefs.enabled||soundPrefs.volume===0)return;
  const t=context.currentTime+.008;
  const variation=()=>.96+Math.random()*.08;
  if(kind==='pick')wood(t,{pitch:1.16*variation(),level:.10,body:.7});
  if(kind==='place'){
    wood(t,{pitch:variation(),level:.30,body:1.15});
    wood(t+.024,{pitch:1.38,level:.07,body:.55,pan:.15});
  }
  if(kind==='return')wood(t,{pitch:.85,level:.09,body:.75});
  if(kind==='dice'){
    const hits=[0,.036,.073,.117,.164,.221,.284,.345];
    hits.forEach((offset,i)=>wood(t+offset,{
      pitch:(1.34+(i%3)*.10)*variation(),level:.14+(i===6 ? .06 : 0),
      body:.68,pan:i%2?-.25:.25,
    }));
    wood(t+.41,{pitch:1.13,level:.22,body:.85});
  }
  if(kind==='win'||kind==='end'){
    const notes=kind==='win'?[1,1.26,1.5]:[1.18,1];
    notes.forEach((p,i)=>wood(t+i*.105,{pitch:p,level:.17,body:1.5,pan:(i-1)*.12}));
  }
}

export function boardSound(kind){
  try{
    if(!soundPrefs.enabled||!context)return;
    if(context.state==='running')play(kind);
    else if(context.state==='suspended')void context.resume().then(()=>play(kind)).catch(()=>{});
  }catch{}
}

export function previewSound(){
  unlockSound();
  if(!context)return;
  const ready=context.state==='running'?Promise.resolve():context.resume();
  void ready.then(()=>{
    play('dice');
    setTimeout(()=>play('place'),550);
  }).catch(()=>{});
}
