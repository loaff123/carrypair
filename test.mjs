import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {solve,model,score,baseline,running} from './core.mjs'
import {parse,asText,csv} from './formats.mjs'
import job from './examples/festival.json' with {type:'json'}
const make=(...a)=>({rows:a.map((m,i)=>({id:'R'+i,rank:a.length-i,m,lock:'free'}))})
test('two orders',()=>{
  assert.deepEqual([baseline,running,solve].map(f=>f(job).peak),[1950,1400,700])
  const r=solve(job)
  assert.equal(r.error,5450)
  assert.equal(r.proof.type,'cut')
  assert.equal(r.target,101)
  assert.deepEqual(JSON.parse(JSON.stringify({job,result:r})),JSON.parse(readFileSync('evidence/plan.json')))
})
test('force all alternatives',()=>{
  const r=solve(job)
  job.rows.forEach(({m},i)=>{
    const a=structuredClone(job)
    a.rows[i].lock=r.values[i]*1000<m?'up':'down'
    const b=solve(a)
    assert.equal(r.extra[i],b.ok&&b.peak===r.peak?b.error-r.error:null)
  })
})
for(const sign of [1,-1])test('crossing zero '+sign,()=>{
  const j=make(-500*sign,1000*sign)
  for(const fn of [running,baseline,solve])assert.deepEqual(fn(j).values,[0,sign])
  assert.equal(solve(make(500*sign)).target,sign)
})
test('locks',()=>{
  const a=parse(readFileSync('examples/conflict.csv','utf8'))
  assert.deepEqual(solve(a),{ok:false,target:2,range:[4,4]})
  assert.throws(()=>csv(a,solve(a)))
  assert.throws(()=>running(a))
  assert.equal(baseline(a),null)
})
test('large signed totals',()=>{
  const a=make(...Array(400).fill(-999999999999))
  assert.equal(solve(a).target,-400000000000)
})
test('exact zero',()=>{
  const a=make(0,1000,-1000)
  assert.equal(solve(a).peak,0)
  assert.deepEqual(solve(a).extra,[null,null,null])
})
for(const [key,value] of Object.entries({m:1.5,rank:2,id:'=A',lock:'free ',extra:true}))test('reject '+key,()=>{
  const a=make(100,200);a.rows[1][key]=value
  assert.throws(()=>solve(a))
})
for(const row of ['a,1.0001,1,up','a,1e4,1,free','-a,1,1,free','b,1,1,up','b,1,0,free','b,1,1,down,more','b,1,1,free\nb,2,2,free','b,1,1,free\nc,2,1,free',''])test('bad row '+JSON.stringify(row),()=>assert.throws(()=>parse('id,amount,rank,lock\n'+row)))
test('TSV and CSV round trip',()=>{
  const a=make(-1,1,505,12000,999999999999)
  a.rows[0].id='补贴'
  for(const d of ['\t',','])assert.deepEqual(parse('\uFEFF'+asText(a,d).replaceAll('\n','\r\n')),a)
})
test('corrupted cut',()=>{
  const r=spawnSync(process.execPath,['cli.mjs','verify','examples/festival.json','evidence/damaged.json'])
  assert.equal(r.status,1)
  assert.match(r.stderr.toString(),/report mismatch/)
})
import {strictJSON} from './formats.mjs'
test('duplicate keys and accidental decimals',()=>{
  assert.throws(()=>strictJSON('{"m":1,"m":3}'))
  assert.throws(()=>strictJSON('{"m":1.00000000000000001}'))
  assert.deepEqual(strictJSON('{"name": "A  \\u0042"}'),{name:'A  B'})
})
