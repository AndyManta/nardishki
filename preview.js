// Browser-only, loopback demo; never deploy this file.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { makeGameApi } from './tgcloud/lib/rooms.js';
const rows=new Map();
const api=makeGameApi({
  async get(id){return rows.get(id)??null},
  async insert(r){if(rows.has(r.id))return false;rows.set(r.id,r);return true},
  async update(r,rev){if(rows.get(r.id)?.rev!==rev)return false;rows.set(r.id,r);return true},
});
const types={'/':'text/html','/app.js':'text/javascript','/config.js':'text/javascript','/sound.js':'text/javascript','/style.css':'text/css','/gestures.css':'text/css'};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(req.method==='POST'&&path==='/local-api'){
    let body='';for await(const c of req){body+=c;if(body.length>8192){res.writeHead(413).end();return;}}
    try{const data=JSON.parse(body),two=data.demoPlayer==='2';
      const result=await api(data,{id:two?22:11,first_name:two?'Саша':'Миша'});
      res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(result));
    }catch{res.writeHead(400).end();}return;
  }
  if(req.method!=='GET'||!Object.hasOwn(types,path)){res.writeHead(404).end();return;}
  try{const file=await readFile(new URL('./web'+(path==='/'?'/index.html':path),import.meta.url));
    res.writeHead(200,{'Content-Type':types[path]+'; charset=utf-8'}).end(file);
  }catch{res.writeHead(404).end();}
});
server.listen(Number(process.env.PORT||4173),'127.0.0.1',()=>console.log('Предпросмотр: http://127.0.0.1:'+server.address().port));
