import { start, legal, rollDice, move, finish } from './game.js';
const abc='23456789abcdefghjkmnpqrstuvwxyz';
export const roomPattern=/^[23456789abcdefghjkmnpqrstuvwxyz]{14}$/;
export const day=86400*1000;

export function makeGameApi(store, {rand=Math.random, now=Date.now}={}) {
  const uniform = n => {
    if (typeof globalThis.crypto?.getRandomValues==='function' && rand===Math.random) {
      const b=new Uint32Array(1), max=2**32-(2**32%n);
      do { globalThis.crypto.getRandomValues(b); } while (b[0]>=max);
      return b[0]%n;
    }
    return Math.floor(rand()*n);
  };
  const roll=()=>1+uniform(6);
  const view=(r,seat,since)=>r.rev===since ? {same:true, id:r.id, rev:r.rev} : {
    id:r.id, rev:r.rev, seat, names:r.players.map(p=>p.name), game:r.game,
    legal:r.game?.turn===seat ? legal(r.game):[], rematch:r.rematch,
    round:r.round, score:r.score, history:r.history||[],
  };
  const bad=(error,message)=>({error,message});
  return async (input,user)=> {
    if (!user?.id) return bad('AUTH','Открой игру внутри Telegram.');
    const name=[user.first_name,user.last_name].filter(Boolean).join(' ').replace(/\s+/g,' ').trim().slice(0,48)||'Игрок';
    const self={id:String(user.id),name};
    const {action, id, rev}=input||{};
    if (action==='create') {
      if (store.recent && await store.recent(self.id,now()-60_000)>=5) return bad('LIMIT','Слишком много новых столов. Попробуй через минуту.');
      for (let i=0;i<5;i++) {
        const code=Array.from({length:14},()=>abc[uniform(abc.length)]).join('');
        const r={id:code, rev:0, updated:now(),players:[self],game:null,round:1,score:[0,0],rematch:[false,false]};
        if (await store.insert(r)) return view(r,0);
      }
      return bad('BUSY','Не удалось создать стол. Попробуй ещё раз.');
    }
    if (typeof id!=='string'||!roomPattern.test(id)) return bad('CODE','Проверь код стола.');
    for (let retry=0;retry<3;retry++) {
      const r=await store.get(id);
      if (!r || now()-r.updated>30*day) return bad('MISSING','Стол не найден или срок приглашения истёк.');
      let seat=r.players.findIndex(p=>p.id===self.id);
      if (action==='state') return seat<0?bad('JOIN','Сначала войди за стол.'):view(r,seat,rev);
      let game=r.game, players=r.players, rematch=r.rematch.slice(), score=r.score.slice(), round=r.round;
      if (action==='join') {
        if (seat>=0) return view(r,seat);
        if (players.length===2) return bad('FULL','За этим столом уже два игрока.');
        seat=1; players=[players[0],self]; game=start(roll);
      } else {
        if (seat<0) return bad('JOIN','Сначала войди за стол.');
        if (rev!==r.rev) return view(r,seat);
        if (!game) return bad('WAIT','Подожди, пока друг присоединится.');
        if (action==='rematch' && game.phase==='won') {
          if (rematch[seat]) return view(r,seat);
          rematch[seat]=true;
          if (rematch.every(Boolean)) {game=start(roll); round++; rematch=[false,false];}
        } else if (action==='resign' && game.phase!=='won') {
          game={...game,phase:'won',winner:1-seat,resigned:seat}; score[1-seat]++;
        } else {
          if (game.turn!==seat) return bad('TURN','Сейчас ход соперника.');
          if (action==='move') game=move(game,input);
          else if (action==='roll') game=rollDice(game,roll);
          else if (action==='finish') game=finish(game);
          else return bad('ACTION','Неизвестное действие.');
          if (!game) return bad('MOVE','Сейчас так сходить нельзя.');
          if (game.phase==='won' && r.game.phase!=='won') score[game.winner]++;
        }
      }
      const updated=now();
      const event={action,seat,round,at:updated};
      if(action==='move')Object.assign(event,{from:input.from,to:input.to,die:input.die});
      if(action==='roll'||action==='join'||(action==='rematch'&&round!==r.round))event.dice=game?.shown;
      const history=[...(r.history||[]),event].slice(-2000);
      const next={...r,game,players,rematch,score,round,rev:r.rev+1,updated,history};
      if (await store.update(next,r.rev)) return view(next,seat);
    }
    return bad('BUSY','Стол обновляется. Попробуй ещё раз.');
  };
}
