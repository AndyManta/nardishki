import { readFile, writeFile } from 'node:fs/promises';
const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const replace = (s, a, b) => {
  if (!s.includes(a)) throw Error('Missing build marker: ' + a);
  return s.replace(a, b);
};
const section = (s, from, to, replacement) => {
  const a = s.indexOf(from), b = s.indexOf(to, a);
  if (a < 0 || b < 0) throw Error('Missing section: ' + from);
  return s.slice(0, a) + replacement + s.slice(b);
};
const game = (await read('./tgcloud/lib/game.js')).replace(/^export /gm, '');
const rooms = (await read('./tgcloud/lib/rooms.js'))
  .replace(/^import .*?;\s*/m, '').replace(/^export /gm, '');
const sound = (await read('./web/sound.js')).replace(/^export /gm, '');
let app = await read('./web/app.js');
app = replace(app, "import { botUsername, standalone } from './config.js';", "const botUsername = '', standalone = false;");
app = replace(app, "import { boardSound, unlockSound, soundPrefs, saveSoundPrefs, previewSound } from './sound.js';", '');
app = replace(app, "const demo=location.hostname==='localhost'||location.hostname==='127.0.0.1';", "const demo=true;");
app = replace(app, "const demoPlayer=params.get('demo')==='2'?'2':'1';", "let demoPlayer='1';");
app = section(app, "  if(demo) return fetch('/local-api'", "  if(standalone&&tg?.initData)",
  `  return localApi(input, {id:Number(demoPlayer),first_name:'Игрок '+demoPlayer}).then(data=>{
    if(data.error) throw new Error(data.message);
    return data;
  });
`);
app = section(app, 'function schedule() {', 'async function perform(', 'function schedule() {}\n');
app = section(app, 'const shareURL=', 'async function copy(', '');
app = section(app, 'function share(){', 'function sendMove(', `function share(){ void switchPlayer(); }
`);
app = replace(app, "$('previewName').textContent=demoPlayer==='1'?'Игрок 1':'Игрок 2';",
  "$('previewName').textContent='Игрок '+demoPlayer;");
app = replace(app, "const initial=codeOf(demo?params.get('room'):(tg?.initDataUnsafe?.start_param||params.get('tgWebAppStartParam')));",
  "const initial='';");
const adapter = `
const localKey='nardi-offline-rooms-v1';
let rows;
try { rows=new Map(JSON.parse(localStorage.getItem(localKey)||'[]')); }
catch { rows=new Map(); }
function persist(){try{localStorage.setItem(localKey,JSON.stringify([...rows]));}catch{}}
const localApi=makeGameApi({
  get:id=>rows.get(id)??null,
  insert:r=>{if(rows.has(r.id))return false;rows.set(r.id,r);persist();return true;},
  update:(r,rev)=>{if(rows.get(r.id)?.rev!==rev)return false;rows.set(r.id,r);persist();return true;},
});
`;
const controls = `
async function switchPlayer(){
  if(busy)return;
  const id=room?.id;
  demoPlayer=demoPlayer==='1'?'2':'1';
  $('previewName').textContent='Игрок '+demoPlayer;
  active=false;room=null;pick=null;render();
  if(id)await perform('join',{id});
}
$('switchPlayer').onclick=()=>void switchPlayer();
`;
let html=await read('./web/index.html');
html=html.replace(/<script[^>]+src="https:\/\/telegram\.org[^"]*"[^>]*><\/script>/, '')
  .replace(/<script type="module" src="\.\/app\.js"><\/script>/, '')
  .replace('<link rel="stylesheet" href="./style.css">', '<style>'+await read('./web/style.css')+'</style>');
html=replace(html, '<link rel="stylesheet" href="./gestures.css">', '<style>'+await read('./web/gestures.css')+'</style>');
html=replace(html, '<div class="preview-label" id="previewLabel" hidden>Локальный предпросмотр · <span id="previewName"></span></div>',
  '<div class="preview-label" id="previewLabel" hidden>Локальный предпросмотр · <span id="previewName"></span> <button id="switchPlayer" class="btn ghost" type="button">Сменить игрока</button></div>');
html=replace(html, '</body>', '<script type="module">\n'+game+'\n'+rooms+'\n'+sound+'\n'+adapter+'\n'+app+'\n'+controls+'\n</script>\n</body>');
await writeFile(new URL('./offline-preview.html',import.meta.url),html);
console.log('Created offline-preview.html');
