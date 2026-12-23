import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import worker from './dist/server/index.js'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('drizzle/0000_finbud.sql','utf8'))
db.exec(readFileSync('drizzle/0001_savers.sql','utf8'))
db.exec(readFileSync('drizzle/0002_budgets.sql','utf8'))
const DB={prepare:sql=>({bind:(...v)=>({run:()=>db.prepare(sql).run(...v),all:()=>({results:db.prepare(sql).all(...v)}),first:()=>db.prepare(sql).get(...v)})}),batch:ops=>{db.exec('BEGIN');try{ops.forEach(x=>x.run());db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}
const call=(path,user,data)=>worker.fetch(new Request('https://example.invalid'+path,{headers:{'content-type':'application/json',...(user?{'oai-authenticated-user-id':user}:{})},method:data?'POST':'GET',body:data?JSON.stringify(data):undefined}),{DB})
for(const path of ['/','/live','/mcp'])assert.equal((await call(path,null,path==='/mcp'?{}:undefined)).status,401)
assert.match(await (await call('/','test')).text(),/<h1>Overview/)
const asOf='2026-04-05T00:00:00Z',currency='AUD',account={id:'synthetic',ownership:'JOINT',type:'TRANSACTIONAL',name:'Test',balance:12345,currency,asOf}
const t={id:'test1',accountId:account.id,amount:-301,currency,status:'HELD',description:'Sample',category:null,createdAt:asOf,settledAt:null,transferAccountId:null,asOf}
const send=async (transactions,accounts=[])=> (await (await call('/mcp','test',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'import_up_snapshot',arguments:{transactions,accounts}}})).json()).result
assert.equal((await send([t],[account,{...account,id:'saver',type:'SAVER'}])).isError,false)
await send([t]);await send([{...t,status:'SETTLED',settledAt:asOf},{...t,id:'test2',transferAccountId:'saver'}]);await send([t])
assert.equal(db.prepare("select count(*) n from entries").get().n,2)
assert.equal(db.prepare("select status from entries where id='test1'").get().status,'SETTLED')
assert.equal(db.prepare("select transferAccountId from entries where id='test2'").get().transferAccountId,'saver')
assert.equal((await send([{...t,notes:'excluded'}])).isError,true)
assert.match(await (await call('/live','other')).text(),/No imports/)
assert.match(await (await call('/live','test')).text(),/Synced .* AEST/)
console.log('Synthetic entry, isolation, denial, duplicate, settlement, transfer and unknown field checks passed')
for(const extra of [{amount:2.5},{currency:'USD'},{status:'OTHER'},{description:'card number'},{description:'1234567890123456'},{attachments:[]},{settledAt:asOf}])assert.equal((await send([{...t,...extra}])).isError,true)
const rpc=async method=>(await (await call('/mcp','test',{jsonrpc:'2.0',id:1,method})).json()).result
assert.equal((await rpc('tools/list')).tools[0].name,'import_up_snapshot')
assert.equal((await rpc('server/discover')).supportedVersions[0],'2026-07-28')
assert.equal((await call('/live','test')).headers.get('cache-control'),'private, no-store')
console.log('Schema, discovery, list and cache checks passed')
assert.equal((await call('/live/transactions',null)).status,401)
assert.equal((await send([{...t,id:'test3',description:'<img src=x>',amount:-201}],[{...account,id:'second',ownership:'INDIVIDUAL',name:'Everyday'}])).isError,false)
const home=await (await call('/','test')).text()
assert.match(home,/Settled debits<\/small><strong>\$3\.01/)
assert.match(home,/Pending debits · \$2\.01/)
assert(home.includes('Everyday')&&home.includes('Shared · 2Up'))
const activity=await (await call('/live/transactions','test')).text()
assert(!activity.includes('<img src=x>')&&activity.includes('Transfer to Test'))
assert(!(await (await call('/live/transactions','other')).text()).includes('Sample'))
const report=JSON.parse((await (await call('/mcp','test',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'live_import_summary',arguments:{}}})).json()).result.content[0].text)
assert(report.statusCountsMatch&&report.held===2&&report.settled===1&&report.linkedTransferRows===1&&!JSON.stringify(report).includes('test1'))
console.log('Isolated summary, routing, escaping, transfer and ownership checks passed')
assert.equal(home,await (await call('/live','test')).text())
for(const path of ['/live/upcoming','/live/insights']){
 assert.equal((await call(path,null)).status,401)
 const page=await (await call(path,'test')).text()
 assert(page.includes('unavailable')&&!page.includes('Everyday'))
}
for(const path of ['/demo','/demo.html','/index.html'])assert.equal((await call(path,'test')).status,404)
assert(!/fictional|demo|Poppy Basket|Simulate sync/i.test(readFileSync('dist/server/index.js','utf8')))
assert((await (await call('/','other')).text()).includes('No imports yet'))
console.log('Authenticated root, aliases, empty states and demo removal passed')
const manifest=await (await call('/manifest.webmanifest','test')).json()
assert.equal(manifest.display,'standalone')
assert.equal(manifest.start_url,'/')
assert.equal(manifest.name,'PocketNest')
for(const size of [180,192,512]){
 const res=await call('/nest-'+size+'.png','test')
 const png=Buffer.from(await res.arrayBuffer())
 assert.equal(png.readUInt32BE(16),size)
 assert.equal(png.readUInt32BE(20),size)
 if(size!==180)assert(manifest.icons.some(i=>i.sizes===size+'x'+size&&i.purpose==='maskable'))
}
assert(home.includes('PocketNest')&&!home.includes('FinBud'))
console.log('Manifest, icon sizes and title passed')
const now=Date.now
try{
 Date.now=()=>Date.parse('2026-04-06T14:30:00Z')
 const outgoing={...t,id:'outgoing',accountId:'second',transferAccountId:'saver',amount:-5300,status:'SETTLED',description:'Transfer to Test',createdAt:'2026-04-06T13:59:00Z',settledAt:'2026-04-06T13:59:00Z',asOf:'2026-04-06T14:05:00Z'}
 const incoming={...outgoing,id:'incoming',accountId:'saver',transferAccountId:'second',amount:5300,description:'Transfer from Everyday',createdAt:'2026-04-06T14:00:00Z',settledAt:'2026-04-06T14:00:00Z'}
 assert.equal((await send([outgoing,incoming])).isError,false)
 const page=await (await call('/live/transactions','test')).text()
 assert.match(page,/<h2>Today<\/h2>.*Transfer from Everyday.*12:00.*<h2>Yesterday<\/h2>.*Transfer to Test.*11:59/)
 assert.equal((page.match(/class=hold>/g)||[]).length,2)
 assert.equal((page.match(/class=row data-search/g)||[]).length,5)
 assert(!page.includes('<small>Settled')&&!page.includes(' UTC'))
 assert.match(await (await call('/','test')).text(),/Settled debits<\/small><strong>\$3\.01/)
 console.log('Local midnight, transfer legs, pending badges and unchanged spend passed')
}finally{Date.now=now}
const route='/live/savers'
const savingsPage=async()=> (await call(route,'test')).text()
assert.equal((await call(route,null)).status,401)
assert(!(await savingsPage()).includes('<progress'))
const saverRow={id:'goal',accountId:'saver',ownership:'JOINT',name:'Test',saverType:'STANDARD',goalAmount:20000,goalDate:'2027-01-01',autoTransferEnabled:true,autoTransferPaused:false,asOf}
const save=(row,user='test')=>call('/mcp',user,{jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'import_up_savers',arguments:{savers:[row]}}})
assert.equal((await save(saverRow,null)).status,401)
for(const row of [saverRow,saverRow,{...saverRow,goalAmount:30000}])assert.equal((await (await save(row)).json()).result.isError,false)
assert.match(await savingsPage(),/max="30000".*Auto transfer on/)
assert.equal(db.prepare('SELECT count(*) n FROM saver_metadata').get().n,1)
await send([],[{...account,type:'SAVER',ownership:'INDIVIDUAL',name:'A'.repeat(80),id:'personalpot',balance:10000}])
const pots=await savingsPage()
assert(pots.includes('$223.45')&&pots.includes('Personal')&&pots.includes('Shared · 2Up'))
assert.equal(pots.match(/<progress/g).length,1)
assert(!(await (await call(route,'other')).text()).includes('$223.45'))
await save({...saverRow,ownership:'INDIVIDUAL'})
assert(!(await savingsPage()).includes('<progress'))
console.log('Saver auth, isolation, duplicate update, ownership and total passed')
const budgetPath='/live/budgets'
const budgetPage=async(scope='JOINT',month='2026-04')=>(await call(budgetPath+'?month='+month+'&scope='+scope,'test')).text()
const origin='https://example.invalid'
const postLimit=(changes={},site=origin,user='test')=>worker.fetch(new Request(origin+budgetPath,{method:'POST',headers:{origin:site,'oai-authenticated-user-id':user},body:new URLSearchParams({month:'2026-04',scope:'JOINT',category:'Uncategorised',amount:'10.00',...changes})}),{DB})
assert.equal((await call(budgetPath,null)).status,401)
assert.match(await budgetPage(),/No limits/)
assert.equal((await postLimit({},'https://other.invalid')).status,403)
assert.equal((await postLimit({},origin,'other')).status,400)
for(const invalid of [{amount:'0'},{amount:'2.002'},{amount:'-1'},{scope:'ALL'},{month:'2026-13'},{category:''}])assert.equal((await postLimit(invalid)).status,400)
for(const amount of ['10','10','2.50'])assert.equal((await postLimit({amount})).status,303)
assert.equal(db.prepare('SELECT count(*) n FROM budgets').get().n,1)
assert.match(await budgetPage(),/Partial imports.*\$3\.01 settled · \$0\.51 over · \$2\.01 pending/s)
assert.match(await budgetPage('INDIVIDUAL'),/No limits/)
assert.match(await budgetPage('JOINT','2026-05'),/No imported activity/)
assert.equal((await postLimit({scope:'INDIVIDUAL'})).status,303)
assert.match(await budgetPage('INDIVIDUAL'),/\$0\.00 settled · \$10\.00 left/)
console.log('Budgets: access, scope, validation, upserts, coverage, transfers and pending passed')
