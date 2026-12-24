import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function harness() {
  const handlers={}, elements=new Map(), storage=new Map();
  function element() {
    const classes=new Set();
    return {
      dataset:{},style:{setProperty(name,value){this[name]=value;}},textContent:'',innerHTML:'',
      classList:{
        add:(...xs)=>xs.forEach(x=>classes.add(x)),
        remove:(...xs)=>xs.forEach(x=>classes.delete(x)),
        toggle:(x,on)=>on?classes.add(x):classes.delete(x),
        contains:x=>classes.has(x),
      },
      getBoundingClientRect:()=>({left:10,top:10,width:20,height:20}),
      remove(){}, appendChild(){}, addEventListener(){}, cloneNode(){return element();},
      closest(){return null;}, querySelector(){return null;},
      setPointerCapture(){},hasPointerCapture:()=>false,releasePointerCapture(){},
    };
  }
  const source=element(), piece=element(), target=element(), board=element();
  source.dataset.point='2';target.dataset.point='5';
  source.querySelector=()=>piece;
  source.closest=s=>s==='[data-point]'?source:s==='.board-core'?board:null;
  target.closest=s=>s==='[data-point]'?target:null;
  let hit=target;
  const document={
    body:element(),
    getElementById(id){if(!elements.has(id))elements.set(id,element());return elements.get(id);},
    addEventListener(name,fn){handlers[name]=fn;},
    querySelectorAll:()=>[],
    querySelector:s=>s.includes('"5"')?target:null,
    elementFromPoint:()=>hit,
    createElement:()=>element(),
  };
  const ctx=vm.createContext({
    document,window:{matchMedia:()=>({matches:true})},location:{hostname:'localhost',search:''},
    URLSearchParams,URL,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
    setTimeout,clearTimeout,console,
  });
  const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8').replace(/^import .*?;\s*/gm,'');
  vm.runInContext('const botUsername="", standalone=false, soundPrefs={enabled:true,volume:.55}; function boardSound(){} function unlockSound(){} function saveSoundPrefs(){} function previewSound(){}\n'+app,ctx);
  vm.runInContext("room={legal:[{from:2,to:5,die:3}]};sendMove=m=>globalThis.sent=m;",ctx);
  const event=(extra={})=>({target:source,pointerId:1,isPrimary:true,button:0,clientX:10,clientY:10,
    preventDefault(){},stopImmediatePropagation(){},...extra});
  return {ctx,handlers,event,source,target,storage,setHit:x=>{hit=x;}};
}

test('drag submits only a legal destination',()=>{
  const h=harness();
  h.handlers.pointerdown(h.event());
  h.handlers.pointermove(h.event({clientX:40}));
  assert.ok(h.source.classList.contains('drag-source'));
  h.handlers.pointerup(h.event({clientX:40}));
  assert.equal(h.ctx.sent.to,5);
  assert.equal(h.source.classList.contains('drag-source'),false);
});

test('illegal drop and disabled dragging do not submit a move',()=>{
  const h=harness();
  h.setHit(null);
  h.handlers.pointerdown(h.event());
  h.handlers.pointermove(h.event({clientX:40}));
  h.handlers.pointerup(h.event({clientX:40}));
  assert.equal(h.ctx.sent,undefined);
  vm.runInContext('gesturePrefs.drag=false',h.ctx);
  h.handlers.pointerdown(h.event());
  h.handlers.pointermove(h.event({clientX:40}));
  assert.equal(h.source.classList.contains('drag-source'),false);
});

test('cancel restores the source without submitting',()=>{
  const h=harness();
  h.handlers.pointerdown(h.event());
  h.handlers.pointermove(h.event({clientX:40}));
  h.handlers.pointercancel(h.event());
  assert.equal(h.ctx.sent,undefined);
  assert.equal(h.source.classList.contains('drag-source'),false);
});
