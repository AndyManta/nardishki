import { db, EndpointError } from 'sdk';
import { eq, and, gte } from 'sdk/db';
import { nardyRooms as rows } from '../schema.js';
import { makeGameApi } from '../lib/rooms.js';

// Raw writes expose rowsAffected; compare-and-swap prevents a double move.
const store={
  async recent(owner,since) { return db.$count(rows,and(eq(rows.owner,owner),gte(rows.created,since))); },
  async get(id) {const r=await db.select().from(rows).where(eq(rows.id,id)).get();return r?JSON.parse(r.data):null;},
  async insert(r) {
    const result=await db.run('INSERT OR IGNORE INTO nardy_rooms (id,owner,created,updated,rev,data) VALUES (:id,:owner,:created,:updated,:rev,:data)',{
      ':id':r.id, ':owner':r.players[0].id, ':created':r.updated, ':updated':r.updated, ':rev':r.rev, ':data':JSON.stringify(r)});
    return result.rowsAffected===1;
  },
  async update(r,rev) {
    const result=await db.run('UPDATE nardy_rooms SET rev=:rev, updated=:updated, data=:data WHERE id=:id AND rev=:old',{
      ':rev':r.rev, ':updated':r.updated, ':data':JSON.stringify(r), ':id':r.id, ':old':rev});
    return result.rowsAffected===1;
  },
};
export default async function (input,ctx) {
  const result=await makeGameApi(store)(input,ctx.initData.user);
  if (result.error) throw new EndpointError(result.message,{code:result.error});
  return result;
}
