import { table, integer, text } from 'sdk/db';
export const nardyRooms=table('nardy_rooms', {
  id:text('id').primaryKey(),
  owner:text('owner').notNull(),
  created:integer('created').notNull(),
  updated:integer('updated').notNull(),
  rev:integer('rev').notNull(),
  data:text('data').notNull(),
});
