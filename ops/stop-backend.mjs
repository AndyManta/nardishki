import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const run=new URL('../var/run/',import.meta.url);
const pid=readFileSync(fileURLToPath(new URL('backend.pid',run)),'utf8');
if(!/^\d+$/.test(pid))throw Error('Invalid backend PID file.');
writeFileSync(fileURLToPath(new URL('stop.request',run)),pid);
console.log('Shutdown requested.');
