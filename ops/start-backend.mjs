import { fork } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const logs=join(root,'var','logs');
mkdirSync(logs,{recursive:true});
const run=join(root,'var','run');mkdirSync(run,{recursive:true});
const pidFile=join(run,'backend.pid'), stopFile=join(run,'stop.request');
function log(message){
  const now=new Date();
  const day=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  appendFileSync(join(logs,'backend-'+day+'.log'),now.toISOString()+' '+message+'\n');
}
if(!process.env.BOT_TOKEN){log('BOT_TOKEN is not configured.');console.error('BOT_TOKEN is not configured.');process.exit(1);}
if(existsSync(pidFile)){
  const previous=Number(readFileSync(pidFile,'utf8'));
  if(!Number.isSafeInteger(previous)||previous<=0)throw Error('Invalid backend PID file.');
  try{process.kill(previous,0);throw Error('Backend launcher is already running.');}
  catch(error){if(error.code!=='ESRCH')throw error;}
  unlinkSync(pidFile);
}
writeFileSync(pidFile,String(process.pid),{flag:'wx'});
process.on('exit',()=>{
  try{if(readFileSync(pidFile,'utf8')===String(process.pid))unlinkSync(pidFile);}catch{}
  try{if(readFileSync(stopFile,'utf8')===String(process.pid))unlinkSync(stopFile);}catch{}
});
const env={...process.env,DB_PATH:process.env.DB_PATH||join(root,'var','data','nardy.sqlite'),PORT:process.env.PORT||'8080'};
let child,stopping=false,failures=0,retry;
function stop(){
  if(stopping)return;
  stopping=true;clearTimeout(retry);clearInterval(poll);
  if(child?.connected)child.send('shutdown');
  else if(process.connected)process.disconnect();
}
const poll=setInterval(()=>{
  try{if(readFileSync(stopFile,'utf8')===String(process.pid))stop();}catch{}
},500);
process.on('SIGINT',stop);process.on('SIGTERM',stop);
process.on('message',message=>{if(message==='shutdown')stop();});
function start(){
  if(stopping)return;
  log('Starting backend.');
  child=fork(join(root,'standalone.js'),[],{cwd:root,env,stdio:['ignore','pipe','pipe','ipc']});
  const started=Date.now();
  for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{log(String(chunk).trimEnd());process.stdout.write(chunk);});
  child.on('error',error=>log('Backend process error: '+error.name));
  child.on('exit',(code,signal)=>{
    log('Backend exited: '+(code??signal??'unknown'));
    child=null;
    if(stopping){if(process.connected)process.disconnect();return;}
    if(Date.now()-started>60000)failures=0;
    if(++failures>3){clearInterval(poll);process.exitCode=1;if(process.connected)process.disconnect();return;}
    retry=setTimeout(start,5000);
  });
}
start();
