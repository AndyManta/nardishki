import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

if(process.platform!=='win32')throw Error('Windows is required.');
const name='NARDI-Backend';
const query=spawnSync('schtasks.exe',['/Query','/TN',name],{encoding:'utf8'});
if(query.status===0)throw Error('The task already exists. Review it before changing it.');
const launcher=fileURLToPath(new URL('./start-backend.mjs',import.meta.url));
const command='"'+process.execPath+'" "'+launcher+'"';
const result=spawnSync('schtasks.exe',['/Create','/SC','ONLOGON','/TN',name,'/TR',command,'/IT'],{stdio:'inherit'});
if(result.status!==0)process.exit(result.status||1);
console.log('NARDI-Backend registered for sign-in.');
