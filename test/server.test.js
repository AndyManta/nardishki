import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
const token='123:synthetic-test-secret';
const key=createHmac('sha256','WebAppData').update(token).digest();
const signed=(id,age=0)=>{
  const p=new URLSearchParams({user:JSON.stringify({id,first_name:'Test'+id}),auth_date:String(Math.floor(Date.now()/1000)-age)});p.sort();
  p.set('hash',createHmac('sha256',key).update([...p].map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString();
};
test('Standalone server authenticates Telegram users and restores games on restart',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'nardy-'));
  const sock=createServer();sock.listen(0,'127.0.0.1');await once(sock,'listening');const port=sock.address().port;sock.close();await once(sock,'close');
  const base='http://127.0.0.1:'+port, ctl=new Set();
  async function launch(){
    const child=spawn(process.execPath,['standalone.js'],{env:{...process.env,BOT_TOKEN:token,PORT:String(port),DB_PATH:join(dir,'test.sqlite')},stdio:'ignore'});ctl.add(child);
    for(let i=0;i<60;i++){try{if((await fetch(base+'/health')).ok)return child;}catch{}await new Promise(r=>setTimeout(r,30));}
    throw Error('server not listening');
  }
  async function stop(c){if(c.exitCode===null){c.kill();await once(c,'exit');}ctl.delete(c);}
  const call=(input,initData)=>fetch(base+'/api/table',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input,initData})});
  try{
    const c=await launch();assert.equal((await call({action:'create'},'fake')).status,401);
    assert.equal((await call({action:'create'},signed(1,86405))).status,401);
    const r=await(await call({action:'create'},signed(1))).json();assert.ok(r.id);
    const s=await(await call({action:'join',id:r.id},signed(2))).json();assert.equal(s.names.length,2);
    assert.equal((await(await call({action:'state',id:r.id},signed(3))).json()).error,'JOIN');
    assert.equal((await call({action:'state',id:r.id},signed(2).replace('Test2','Test9'))).status,401);
    await stop(c);await launch();
    const resumed=await(await call({action:'state',id:r.id},signed(1))).json();assert.deepEqual(resumed.game,s.game);
  }finally{for(const child of ctl)await stop(child);await rm(dir,{recursive:true,force:true});}
});
