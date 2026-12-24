import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGameApi } from '../tgcloud/lib/rooms.js';

test('history records accepted actions and survives loading the room',async()=>{
  const rows=new Map();
  const store={get:id=>structuredClone(rows.get(id)),insert:r=>{rows.set(r.id,structuredClone(r));return true;},
    update:(r,rev)=>{if(rows.get(r.id)?.rev!==rev)return false;rows.set(r.id,structuredClone(r));return true;}};
  const api=makeGameApi(store), first={id:1}, second={id:2};
  const room=await api({action:'create'},first);
  const joined=await api({action:'join',id:room.id},second);
  const player=joined.game.turn===0?first:second;
  const state=await api({action:'state',id:room.id},player);
  const move={action:'move',id:room.id,rev:state.rev,...state.legal[0]};
  await api(move,player);await api(move,player);
  const restored=await makeGameApi(store)({action:'state',id:room.id},first);
  assert.deepEqual(restored.history.map(e=>e.action),['join','move']);
  assert.equal(restored.history[1].die,move.die);
});
