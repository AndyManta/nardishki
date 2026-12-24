import { botUsername, standalone } from './config.js';
import { boardSound, unlockSound, soundPrefs, saveSoundPrefs, previewSound } from './sound.js';
const $=id=>document.getElementById(id), tg=window.Telegram?.WebApp, params=new URLSearchParams(location.search);
const demo=location.hostname==='localhost'||location.hostname==='127.0.0.1';
const demoPlayer=params.get('demo')==='2'?'2':'1';
let room=null, active=false, pick=null, busy=false, timer, tToast, failures=0;
const pattern=/^[23456789abcdefghjkmnpqrstuvwxyz]{14}$/;
const storage={get:()=>{try{return localStorage.getItem('nardy-room-'+(demo?demoPlayer:'tg:'+tg?.initDataUnsafe?.user?.id))}catch{return null}},set:v=>{try{localStorage.setItem('nardy-room-'+(demo?demoPlayer:'tg:'+tg?.initDataUnsafe?.user?.id),v)}catch{}}};
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const press=(action,label,kind='ghost',extra='')=>`<button type="button" class="btn ${kind}" data-action="${action}" ${extra}>${label}</button>`;
const toast=text=>{clearTimeout(tToast);$('toast').textContent=text;$('toast').hidden=false;tToast=setTimeout(()=>$('toast').hidden=true,3300);};
const openDialog=(html)=>{$('dialogContent').innerHTML=html;if(!$('dialog').open)$('dialog').showModal();};
const errorText=e=>e?.message||'Нет связи с игрой. Попробуй ещё раз.';
function api(action, extra={}) {
  const input={action,...extra};
  if(demo) return fetch('/local-api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,demoPlayer})})
    .then(res=>{if(!res.ok)throw new Error('Локальный сервер недоступен.');return res.json()}).then(data=>{if(data.error)throw new Error(data.message);return data});
  if(standalone&&tg?.initData) return fetch('/api/table',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input,initData:tg.initData}),signal:AbortSignal.timeout(10000)})
    .then(async res=>{const data=await res.json();if(!res.ok||data.error)throw new Error(data.message||'Нет связи с игрой.');return data});
  if(!tg?.initData || !tg?.Serverless?.call) return Promise.reject(new Error('Открой игру по ссылке внутри Telegram.'));
  return new Promise((resolve,reject)=>{
    const deadline=setTimeout(()=>reject(new Error('Нет ответа от сервера. Попробуй ещё раз.')),10000);
    tg.Serverless.call('table',input,(e,res)=>{clearTimeout(deadline);if(e)reject(new Error(e.type==='ENDPOINT_ERROR'?e.message:'Нет связи с игрой. Открой Mini App заново или попробуй ещё раз.'));else resolve(res);});
  });
}

function pointHTML(board,p,pos,row,col,demoBoard,legal,last) {
  const n=board[pos]||0, number=24-((pos-p*12+24)%24);
  const can=legal.some(m=>m.from===pos), target=pick!==null&&legal.some(m=>m.from===pick&&m.to===pos);
  const cl=['point',row===2?'lower':'upper',(row+col)%2?'alt':'',can?'from':'',pos===pick?'selected':'',target?'target':'',last&&[last.from,last.to].includes(pos)?'last':''].join(' ');
  const count=Math.abs(n), pieces=Array.from({length:Math.min(3,count)},(_,idx)=>`<span class="piece ${n<0?'black':''}">${idx===2&&count>3?count:''}</span>`).join('');
  const html=`<span class="stack" aria-hidden="true">${pieces}</span><span class="nums" aria-hidden="true">${number}</span>`;
  return demoBoard?`<span class="${cl}" style="grid-area:${row}/${col}">${html}</span>`:`<button type="button" class="${cl}" data-point="${pos}" aria-label="Пункт ${number}${n?`, ${count} ${n>0?'светлых':'тёмных'}`:''}${target?', доступная цель':''}" ${!can&&!target?'disabled':''} style="grid-area:${row}/${col}">${html}</button>`;
}
function boardHTML(board, seat=0, illustrative=false, legal=[],last=null) {
  const p=seat, top=[...Array(12)].map((_,i)=>(23-i+p*12)%24), bottom=[...Array(12)].map((_,i)=>(i+p*12)%24);
  const col=i=>i+1+(i>=6);
  return `<div class="board"><div class="board-core" ${illustrative?'aria-hidden="true"':'role="group" aria-label="Игровая доска"'}><span class="rail" aria-hidden="true"></span>${top.map((x,i)=>pointHTML(board,p,x,1,col(i),illustrative,legal,last)).join('')}${bottom.map((x,i)=>pointHTML(board,p,x,2,col(i),illustrative,legal,last)).join('')}</div></div>`;
}
// Both players follow the same loop. Rotate by 180 degrees for the second seat.
function displayBoard(board,seat,illustrative=false,legal=[],last=null){return boardHTML(board,seat,illustrative,legal,last);}
const example=Array(24).fill(0);
for(const [i,n] of [[0,6],[3,2],[8,2],[19,2],[21,3],[12,-6],[15,-3],[17,-2],[11,-2],[6,-2]])example[i]=n;
function lobby() {
  const playable=demo||Boolean(tg?.initData&&(standalone||tg?.Serverless?.call)), last=storage.get();
  return `<section class="hero"><p class="tag">Игра с друзьями</p><h1>Длинная<br>партия</h1><p>Два игрока, 30 шашек и одна доска. Создай стол и отправь другу приглашение.</p></section><div class="lobby-board">${displayBoard(example,0,true)}</div>${playable?`<div class="actions">${press('create','＋ Создать стол','primary')}${last&&pattern.test(last)?press('resume','Вернуться за свой стол'):''}<form id="joinForm" class="joinform"><input id="joinInput" aria-label="Код или ссылка стола" placeholder="Код или ссылка стола" autocomplete="off" spellcheck="false"><button type="submit" class="btn ghost">Войти</button></form></div>`:'<p class="banner">Игру нужно открыть внутри Telegram.</p>'}`;
}
function invitation() {
  return `<section class="waiting"><div class="hero"><p class="tag">Приватный стол</p><h1>Ждём друга</h1><p>Поделись приглашением. Партия начнётся, как только друг присоединится.</p></div><div class="lobby-board">${displayBoard(example,0,true)}</div><div class="actions">${press('invite','↗ Пригласить друга','primary')}${press('copy','Скопировать код')}<p class="helper">Код стола: <span class="room-code">${room.id}</span></p></div></section>`;
}
function playerHTML(player) {
  const me=player===room.seat;
  return `<div class="player"><span aria-hidden="true" class="token ${player?'black':''}"></span><div><span class="name">${escape(room.names[player])}</span><span class="role">${me?'Ты':'Соперник'} · ${player?'тёмные':'светлые'}</span></div><span class="out">Снято <strong>${room.game.off[player]}/15</strong></span></div>`;
}
function diceHTML(g) {
  if(!g.shown?.length) return '';
  const shown=g.shown[0]===g.shown[1]?Array(4).fill(g.shown[0]):g.shown,left=g.dice.slice();
  return `<div class="dice" aria-label="На костях: ${g.shown.join(' и ')}">${shown.map(v=>{const i=left.indexOf(v);if(i>=0)left.splice(i,1);return `<span class="die ${i<0?'used':''}">${v}</span>`;}).join('')}</div>`;
}
function gameHTML() {
  const g=room.game,me=room.seat,mine=me===g.turn,won=g.phase==='won',off=room.legal.filter(m=>m.from===pick&&m.to<0);
  let title, help, buttons='';
  if(won) {title=g.winner===me?'Ты выиграл!':'Победил соперник';help=g.resigned!==undefined?'Партия завершена сдачей.':'Все шашки победителя сняты с доски.';buttons=press('rematch',room.rematch[me]?'Ждём согласия друга':room.rematch[1-me]?'Принять реванш':'Предложить реванш','primary',room.rematch[me]?'disabled':'');}
  else if(!mine){title='Ход соперника';help='Доска обновится после его действий.';}
  else if(g.phase==='roll'){title='Твой ход';help='Брось кости, чтобы начать.';buttons=press('roll','⚄ Бросить кости','primary');}
  else if(g.phase==='confirm'){title=g.passed===me?'Нет доступных ходов':'Ход сделан';help='Передай ход сопернику.';buttons=press('finish','Передать ход','primary');}
  else {title='Твой ход';help=pick===null?'Выбери подсвеченную шашку.':'Выбери подсвеченный пункт или сними шашку с доски.';buttons=off.map(m=>press('off','Снять шашку · '+m.die,'primary',`data-die="${m.die}"`)).join('');}
  return `<section><div class="status-row"><b>Партия ${room.round}</b><span>Счёт ${room.score[me]} : ${room.score[1-me]}</span></div>${playerHTML(1-me)}${displayBoard(g.board,me,false,room.legal,g.last)}${playerHTML(me)}<div class="controls ${won?'winner':''}"><div class="controls-top"><div><div class="controls-title">${title}</div><p>${help}</p></div>${g.phase==='roll'||won?'':diceHTML(g)}</div>${buttons?`<div class="game-actions">${buttons}</div>`:''}</div><div class="game-below">${press('invite','Приглашение','text')}</div></section>`;
}
function render(){cancelDrag();$('app').innerHTML=active&&room?(room.game?gameHTML():invitation()):lobby();}
function receive(data){
  if(!data||data.same||!active)return;
  if(room?.id===data.id&&data.rev<room.rev)return;
  if(room?.id!==data.id||room?.rev!==data.rev){
    const before=room?.id===data.id?room.game:null, after=data.game;
    if(after){
      if(after.phase==='won'&&before?.phase!=='won')boardSound(after.winner===data.seat?'win':'end');
      else if(before&&JSON.stringify(before.board)!==JSON.stringify(after.board))boardSound('place');
      else if((!before||before.phase==='roll')&&after.shown?.length)boardSound('dice');
    }
    room=data;pick=null;storage.set(room.id);render();
  }
}
function schedule() {
  clearTimeout(timer);
  if(!active||!room||document.hidden)return;
  const delay=failures?Math.min(15000,1600*2**failures):room.game?1800:2400;
  timer=setTimeout(async()=>{
    if(!active||busy||!room||document.hidden){schedule();return;}
    try{const id=room.id, res=await api('state',{id,rev:room.rev});if(active&&id===room?.id){failures=0;receive(res);}}
    catch(e){if(++failures===2)toast(errorText(e));}
    schedule();
  },delay);
}
async function perform(action, extra={}){
  if(busy)return;
  busy=true;clearTimeout(timer);
  try{
    const data=await api(action, {id:room?.id,rev:room?.rev,...extra});
    if(action==='create'||action==='join')active=true;
    failures=0;receive(data);
    if(prefs.haptics)try{tg?.HapticFeedback?.selectionChanged();}catch{}
  }catch(e){toast(errorText(e));}
  finally{busy=false;schedule();}
}
function codeOf(value){
  const text=String(value||'').trim(); if(pattern.test(text))return text;
  try{const u=new URL(text);return [u.searchParams.get('startapp'),u.searchParams.get('room')].find(x=>pattern.test(x??''))||'';}catch{return '';}
}
const shareURL=()=>demo?`${location.origin}/?demo=2&room=${room.id}`:botUsername?`https://t.me/${botUsername}?startapp=${room.id}`:'';
async function copy(value,label){
  try{await navigator.clipboard.writeText(value);toast(label);}
  catch{openDialog(`<h2>Скопируй вручную</h2><input class="linkfield" aria-label="Текст для копирования" readonly value="${escape(value)}">${press('close','Готово','primary')}`);$('dialogContent').querySelector('input').select();}
}
function share(){
  const url=shareURL();if(!url){copy(room.id,'Код скопирован');return;}
  if(demo){copy(url,'Локальная ссылка скопирована');return;}
  const target='https://t.me/share/url?'+new URLSearchParams({url,text:'Сыграем в длинные нарды?'});
  try{tg.openTelegramLink(target);}catch{copy(url,'Ссылка скопирована');}
}
function sendMove(m){void perform('move',m);}

// Настройки действуют на текущем устройстве.
const gesturePrefs=(()=>{
  const defaults={drag:true,highlight:true};
  try{return {...defaults,...JSON.parse(localStorage.getItem('nardi-gestures')||'{}')};}
  catch{return defaults;}
})();
function saveGesturePrefs(){
  try{localStorage.setItem('nardi-gestures',JSON.stringify(gesturePrefs));}catch{}
  document.body.classList.toggle('drag-enabled',gesturePrefs.drag);
}
document.body.classList.toggle('drag-enabled',gesturePrefs.drag);
const themes=[
  ['Классический',['#f4d5a9','#c99e70','#a16748','#4b6b56','#80513c']],
  ['Орех',['#dfbb87','#ad8056','#75452e','#526c4d','#573522']],
  ['Клён',['#fff0cc','#e1bb86','#b47c47','#8b583c','#a46c40']],
  ['Морская волна',['#c5e6dc','#80b2a9','#337b79','#28616a','#245559']],
  ['Полночь',['#727e9e','#444e70','#323956','#866d9b','#282f49']],
  ['Рубин',['#f1c4ae','#c18b83','#9b414c','#69444d','#632d39']],
  ['Изумруд',['#c9dfac','#88ae82','#35744d','#185744','#24533d']],
  ['Песок',['#f5e7ba','#d3b878','#b18d43','#82714c','#8c6836']],
  ['Аметист',['#dfd0eb','#aa98c6','#76559d','#544478','#50346e']],
  ['Графит',['#c6c8ca','#92979d','#5e646c','#414750','#363b42']]
];
const prefs=(()=>{
  try{const p=JSON.parse(localStorage.getItem('nardi-display')||'{}');return {haptics:p.haptics!==false,theme:Number.isInteger(p.theme)&&themes[p.theme]?p.theme:0};}
  catch{return {haptics:true,theme:0};}
})();
function applyDisplay(){
  const [light,shade,a,b,frame]=themes[prefs.theme][1];
  for(const [key,value] of Object.entries({'--board-light':light,'--board-shade':shade,'--point-a':a,'--point-b':b,'--board-frame':frame}))document.body.style.setProperty(key,value);
  try{localStorage.setItem('nardi-display',JSON.stringify(prefs));}catch{}
}
applyDisplay();
$('history').onclick=()=>{
  const events=room?.history||[];
  const labels={join:'Присоединился',roll:'Бросил кости',move:'Передвинул шашку',finish:'Передал ход',resign:'Сдался',rematch:'Предложил реванш'};
  const items=events.slice().reverse().map(e=>{
    const point=p=>24-((p-e.seat*12+24)%24);
    const detail=e.action==='move'?` · пункт ${point(e.from)} → ${e.to<0?'снятие':point(e.to)} · кость ${e.die}`:e.dice?` · ${e.dice.join(' / ')}`:'';
    const time=new Date(e.at).toLocaleString('ru-RU');
    return `<li><small>${escape(time)} · Партия ${escape(e.round)}</small><br>${escape(room.names[e.seat]||'Игрок')} · ${escape(labels[e.action]||e.action)}${escape(detail)}</li>`;
  }).join('');
  openDialog(`<h2>Журнал партии</h2>${items?`<ol class="history-list">${items}</ol>`:'<p>Записанных действий пока нет.</p>'}<p>Хранятся последние 2000 действий стола.</p>${press('close','Закрыть','primary')}`);
};
document.addEventListener('pointerdown',unlockSound,{capture:true,passive:true});
document.addEventListener('keydown',unlockSound,{capture:true});
$('settings').onclick=()=>{
  openDialog(`<h2>Настройки</h2><div class="settings-list">
    <label><input type="checkbox" id="dragPref" ${gesturePrefs.drag?'checked':''}> Перетаскивание шашек</label>
    <label><input type="checkbox" id="highlightPref" ${gesturePrefs.highlight?'checked':''}> Подсветка целей при перетаскивании</label>
    <label><input type="checkbox" id="hapticPref" ${prefs.haptics?'checked':''}> Тактильный отклик</label>
    <label>Тема доски <select id="themePref">${themes.map(([name],i)=>`<option value="${i}" ${i===prefs.theme?'selected':''}>${name}</option>`).join('')}</select></label>
    <p>Нажатия на шашку и пункт доступны всегда.</p>
    <label><input type="checkbox" id="soundPref" ${soundPrefs.enabled?'checked':''}> Звуки игры</label>
    <label class="volume-label" for="volumePref">Громкость <span id="volumeValue">${Math.round(soundPrefs.volume*100)}%</span></label>
    <input type="range" id="volumePref" min="0" max="100" value="${Math.round(soundPrefs.volume*100)}">
    <button type="button" class="btn ghost" id="soundPreview" ${soundPrefs.enabled?'':'disabled'}>Прослушать</button>
    </div>${room?.game&&room.game.phase!=='won'?press('resignAsk','Сдаться','ghost'):''}${press('close','Готово','primary')}`);
  $('hapticPref').onchange=e=>{prefs.haptics=e.target.checked;applyDisplay();};
  $('themePref').onchange=e=>{prefs.theme=Number(e.target.value);applyDisplay();};
  $('dragPref').onchange=e=>{gesturePrefs.drag=e.target.checked;saveGesturePrefs();};
  $('highlightPref').onchange=e=>{gesturePrefs.highlight=e.target.checked;saveGesturePrefs();};
  $('soundPref').onchange=e=>{
    soundPrefs.enabled=e.target.checked;saveSoundPrefs();
    $('soundPreview').disabled=!soundPrefs.enabled;
    if(soundPrefs.enabled){unlockSound();boardSound('pick');}
  };
  $('volumePref').oninput=e=>{
    soundPrefs.volume=Number(e.target.value)/100;
    $('volumeValue').textContent=Math.round(soundPrefs.volume*100)+'%';saveSoundPrefs();
  };
  $('soundPreview').onclick=previewSound;
};

let drag=null, suppressClick=false;
function cancelDrag(){
  if(!drag)return;
  const d=drag;drag=null;
  d.ghost?.remove();d.zone?.remove();
  d.source.classList.remove('drag-source');
  d.source.closest('.board-core')?.classList.remove('is-dragging');
  document.querySelectorAll('.drag-target,.drag-over').forEach(el=>el.classList.remove('drag-target','drag-over'));
  try{if(d.source.hasPointerCapture(d.id))d.source.releasePointerCapture(d.id);}catch{}
}
function dropTarget(x,y,d){
  const el=document.elementFromPoint(x,y);
  const point=el?.closest('[data-point]');
  const off=el?.closest('[data-drop-off]');
  const to=off?-1:point?Number(point.dataset.point):null;
  const moves=to===null?[]:room?.legal.filter(m=>m.from===d.from&&m.to===to)||[];
  return {el:moves.length?(off||point):null,moves};
}
document.addEventListener('pointerdown',e=>{
  suppressClick=false;
  if(!gesturePrefs.drag||busy||drag||!room||!e.isPrimary||e.button!==0)return;
  const source=e.target.closest('[data-point]');
  if(!source)return;
  const from=Number(source.dataset.point);
  if(!room.legal.some(m=>m.from===from))return;
  const piece=source.querySelector('.piece:last-child');
  if(!piece)return;
  drag={id:e.pointerId,source,piece,from,x:e.clientX,y:e.clientY,ghost:null,zone:null};
  try{source.setPointerCapture(e.pointerId);}catch{}
});
document.addEventListener('pointermove',e=>{
  const d=drag;
  if(!d||d.id!==e.pointerId)return;
  if(!d.ghost){
    if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return;
    const rect=d.piece.getBoundingClientRect();
    d.size=rect.width;
    d.ghost=d.piece.cloneNode(true);
    boardSound('pick');
    d.ghost.textContent='';
    d.ghost.classList.add('drag-ghost');
    d.ghost.style.width=d.size+'px';
    document.body.appendChild(d.ghost);
    d.source.classList.add('drag-source');
    d.source.closest('.board-core')?.classList.add('is-dragging');
    if(gesturePrefs.highlight){
      for(const m of room.legal.filter(m=>m.from===d.from)){
        if(m.to>=0)document.querySelector(`[data-point="${m.to}"]`)?.classList.add('drag-target');
      }
    }
    if(room.legal.some(m=>m.from===d.from&&m.to===-1)){
      d.zone=document.createElement('div');d.zone.className='drag-off-zone';
      d.zone.dataset.dropOff='';d.zone.textContent='Снять шашку с доски';
      document.body.appendChild(d.zone);
    }
  }
  e.preventDefault();
  d.ghost.style.left=(e.clientX-d.size/2)+'px';
  d.ghost.style.top=(e.clientY-d.size/2)+'px';
  document.querySelectorAll('.drag-over').forEach(el=>el.classList.remove('drag-over'));
  dropTarget(e.clientX,e.clientY,d).el?.classList.add('drag-over');
},{passive:false});
document.addEventListener('pointerup',e=>{
  const d=drag;
  if(!d||d.id!==e.pointerId)return;
  if(!d.ghost){cancelDrag();return;}
  e.preventDefault();suppressClick=true;
  const target=dropTarget(e.clientX,e.clientY,d);
  if(!target.moves.length)boardSound('return');
  const rect=(target.el||d.piece).getBoundingClientRect();
  const ghost=d.ghost;d.ghost=null;
  const from=ghost.getBoundingClientRect();
  cancelDrag();
  const dx=rect.left+rect.width/2-(from.left+from.width/2);
  const dy=rect.top+rect.height/2-(from.top+from.height/2);
  if(ghost.animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    const animation=ghost.animate([{transform:'translate(0,0)'},{transform:`translate(${dx}px,${dy}px)`}],
      {duration:150,easing:'ease-out',fill:'forwards'});
    animation.onfinish=()=>ghost.remove();
    animation.oncancel=()=>ghost.remove();
    setTimeout(()=>ghost.remove(),250);
  }else ghost.remove();
  if(target.moves.length===1)sendMove(target.moves[0]);
  else if(target.moves.length>1){
    // При снятии одной шашки могут подходить разные кости.
    pick=d.from;render();
    openDialog(`<h2>Выбери кость</h2><div class="game-actions">${target.moves.map(m=>press('dragOff','Кость '+m.die,'primary',`data-die="${m.die}"`)).join('')}</div>${press('close','Отмена')}`);
  }
});
document.addEventListener('pointercancel',e=>{if(drag?.id===e.pointerId)cancelDrag();});
document.addEventListener('lostpointercapture',e=>{if(drag?.id===e.pointerId)cancelDrag();});
document.addEventListener('click',e=>{
  if(suppressClick){suppressClick=false;e.preventDefault();e.stopImmediatePropagation();}
},true);
$('rules').onclick=()=>openDialog(`<h2>Как играть</h2><p>Побеждает тот, кто первым проведёт 15 шашек по кругу в свой дом и снимет их с доски.</p><ul><li>Оба игрока идут в одну сторону. Вставать на чужую шашку нельзя: в длинных нардах шашки не бьют.</li><li>За ход с головы снимают одну шашку. Исключение: на первом броске второго игрока при дубле 3–3, 4–4 или 6–6 можно снять две.</li><li>Дубль даёт четыре шага. Надо использовать максимум костей, а когда возможна только одна из двух — старшую, если она играется.</li><li>Нельзя отрезать все 15 шашек соперника рядом из шести занятых пунктов.</li><li>Когда все оставшиеся шашки в доме (пункты 1–6), их можно снимать. Если кость больше самого дальнего занятого пункта, можно снять шашку оттуда.</li></ul>${press('close','Понятно','primary')}`);
$('home').onclick=e=>{e.preventDefault();if(busy)return;active=false;room=null;pick=null;clearTimeout(timer);render();};
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action],[data-point]');if(!el||el.disabled)return;
  if(el.dataset.point!==undefined){
    if(busy||!room)return;
    const pos=Number(el.dataset.point), m=room.legal.find(m=>m.from===pick&&m.to===pos);
    if(m)sendMove(m);else if(room.legal.some(m=>m.from===pos)){pick=pos===pick?null:pos;boardSound('pick');render();}
    return;
  }
  const a=el.dataset.action;
  if(a==='invite')share();else if(a==='copy')copy(room.id,'Код скопирован');else if(a==='close')$('dialog').close();
  else if(a==='resignAsk')openDialog(`<h2>Сдаться?</h2><p>Соперник выиграет эту партию.</p><div class="game-actions">${press('close','Продолжить')}${press('resign','Сдаться','primary')}</div>`);
  else if(a==='resign'){$('dialog').close();perform(a);}
  else if(a==='dragOff'){
    const m=room?.legal.find(m=>m.from===pick&&m.to===-1&&m.die===Number(el.dataset.die));
    $('dialog').close();if(m)sendMove(m);
  }
  else if(a==='resume')perform('join',{id:storage.get()});
  else if(a==='off'){const m=room.legal.find(m=>m.from===pick&&m.to===-1&&m.die===Number(el.dataset.die));if(m)sendMove(m);}
  else perform(a);
});
$('app').addEventListener('submit',e=>{
  if(e.target.id!=='joinForm')return;
  e.preventDefault();const id=codeOf($('joinInput').value);
  if(id)perform('join',{id});else toast('Вставь код или ссылку на стол.');
});
document.addEventListener('visibilitychange',()=>schedule());
if(demo){$('previewLabel').hidden=false;$('previewName').textContent=demoPlayer==='1'?'Игрок 1':'Игрок 2';}
render();
if(tg?.initData){tg.ready();tg.expand();try{tg.setHeaderColor('#14251f');tg.setBackgroundColor('#14251f');}catch{}}
const initial=codeOf(demo?params.get('room'):(tg?.initDataUnsafe?.start_param||params.get('tgWebAppStartParam')));
if(initial)perform('join',{id:initial});
