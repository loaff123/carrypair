import {model} from './core.mjs'
export function fmt(m){return (m/1000).toFixed(3)}
export function parse(text){
  if(text.length>100000)throw Error('size')
  const lines=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n')
  const delim=lines[0].includes('\t')?'\t':','
  if(lines[0].split(delim).join(',')!=='id,amount,rank,lock'||lines[0].split(delim).length!==4)throw Error('header')
  const rows=lines.slice(1).map((s,i)=>{
    const [id,v,r,lock,...rest]=s.split(delim)
    if(rest.length||!lock||! /^-?\d{1,9}(?:\.\d{1,3})?$/.test(v)||! /^[1-9]\d{0,2}$/.test(r))throw Error('format '+(i+1))
    const [a,b='']=v.replace('-','').split('.')
    const m=(+a*1000+Number(b.padEnd(3,'0')))*(v.startsWith('-')?-1:1)||0
    return {id,m,rank:Number(r),lock}
  })
  model({rows})
  return {rows}
}
export function asText(job,delimiter=','){
  return [['id','amount','rank','lock'],...job.rows.map(r=>[r.id,fmt(r.m),r.rank,r.lock])].map(a=>a.join(delimiter)).join('\n')+'\n'
}
export function csv(job,result){
  if(!result.ok)throw Error('conflict')
  return 'id,amount,rank,lock,rounded,input_drift,rank_drift,extra_error_at_same_peak\r\n'+job.rows.map(({id,m,rank,lock},i)=>[
    id,fmt(m),rank,lock,result.values[i],fmt(result.paths[0][i]),fmt(result.paths[1][rank-1]),
    result.extra[i]===null?'blocked':fmt(result.extra[i])
  ].join(',')+'\r\n').join('')
}

// JSON.parse accepts duplicate keys and rounds fractional numeric tokens.
// Compare lexical forms after removing whitespace and normalizing escapes.
export function strictJSON(text){
  const data=JSON.parse(text)
  const compact=text.replace(/"(?:\\.|[^"\\])*"|[ \r\n\t]+/g,s=>s[0]==='"'?JSON.stringify(JSON.parse(s)):'')
  if(compact!==JSON.stringify(data))throw Error('JSON keys or numbers')
  return data
}
