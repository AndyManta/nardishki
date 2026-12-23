export const mod = x => (x + 24) % 24;
export const head = p => p * 12;
const progress = (point, p) => mod(point - head(p));
const sign = p => p ? -1 : 1;

export function start(roll) {
  let a, b;
  do { a=roll(); b=roll(); } while (a===b);
  const board=Array(24).fill(0);
  board[0]=15; board[12]=-15;
  const turn=+(b>a);
  return {board, off:[0,0], turn, starter:turn, opening:[a,b], shown:[a,b], dice:[a,b], limit:1,
    usedHead:0, turns:[0,0], phase:'move', winner:null, passed:null, last:null};
}

// A solid run of six cannot have the entire opposing army behind it on its route.
function blocked(board, p, opponentOff, to) {
  if (opponentOff) return false;
  const ours=sign(p), other=1-p;
  let furthest=-1;
  for (let i=0;i<24;i++) if (board[i]*ours<0) furthest=Math.max(furthest,progress(i,other));
  const at=progress(to,other);
  for (let i=Math.max(furthest+1,at-5);i<=Math.min(18,at);i++) {
    let n=0;
    while (n<6 && board[mod(head(other)+i+n)]*ours>0) n++;
    if (n===6) return true;
  }
  return false;
}

function candidates(g) {
  const p=g.turn, s=sign(p), h=head(p);
  let max=-1;
  for (let i=0;i<24;i++) if (g.board[i]*s>0) max=Math.max(max,24-progress(i,p));
  const out=[];
  for (const die of new Set(g.dice)) for (let from=0;from<24;from++) {
    if (g.board[from]*s<=0 || (from===h && g.usedHead>=g.limit)) continue;
    const left=24-progress(from,p);
    const to=die>=left?-1:mod(from+die);
    if (to<0 ? max>6 || (die>left && left!==max) : g.board[to]*s<0) continue;
    if (to>=0 && !g.board[to] && !g.off[1-p]) {
      const b=g.board.slice(); b[from]-=s; b[to]+=s;
      if (blocked(b,p,g.off[1-p],to)) continue;
    }
    out.push({from,to,die});
  }
  return out;
}

function apply(g,m) {
  const board=g.board.slice(), off=g.off.slice(), dice=g.dice.slice(), s=sign(g.turn);
  board[m.from]-=s;
  if (m.to<0) off[g.turn]++; else board[m.to]+=s;
  dice.splice(dice.indexOf(m.die),1);
  return {...g,board,off,dice,usedHead:g.usedHead+(m.from===head(g.turn)?1:0)};
}

export function legal(g) {
  if (!g || g.phase!=='move' || !g.dice.length) return [];
  const memo=new Map();
  function depth(x) {
    if (!x.dice.length) return 0;
    const key=x.board.join(',')+';'+x.dice.join('')+';'+x.usedHead;
    if (memo.has(key)) return memo.get(key);
    let best=0;
    for (const m of candidates(x)) {
      best=Math.max(best,1+depth(apply(x,m)));
      if (best===x.dice.length) break;
    }
    memo.set(key,best);
    return best;
  }
  let best=0, moves=[];
  for (const m of candidates(g)) {
    const n=1+depth(apply(g,m));
    if (n>best) { best=n; moves=[]; }
    if (n===best) moves.push(m);
  }
  if (best===1 && moves.length) {
    const die=Math.max(...moves.map(m=>m.die));
    moves=moves.filter(m=>m.die===die);
  }
  return moves;
}

export function rollDice(g,roll) {
  if (g.phase!=='roll') return null;
  const a=roll(), b=roll();
  const x={...g,shown:[a,b],dice:a===b?[a,a,a,a]:[a,b],usedHead:0,
    limit:g.turn!==g.starter && !g.turns[g.turn] && a===b && [3,4,6].includes(a)?2:1,
    phase:'move',passed:null,last:null};
  return legal(x).length ? x : {...x,phase:'confirm',passed:g.turn};
}

export function move(g,{from,to,die}) {
  const m=legal(g).find(x=>x.from===from && x.to===to && x.die===die);
  if (!m) return null;
  const x={...apply(g,m),last:{...m,player:g.turn}};
  if (x.off[g.turn]===15) return {...x,phase:'won',winner:g.turn};
  return legal(x).length ? x : {...x,phase:'confirm'};
}

export function finish(g) {
  if (g.phase!=='confirm') return null;
  const turns=g.turns.slice(); turns[g.turn]++;
  return {...g,turns,turn:1-g.turn,dice:[],phase:'roll'};
}
