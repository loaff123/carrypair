// Monetary arithmetic stays in integer thousandths of a display unit.
const floor=m=>Math.floor(m/1000)
const frac=m=>m-1000*floor(m)
const sum=a=>a.reduce((x,y)=>x+y,0)
const nearest=m=>m<0?-floor(-m+500):floor(m+500)
const each=n=>Array.from({length:n},(_,i)=>i)

export function model(job){
  const rows=job?.rows
  if(!Array.isArray(rows)||Object.keys(job).join()!=='rows'||!rows.length||rows.length>400)throw Error('rows')
  const n=rows.length,ids=new Set(),ranks=new Set()
  rows.forEach((r,i)=>{
    if(!r||Object.keys(r).sort().join()!=='id,lock,m,rank')throw Error('fields '+(i+1))
    const {m,id,rank,lock}=r
    if(typeof id!=='string'||!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,31}$/u.test(id)||id.trim()!==id||ids.has(id))throw Error('id '+(i+1))
    if(!Number.isInteger(m)||Math.abs(m)>999999999999)throw Error('amount '+(i+1))
    if(!Number.isInteger(rank)||rank<1||rank>n||ranks.has(rank))throw Error('rank '+(i+1))
    if(!['free','up','down'].includes(lock)||(!frac(m)&&lock!=='free'))throw Error('lock '+(i+1))
    ids.add(id);ranks.add(rank)
  })
  const a=each(n),b=a.slice().sort((i,j)=>rows[i].rank-rows[j].rank)
  const total=sum(rows.map(r=>r.m)),target=nearest(total)
  const base=rows.map(r=>floor(r.m)),f=rows.map(r=>frac(r.m))
  const lower=rows.map(r=>+(r.lock==='up'))
  const upper=rows.map((r,i)=>+(r.lock!=='down'&&f[i]>0))
  return {n,rows,a,b,base,f,total,target,k:target-sum(base),lower,upper}
}

export function score(M,values){
  const diff=values.map((v,i)=>1000*v-M.rows[i].m)
  const prefix=order=>{
    let d=0
    return order.map(i=>d+=diff[i])
  }
  const paths=[prefix(M.a),prefix(M.b)]
  return {values,paths,peak:Math.max(...paths.flat().map(Math.abs)),error:sum(diff.map(Math.abs))}
}

// Largest remainder under a shared total, respecting locks.
export function baseline(job){
  const M=model(job),v=M.base.map((x,i)=>x+M.lower[i])
  let need=M.target-sum(v)
  for(const i of M.a.slice().sort((i,j)=>M.f[j]-M.f[i])){
    if(need>0&&M.upper[i]>M.lower[i]){v[i]++;need--}
  }
  return need?null:score(M,v)
}

// Round the running sum in input order. Only a baseline for unlocked jobs.
export function running(job){
  const M=model(job)
  if(M.rows.some(r=>r.lock!=='free'))throw Error('locks')
  // Keep the half tie direction constant across zero so integer lines stay exact.
  const round=m=>floor(m+(M.total<0?499:500))
  let s=0
  return score(M,M.rows.map(r=>{
    const last=round(s)
    s+=r.m
    return round(s)-last
  }))
}

function graph(n){
  const g=each(n).map(()=>[])
  function arc(u,v,cap,cost){
    const e={u,v,cap,cost},rev={u:v,v:u,cap:0,cost:-cost}
    e.back=rev;rev.back=e
    g[u].push(e);g[v].push(rev)
    return e
  }
  return {g,arc}
}

// Queue Bellman-Ford. A virtual zero source reaches all nodes for the dual.
function paths(g,start,price=false){
  const dist=g.map(()=>start===null?0:Infinity),via=[],queued=[]
  const q=start===null?each(g.length):[start]
  for(const i of q){queued[i]=true;dist[i]=0}
  for(let k=0;k<q.length;k++){
    const u=q[k]
    queued[u]=false
    for(const e of g[u]){
      const v=e.v,d=dist[u]+(price?e.cost:1)
      if(e.cap&&d<dist[v]){
        via[v]=e;dist[v]=d
        if(!queued[v]){q.push(v);queued[v]=true}
      }
    }
  }
  return {dist,via}
}

// Send k round-ups down the first chain, through row arcs, then
// back up the second chain. Each chain edge carries one prefix count.
function route(M,bound,price){
  const {a,b,n,f,k,rows,lower,upper}=M,S=2*n,T=S+1
  if(Math.abs(1000*M.target-M.total)>bound)return {type:'total'}
  const {g,arc}=graph(T+1),balance=g.map(()=>0)
  function add(u,v,l,h,c=0){
    balance[u]-=l;balance[v]+=l
    return arc(u,v,h-l,c)
  }
  const lines=a.map(i=>add(i,n+rows[i].rank-1,lower[i],upper[i],2000-2*f[i]))
  add(S-1,n-1,k,k)
  for(const order of [a,b]){
    let t=0
    for(let i=0;i<n-1;i++){
      t+=f[order[i]]
      const l=Math.max(0,Math.ceil((t-bound)/1000)),h=Math.min(i+1,Math.floor((t+bound)/1000))
      if(h<l)return {type:'interval',order:order===a?0:1,index:i}
      if(order===a)add(i+1,i,l,h)
      else add(n+i,n+i+1,l,h)
    }
  }
  let need=0
  for(let i=0;i<S;i++){
    if(balance[i]>0){arc(S,i,balance[i],0);need+=balance[i]}
    if(balance[i]<0)arc(i,T,-balance[i],0)
  }
  while(need){
    const {via,dist}=paths(g,S,price)
    if(!via[T])return {type:'cut',inside:each(S).filter(i=>isFinite(dist[i])),deficit:need}
    let d=need
    for(let v=T;v!==S;v=via[v].u)d=Math.min(d,via[v].cap)
    for(let v=T;v!==S;v=via[v].u){via[v].cap-=d;via[v].back.cap+=d}
    need-=d
  }
  if(!price)return null
  const residual=g.slice(0,S).map(es=>es.filter(e=>e.v<S&&e.cap))
  const dual=paths(residual,null,true).dist
  // Reversing one row requires a return path to complete its cycle.
  const extra=lines.map((e,i)=>{
    if(lower[i]===upper[i])return null
    const step=e.cap?e:e.back
    const delta=step.cost+paths(residual,step.v,true).dist[step.u]
    return isFinite(delta)?delta:null
  })
  const values=lines.map((e,i)=>M.base[i]+lower[i]+e.back.cap)
  return {ok:true,target:M.target,...score(M,values),extra,dual}
}

export function solve(job){
  const M=model(job),range=[sum(M.lower),sum(M.upper)].map(x=>x+sum(M.base))
  if(M.target<range[0]||M.target>range[1])return {ok:false,target:M.target,range}
  let hi=baseline(job).peak,lo=-1
  while(hi-lo>1){
    const mid=Math.floor((hi+lo)/2)
    if(route(M,mid,false))lo=mid
    else hi=mid
  }
  const result=route(M,hi,true)
  if(!result.ok||result.peak!==hi)throw Error('internal bound')
  return {...result,proof:route(M,lo,false)}
}
