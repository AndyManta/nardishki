import test from 'node:test';
import assert from 'node:assert/strict';
import {start,legal,move,finish,rollDice,head} from '../tgcloud/lib/game.js';
import {makeGameApi} from '../tgcloud/lib/rooms.js';
const seq=(...values)=>()=>values.shift();
const pos=(pieces,opponents=[],dice=[1,2],extra={})=>{
  const g=start(seq(6,5)); g.board.fill(0);
  for(const [i,n] of pieces)g.board[i]=n;
  for(const [i,n] of opponents)g.board[i]=-n;
  return {...g,dice,...extra};
};
const memory=()=>{
  const rows=new Map();
  return { get:id=>rows.get(id),insert:r=>!rows.has(r.id)&&!!rows.set(r.id,r),update:(r,rev)=>rows.get(r.id)?.rev===rev&&!!rows.set(r.id,r) };
};

test('Opening uses the higher roll; both heads start with 15 and a single checker leaves',()=>{
  let g=start(seq(4,4,1,4)); assert.equal(g.turn,1);
  assert.equal(g.board[0],15);assert.equal(g.board[12],-15);
  g=move(g,legal(g)[0]);assert.equal(g.usedHead,1);
  assert.ok(legal(g).every(m=>m.from!==12));
});
test('Second player may take two from the head on opening 3–3, 4–4 or 6–6 only',()=>{
  for(const die of [1,2,3,4,5,6]){
    let g=start(seq(2,1));while(g.phase==='move')g=move(g,legal(g)[0]);
    g=rollDice(finish(g),seq(die,die));
    assert.equal(g.limit,[3,4,6].includes(die)?2:1);
    if(die===6){g=move(g,legal(g)[0]);assert.deepEqual(legal(g),[{from:12,to:18,die:6}]);}
  }
});
test('No hit; take larger die when only one can be used, otherwise maximize dice',()=>{
  const g=pos([[0,15]],[[3,1],[12,14]],[1,2]);
  assert.deepEqual(legal(g),[{from:0,to:2,die:2}]);
  const alt=pos([[0,14],[2,1]],[[4,1],[12,14]],[1,2]);
  assert.ok(legal(alt).some(m=>m.die===1));assert.ok(legal(alt).every(m=>m.to!==4));
});
test('Cannot wall in the entire opponent; legal once they have passed or borne off',()=>{
  const own=[[0,1],[1,1],[2,1],[3,1],[4,1],[6,10]];
  // The extra checker fills the gap at 5, making a run of six.
  for(const [opp,can] of [[[[12,15]],false],[[[12,14],[7,1]],true],[[[12,14]],true]]){
    const g=pos([...own,[4,2]],opp,[1],{off:[0,opp.length===1&&can?1:0]});
    assert.equal(legal(g).some(m=>m.from===4&&m.to===5),can);
  }
});
test('Cannot bear off before all checkers are home; overshoot uses the furthest checker',()=>{
  assert.ok(!legal(pos([[17,1],[23,1]],[[12,15]],[1],{off:[13,0]})).some(m=>m.to===-1));
  const g=pos([[20,1],[23,1]],[[12,15]],[6],{off:[13,0]});
  assert.deepEqual(legal(g),[{from:20,to:-1,die:6}]);
  const won=move(pos([[23,1]],[[12,15]],[1],{off:[14,0]}),{from:23,to:-1,die:1});
  assert.equal(won.winner,0);
});
test('Pass requires confirmation and leaves the board intact',()=>{
  const g=pos([[0,15]],[[1,1],[12,14]],[],{phase:'roll'});
  const x=rollDice(g,seq(1,1)); assert.equal(x.passed,0);assert.equal(x.phase,'confirm');
  assert.equal(finish(x).turn,1);assert.deepEqual(x.board,g.board);
});
test('Rooms admit two accounts only; concurrent requests cannot overwrite a turn; rematch needs both',async()=>{
  const api=makeGameApi(memory());const u=[{id:1,first_name:'Миша'},{id:2,first_name:'Саша'},{id:3}];
  const r=await api({action:'create'},u[0]);assert.equal(r.names.length,1);
  let s=await api({action:'join',id:r.id},u[1]);assert.equal(s.seat,1);
  assert.equal((await api({action:'join',id:r.id},u[2])).error,'FULL');
  assert.equal((await api({action:'state',id:r.id},u[2])).error,'JOIN');
  const seat=s.game.turn;
  s=await api({action:'state',id:r.id},u[seat]);
  assert.equal((await api({action:'move',id:r.id,rev:s.rev,...s.legal[0]},u[1-seat])).error,'TURN');
  const both=await Promise.all(s.legal.slice(0,2).map(m=>api({action:'move',id:r.id,rev:s.rev,...m},u[seat])));
  assert.ok(both.every(x=>x.rev===s.rev+1));
  s=await api({action:'resign',id:r.id,rev:both[0].rev},u[1]);assert.equal(s.score[0],1);
  s=await api({action:'rematch',id:r.id,rev:s.rev},u[0]);assert.equal(s.round,1);
  s=await api({action:'rematch',id:r.id,rev:s.rev},u[1]);assert.equal(s.round,2);assert.equal(s.score[0],1);
});
test('30 complete, fixed-seed games preserve the number of checkers and end',()=>{
  let seed=974314;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32),roll=()=>1+Math.floor(rand()*6);
  for(let i=0;i<30;i++){
    let g=start(roll), n=0;
    while(g.phase!=='won'&&n++<2000){
      if(g.phase==='roll')g=rollDice(g,roll);
      else if(g.phase==='confirm')g=finish(g);
      else {const ms=legal(g);assert.ok(ms.length);g=move(g,ms[Math.floor(rand()*ms.length)]);}
      for(const p of [0,1])assert.equal(g.board.reduce((a,v)=>a+Math.max(0,v*(p?-1:1)),0)+g.off[p],15);
      assert.ok(g.board[head(0)]>=-15);
    }
    assert.equal(g.phase,'won');assert.equal(g.off[g.winner],15);
  }
});
