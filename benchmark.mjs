import {solve,baseline,running} from './core.mjs'
import {cpus} from 'node:os'
import assert from 'node:assert/strict'
const seed=291207
let state=seed
const pick=n=>Math.floor(n*((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296))
function sample(n){
  const ranks=Array.from({length:n},(_,i)=>i+1)
  return {rows:Array.from({length:n},(_,i)=>({
    id:'L'+(i+1),m:pick(80001)-15000,rank:ranks.splice(pick(ranks.length),1)[0],lock:'free'
  }))}
}
const methods=[baseline,running,solve],ms=[0,0,0]
const inputs=Array.from({length:600},()=>sample(8+pick(53)))
const fixtures={}
for(const job of inputs.slice(0,20))for(const method of methods)method(job)
const rows=inputs.map((job,i)=>{
  const scores=[]
  for(let j=0;j<3;j++){
    const k=(j+i)%3,t=performance.now()
    const r=methods[k](job)
    ms[k]+=performance.now()-t
    scores[k]=[r.peak,r.error]
  }
  const [a,b,c]=scores
  for(const d of [a,b])assert(c[0]<d[0]||c[0]===d[0]&&c[1]<=d[1])
  assert(a[1]<=c[1])
  if(a[0]===c[0])fixtures.tie??={i,job,scores}
  if(b[0]===c[0])fixtures.runningTie??={i,job,scores}
  if(c[1]>a[1])fixtures.cost??={i,job,scores}
  return scores
})
const summary=methods.map((method,i)=>({
  name:method.name,ms:+ms[i].toFixed(3),
  peakSum:rows.reduce((s,r)=>s+r[i][0],0),errorSum:rows.reduce((s,r)=>s+r[i][1],0),
  peakWinsByJoint:rows.filter(r=>r[2][0]<r[i][0]).length,
  errorLossesByJoint:rows.filter(r=>r[2][1]>r[i][1]).length
}))
const stress=[]
for(const kind of ['random','halves','locked']){
  const job=sample(400)
  if(kind==='halves')job.rows.forEach(r=>r.m=500)
  if(kind==='locked')job.rows.forEach((r,i)=>{if(r.m%1000&&i<120)r.lock='down'})
  const t=performance.now(),r=solve(job)
  const ms=+(performance.now()-t).toFixed(3)
  assert(r.ok&&ms<5000)
  stress.push({kind,peak:r.peak,error:r.error,ms})
}
const rssKiB=process.resourceUsage().maxRSS
assert(rssKiB<384*1024)
console.log(JSON.stringify({seed,node:process.version,cpu:cpus()[0].model,summary,fixtures,stress,rssKiB,rows}))
