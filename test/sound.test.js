import test from 'node:test';
import assert from 'node:assert/strict';

test('sound preferences, unlock and mute',async()=>{
  const starts=[],saved=new Map();
  const param=()=>({value:0,setValueAtTime(){},setTargetAtTime(){},exponentialRampToValueAtTime(){}});
  const node=()=>({gain:param(),frequency:param(),Q:param(),pan:param(),
    threshold:param(),knee:param(),ratio:param(),attack:param(),release:param(),
    connect(){},disconnect(){},start(t){starts.push(t);},stop(){}});
  class AudioContext {
    constructor(){this.state='suspended';this.currentTime=0;this.sampleRate=44100;this.destination=node();}
    resume(){this.state='running';return Promise.resolve();}
    createGain(){return node();}
    createDynamicsCompressor(){return node();}
    createStereoPanner(){return node();}
    createOscillator(){return node();}
    createBufferSource(){return node();}
    createBiquadFilter(){return node();}
    createBuffer(_,n){const a=new Float32Array(n);return {getChannelData:()=>a};}
  }
  globalThis.window={AudioContext};
  globalThis.localStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)};
  const {soundPrefs,unlockSound,boardSound,saveSoundPrefs}=await import('../web/sound.js');
  boardSound('dice');
  assert.equal(starts.length,0);
  unlockSound();boardSound('dice');
  assert.ok(starts.length>10);
  const count=starts.length;
  soundPrefs.enabled=false;saveSoundPrefs();boardSound('place');
  assert.equal(starts.length,count);
  assert.equal(JSON.parse(saved.get('nardi-sound')).enabled,false);
  soundPrefs.enabled=true;soundPrefs.volume=.3;saveSoundPrefs();boardSound('place');
  assert.ok(starts.length>count);
  delete globalThis.window;delete globalThis.localStorage;
});
