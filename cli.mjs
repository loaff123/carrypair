import {readFileSync,statSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import {solve,baseline,running} from './core.mjs'
import {parse,csv,fmt,strictJSON} from './formats.mjs'
import demo from './examples/festival.json' with {type:'json'}
function read(path){
  if(!path||statSync(path).size>1048576)throw Error('file missing or >1 MiB')
  return new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(path))
}
try{
  const [cmd,path,other,...rest]=process.argv.slice(2)
  if(rest.length||!['demo','plan','csv','verify'].includes(cmd)||cmd==='demo'&&path||other&&cmd!=='verify')throw Error('demo | plan file | csv file | verify file report.json')
  const job=cmd==='demo'?demo:/\.(csv|tsv)$/i.test(path)?parse(read(path)):strictJSON(read(path))
  const result=solve(job)
  if(cmd==='demo'){
    for(const [name,r] of [['Remainder',baseline(job)],['Running',running(job)],['Joint',result]])console.log(name,'peak',fmt(r.peak),'line error',fmt(r.error))
    console.log('Display total',result.target)
  }else if(cmd==='plan')console.log(JSON.stringify({job,result}))
  else if(cmd==='csv')process.stdout.write(csv(job,result))
  else{
    if(!isDeepStrictEqual(strictJSON(read(other)),JSON.parse(JSON.stringify({job,result}))))throw Error('report mismatch')
    console.log('Verified',result.ok?'plan':'conflict')
  }
}catch(e){console.error(e.message);process.exitCode=1}
