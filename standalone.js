import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeGameApi } from './tgcloud/lib/rooms.js';

const token=process.env.BOT_TOKEN;
if(!token) throw new Error('Укажи BOT_TOKEN в переменных окружения сервера.');
const key=createHmac('sha256','WebAppData').update(token).digest();
function telegramUser(raw){
  if(typeof raw!=='string'||raw.length>8000)return null;
  const entries=new URLSearchParams(raw), keys=new Set(entries.keys());
  if(keys.size!==entries.size)return null;
  const hash=entries.get('hash');
  if(!/^[a-f0-9]{64}$/.test(hash||''))return null;
  entries.delete('hash');entries.sort();
  const packed=[...entries].map(([k,v])=>`${k}=${v}`).join('\n');
  const expected=createHmac('sha256',key).update(packed).digest();
  if(!timingSafeEqual(Buffer.from(hash,'hex'),expected))return null;
  const at=Number(entries.get('auth_date')), now=Date.now()/1000;
  if(!Number.isInteger(at)||now-at>86400||at-now>60)return null;
  try{const user=JSON.parse(entries.get('user'));return Number.isSafeInteger(user?.id)&&user.id>0?user:null;}catch{return null;}
}

const dbPath=process.env.DB_PATH||fileURLToPath(new URL('./var/data/nardy.sqlite',import.meta.url));
if(dbPath!==':memory:')mkdirSync(dirname(resolve(dbPath)),{recursive:true});
const db=new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, owner TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, rev INTEGER NOT NULL, data TEXT NOT NULL); CREATE INDEX IF NOT EXISTS rooms_owner ON rooms(owner,created)');
const lookup=db.prepare('SELECT data FROM rooms WHERE id=?'), insert=db.prepare('INSERT OR IGNORE INTO rooms VALUES (?,?,?,?,?,?)'), save=db.prepare('UPDATE rooms SET rev=?, updated=?, data=? WHERE id=? AND rev=?'), recent=db.prepare('SELECT count(*) AS n FROM rooms WHERE owner=? AND created>=?');
const api=makeGameApi({
  get(id){const row=lookup.get(id);return row?JSON.parse(row.data):null;},
  insert(r){return !!insert.run(r.id,r.players[0].id,r.updated,r.updated,r.rev,JSON.stringify(r)).changes;},
  update(r,v){return !!save.run(r.rev,r.updated,JSON.stringify(r),r.id,v).changes;},
  recent(owner,since){return recent.get(owner,since).n;},
});
const assets={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/config.js':['config.js','text/javascript'],'/style.css':['style.css','text/css'],'/sound.js':['sound.js','text/javascript'],'/gestures.css':['gestures.css','text/css']};
const response=(res,n,data)=>res.writeHead(n,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(data));
const server=createServer(async(req,res)=>{
  const path=(req.url||'').split('?')[0];
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(path==='/health'&&req.method==='GET')return response(res,200,{ok:true});
  if(path==='/api/table'&&req.method==='POST'){
    try{
      let body='', length=0;
      for await(const c of req){length+=c.length;if(length>16384){response(res,413,{message:'Слишком большой запрос.'});return;} body+=c;}
      let data;try{data=JSON.parse(body);}catch{return response(res,400,{message:'Запрос не распознан.'});}
      const user=telegramUser(data?.initData);
      if(!user)return response(res,401,{message:'Закрой игру и снова открой её внутри Telegram.'});
      response(res,200,await api(data.input,user));
    }catch(e){logEvent('request_error',{error:e?.name||'Error'},true);if(!res.headersSent)response(res,500,{message:'Сервер временно недоступен.'});}return;
  }
  if(req.method!=='GET'||!Object.hasOwn(assets,path)){res.writeHead(404).end();return;}
  try{
    const [file,type]=assets[path];
    let payload=await readFile(new URL('./web/'+file,import.meta.url));
    if(file==='config.js')payload=payload.toString().replace('standalone = false','standalone = true');
    res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-cache'}).end(payload);
  }catch(e){logEvent('asset_error',{error:e?.name||'Error'},true);res.writeHead(500).end();}
});
function logEvent(event,details={},error=false){
  (error?console.error:console.log)(JSON.stringify({time:new Date().toISOString(),event,...details}));
}
server.on('error',e=>{
  logEvent('server_error',{code:e.code||e.name},true);
  db.close();process.exitCode=1;
});
let stopping=false;
function stopServer(signal){
  if(stopping)return;
  stopping=true;logEvent('server_stopping',{signal});
  server.close(()=>{db.close();logEvent('server_stopped');if(process.connected)process.disconnect();});
}
process.on('SIGINT',()=>stopServer('SIGINT'));
process.on('SIGTERM',()=>stopServer('SIGTERM'));
process.on('message',message=>{if(message==='shutdown')stopServer('IPC');});
server.listen(Number(process.env.PORT||8080),'0.0.0.0',()=>{
  logEvent('server_started',{port:server.address().port});
});
