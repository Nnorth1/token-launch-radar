import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseSnapshot, buildRadar, boardIssue, impliedValue, MODEL } from '../lib/model.ts';
import { buildDossier } from '../vendor/makefun-board.ts';

const snapshot = parseSnapshot(readFileSync(process.argv[2], 'utf8'));
const { board, radar } = buildRadar(snapshot);
assert.equal(boardIssue(board,snapshot),null);
assert.deepEqual(JSON.parse(readFileSync('out/board.json','utf8')).rows,board);
assert.equal(snapshot.watchlist.filter(slug=>board.some(r=>r.slug===slug)).length,40);
assert.ok(board.every(r=>r.token_status==='pre-token' && r.symbol===null && r.gecko_id===null && r.mcap_usd===null));
assert.ok(radar.live.every(r=>r.symbol!==null || r.gecko_id!==null || r.mcap_usd!==null));
assert.ok(board.filter(r=>!r.watchlist).every(r=>!['Bridge','Canonical Bridge','Liquid Staking','Liquid Restaking'].includes(r.category ?? '')));
for(const row of board) {
  assert.equal(row.implied_value_usd,Math.max(1,Math.round(row.tvl_usd*row.model.base_multiple*row.model.growth_multiplier*row.model.maturity_multiplier)));
  assert.ok(row.farm_steps.every(s=>/Cost:|cost:|budget:|Budget:/.test(s)&&/Duration:/.test(s)));
}
const p=snapshot.protocols[0];
const neutral={...p,tvl_usd:100000000,change_7d:0,listed_at:null};
assert.equal(impliedValue({...neutral,tvl_usd:200000000},snapshot.as_of).implied,2*impliedValue(neutral,snapshot.as_of).implied);
assert.equal(impliedValue({...neutral,change_7d:1000000},snapshot.as_of).growthMult,1.3);
assert.equal(impliedValue({...neutral,change_7d:-1000000},snapshot.as_of).growthMult,0.8);
assert.equal(impliedValue(neutral,snapshot.as_of).maturityMult,MODEL.maturity_floor);
assert.ok(impliedValue({...neutral,listed_at:'2020-01-01'},snapshot.as_of).implied>impliedValue(neutral,snapshot.as_of).implied);
assert.equal(impliedValue({...neutral,name:'Different name'},snapshot.as_of).implied,impliedValue(neutral,snapshot.as_of).implied);
const sources=readdirSync('dashboard');
let bytes=0;
for(const file of sources) {
  const text=readFileSync(join('dashboard',file),'utf8'); bytes+=Buffer.byteLength(text);
  if(file.endsWith('.css'))assert.ok(!/https?:\/\//i.test(text));
  if(file.endsWith('.html'))assert.ok(!/=\s*["'][^"']*https?:\/\//i.test(text));
  if(file.endsWith('.js'))assert.ok(!/\b(fetch|XMLHttpRequest|WebSocket)\b/.test(text));
}
assert.ok(bytes<64000);
assert.ok(statSync('out/board.json').size<8*1024*1024);
assert.ok(statSync('out/dossier.json').size<1.5*1024*1024);
assert.deepEqual(readFileSync('out/dossier.json'),Buffer.from(buildDossier('out',{text_max_bytes:65536})));
const screenshots=readdirSync('screenshots').map(name=>{
  const png=readFileSync(join('screenshots',name));
  assert.equal(png.subarray(1,4).toString(),'PNG');
  const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
  assert.ok(Math.max(width,height)<=1440&&Math.min(width,height)>=800&&png.length<450000);
  assert.deepEqual(png,readFileSync(join('out/screenshots',name)));
  return {name,width,height,bytes:png.length};
});
console.log(JSON.stringify({checks:'PASS',board:board.length,watchlist:'40/40',live:radar.live.length,board_bytes:statSync('out/board.json').size,dossier_bytes:statSync('out/dossier.json').size,dashboard_bytes:bytes,screenshots},null,2));
