import { api } from 'sdk';
export default async function (m) {
  if(m.chat?.type!=='private'||!/^\/(start|help)(?:@\w+)?(?:\s|$)/.test(m.text||'')) return;
  const me=await api.getMe();
  await api.sendMessage({chat_id:m.chat.id,text:'Длинные нарды для двоих 🎲\nОткрой игру, создай стол и отправь другу приглашение.',
    reply_markup:{inline_keyboard:[[{text:'Открыть игру',url:`https://t.me/${me.username}?startapp`}]]}});
}
