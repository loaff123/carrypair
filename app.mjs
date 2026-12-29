import {model,solve,baseline} from './core.mjs'
import {fmt,csv,parse,asText,strictJSON} from './formats.mjs'
const el=id=>document.getElementById(id)
const put=(id,s)=>el(id).textContent=s
let zh=false,sample=null,job,M,R,B,index=0,order=0,request=0
const t=(en,cn)=>zh?cn:en
const signed=n=>(n>0?'+':'')+fmt(n)
function save(name,data){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([data],{type:name.endsWith('.csv')?'text/csv':'application/json'}))
  a.download='carrypair-'+name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function load(data,i=0){
  const m=model(data),r=solve(data),b=baseline(data)
  job=data;M=m;R=r;B=b;index=i
  el('pick').replaceChildren(...M.rows.map((row,i)=>new Option((i+1)+' · '+row.id,i)))
  render()
}
function plot(){
  if(!R?.ok)return
  const limit=Math.max(500,Math.ceil(B.peak/250)*250)
  for(const d of [0,1]){
    const node=el(d?'b':'a')
    const w=node.clientWidth,h=matchMedia('(max-width:690px)').matches?137:174
    const x=i=>52+(w-66)*i/M.n,y=v=>h/2-5-v*(h-42)/2/limit
    const line=(r,color,style)=>'<polyline points="'+[0,...r.paths[d]].map((v,i)=>x(i)+','+y(v)).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="2.5" '+style+'/>'
    const k=d?M.rows[index].rank:index+1
    const val=R.paths[d][k-1]
    const desc=t('Step ','第 ')+k+t(', drift ',' 步，偏差 ')+signed(val)
    node.innerHTML='<svg role="img" aria-label="'+desc+'" viewBox="0 0 '+w+' '+h+'">'+
      '<rect fill="#e0f4ec" x="52" y="'+y(R.peak)+'" width="'+(w-66)+'" height="'+(y(-R.peak)-y(R.peak))+'"/>'+
      [limit,0,-limit].map(v=>'<path stroke="'+(v?'#d7e0dc':'#9daea8')+'" d="M52 '+y(v)+' H'+(w-14)+'"/><text text-anchor="end" x="46" y="'+(y(v)+4)+'">'+(v?Number(fmt(v)):0)+'</text>').join('')+
      line(B,'#ab4817','stroke-dasharray="6 4"')+line(R,'#006455','')+
      '<path stroke="#006455" stroke-dasharray="2 3" d="M'+x(k)+' 12V'+(h-20)+'"/><circle cx="'+x(k)+'" cy="'+y(val)+'" r="5" fill="#006455" stroke="white" stroke-width="2"/>'+
      [...new Set([0,Math.floor(M.n/2),M.n])].map(i=>'<text x="'+x(i)+'" y="'+(h-3)+'" text-anchor="middle">'+i+'</text>').join('')+'</svg>'
  }
}
function inspect(i){
  index=i
  el('pick').value=i
  const r=M.rows[i],fixed=M.f[i]===0
  for(const dir of ['free','down','up']){
    el(dir).setAttribute('aria-pressed',dir===r.lock)
    el(dir).disabled=fixed
  }
  const extra=R.extra?.[i]
  put('impact',fixed?t('Already whole.','已经是整数。'):r.lock!=='free'?t('Locked. Select Free to reconsider this line.','已锁定。选择自由可重新分配。'):!R.ok?t('Release a lock to restore the total.','请解除锁定以恢复合计。'):
    extra===null?t('Reversing this line cannot preserve this peak and total.','此行改向无法同时保持当前偏差上限与合计。'):
    extra===0?t('Another optimal plan reverses this line at no extra cost.','另一个最优方案可无代价地改变此行方向。'):
    t('Reverse at the same peak for ','保持上限并改向，逐行误差和增加 ')+signed(extra)+t(' in total line error.','。'))
  el('detail').innerHTML='<strong>'+fmt(r.m)+(R.ok?' → '+R.values[i]:'')+'</strong><p>'+
    t('Input ','输入 ')+(i+1)+(R.ok?' · '+signed(R.paths[0][i]):'')+'<br>'+
    t('Rank ','排名 ')+r.rank+(R.ok?' · '+signed(R.paths[1][r.rank-1]):'')+'</p>'
  for(const button of el('body').querySelectorAll('button')){
    const active=Number(button.dataset.i)===i
    button.setAttribute('aria-pressed',active)
    button.closest('tr').classList.toggle('active',active)
  }
  plot()
}
function render(){
  document.documentElement.lang=zh?'zh-CN':'en'
  document.title=t('CarryPair · Budget rounding','CarryPair · 预算取整')
  for(const node of document.querySelectorAll('[data-t]'))node.textContent=node.dataset.t.split('|')[+zh]
  put('lang',t('简体中文','English'))
  if(!M)return
  el('overview').hidden=!R.ok
  el('csv').disabled=!R.ok
  el('reset').disabled=!sample
  const locks=job.rows.filter(r=>r.lock!=='free').length
  el('unlock').disabled=!locks
  put('tag',(JSON.stringify(job)===JSON.stringify(sample)?t('Festival · synthetic demo','节庆预算 · 合成样例'):t('Working budget','当前预算'))+'   /   '+M.n+t(' lines',' 行'))
  put('error',R.ok?'':t('Locks prevent the required total of ','锁定后无法达到目标总额 ')+R.target+t('. Reachable range ', '。可达范围 ')+R.range.join(' … '))
  if(R.ok){
    put('total',R.target)
    put('exact',t('Exact ','精确值 ')+fmt(M.total))
    put('peak',fmt(R.peak))
    put('versus',t('Remainder ','最大余数法 ')+fmt(B.peak))
    put('loss',fmt(R.error))
    put('cost',t('Remainder ','最大余数法 ')+fmt(B.error))
    put('ties',R.extra.filter(v=>v===0).length+' / '+M.n)
    put('locked',locks+t(' lines locked',' 行已锁定'))
  }
  const proof=R.proof?.type
  put('proof',!R.ok?t('Locked total conflict.','锁定与目标总额冲突。'):t('Peak lower bound from ','偏差下界来自')+
    (proof==='cut'?t('a network cut','网络割'):proof==='interval'?t('a prefix interval','前缀区间'):t('the final total','最终合计'))+t('. Verify both files offline.','。可离线核验两个文件。'))
  el('input').setAttribute('aria-pressed',order===0)
  el('rank').setAttribute('aria-pressed',order===1)
  document.querySelector('.scroll').setAttribute('aria-label',t('Allocation','逐行分配'))
  el('body').replaceChildren(...(order?M.b:M.a).map((i,k)=>{
    const tr=document.createElement('tr'),btn=document.createElement('button'),r=M.rows[i]
    btn.textContent=r.id+({free:'',up:' ↑',down:' ↓'})[r.lock]
    btn.dataset.i=i
    btn.onclick=()=>{inspect(i);el('pick').focus()}
    tr.insertCell().append(btn)
    for(const v of [r.rank,fmt(r.m),R.ok?R.values[i]:'—',R.ok?signed(R.paths[order][k]):'—',R.extra?.[i]!=null?signed(R.extra[i]):'—'])tr.insertCell().textContent=v
    return tr
  }))
  inspect(index)
}
el('pick').onchange=()=>inspect(Number(el('pick').value))
for(const dir of ['free','down','up','unlock'])el(dir).onclick=()=>{
  const j=structuredClone(job)
  if(dir==='unlock')j.rows.forEach(r=>r.lock='free')
  else j.rows[index].lock=dir
  load(j,index)
}
el('input').onclick=()=>{order=0;render()}
el('rank').onclick=()=>{order=1;render()}
el('reset').onclick=()=>{order=0;load(sample,7)}
el('lang').onclick=()=>{zh=!zh;render()}
el('help').onclick=()=>el('guide').showModal()
el('close').onclick=()=>el('guide').close()
el('edit').onclick=()=>{
  put('bad','')
  el('data').value=job?asText(job):'id,amount,rank,lock\n'
  el('editor').showModal()
}
el('editor').onclose=()=>{request++;el('apply').disabled=false}
el('cancel').onclick=()=>el('editor').close()
el('open').onclick=()=>el('file').click()
const invalid=e=>put('bad',t('Check data · ','请检查数据 · ')+e.message.slice(0,90))
el('data').oninput=()=>{request++;el('apply').disabled=false;put('bad','')}
el('file').onchange=async()=>{
  const f=el('file').files[0]
  if(!f)return
  el('file').value=''
  const id=++request
  el('apply').disabled=true
  try{
    if(f.size>1048576)throw Error('>1 MiB')
    const raw=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())
    if(id!==request)return
    const j=/^\s*\{/.test(raw)?strictJSON(raw):parse(raw)
    model(j)
    el('data').value=asText(j)
    put('bad','')
    el('apply').disabled=false
  }catch(e){if(id===request)invalid(e)}
}
el('apply').onclick=()=>{
  try{const j=parse(el('data').value);order=0;load(j);el('editor').close()}catch(e){invalid(e)}
}
el('csv').onclick=()=>save('plan.csv',csv(job,R))
el('job').onclick=()=>save('job.json',JSON.stringify(job)+'\n')
el('report').onclick=()=>save('proof.json',JSON.stringify({job,result:R})+'\n')
new ResizeObserver(plot).observe(el('a'))
for(const name of ['reset','csv','job','report','edit'])el(name).disabled=true
el('table').hidden=el('overview').hidden=document.querySelector('aside').hidden=true
render()
try{
  const res=await fetch('./examples/festival.json')
  if(!res.ok)throw Error('demo')
  sample=await res.json()
  model(sample)
  if(sample.rows.length<8)throw Error('demo')
  el('table').hidden=document.querySelector('aside').hidden=false
  for(const name of ['reset','csv','job','report','edit'])el(name).disabled=false
  load(sample,7)
}catch{
  put('error','Demo unavailable. Reload to retry. / 样例不可用，请刷新。')
}
