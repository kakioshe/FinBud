import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import worker from './dist/server/index.js'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('drizzle/0000_finbud.sql','utf8'))
db.exec(readFileSync('drizzle/0001_savers.sql','utf8'))
db.exec(readFileSync('drizzle/0002_budgets.sql','utf8'))
db.exec(readFileSync('drizzle/0003_upcoming.sql','utf8'))
db.exec(readFileSync('drizzle/0004_groceries.sql','utf8'))
db.exec(readFileSync('drizzle/0005_meals.sql','utf8'))
db.exec(readFileSync('drizzle/0006_forecast.sql','utf8'))
const recipeMigration=readFileSync("drizzle/0008_recipe_proposals.sql","utf8")
db.exec(recipeMigration)
db.exec(recipeMigration)
const migration=readFileSync('drizzle/0007_budget_preview.sql','utf8')
db.exec(migration)
db.exec(migration)
const metadataMigration=readFileSync('drizzle/0009_entry_metadata.sql','utf8')
db.exec(metadataMigration)
db.exec(metadataMigration)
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
const monthHome=async(scope='JOINT',month='2026-04')=>(await call('/?month='+month+'&scope='+scope,'test')).text()
const unplanned=await monthHome()
assert(unplanned.includes('<strong>$3.01</strong>')&&unplanned.includes('$2.01 pending')&&unplanned.includes('Set a budget')&&unplanned.includes('No limit'))
assert(!home.includes('Everyday')&&home.includes('Shared · 2Up'))
assert((await (await call('/live/savers','test')).text()).includes('Everyday'))
const activity=await (await call('/live/transactions','test')).text()
assert(!activity.includes('<img src=x>')&&activity.includes('Transfer to Test'))
assert(!(await (await call('/live/transactions','other')).text()).includes('Sample'))
const report=JSON.parse((await (await call('/mcp','test',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'live_import_summary',arguments:{}}})).json()).result.content[0].text)
assert(report.statusCountsMatch&&report.held===2&&report.settled===1&&report.linkedTransferRows===1&&!JSON.stringify(report).includes('test1'))
console.log('Isolated summary, routing, escaping, transfer and ownership checks passed')
const view=(path,who)=>worker.fetch(new Request('https://example.invalid'+path,{headers:{'oai-authenticated-user-id':who,'X-View-Nonce':'00000000-0000-0000-0000-000000000000'}}),{DB}).then(r=>r.text())
const rootView=await view('/','test')
assert.equal(rootView,await view('/live','test'))
const stampOf=h=>h.match(/data-owner="([0-9a-f]{64})"/)[1]
assert.notEqual(stampOf(rootView),stampOf(await view('/','other')))
assert.notEqual(stampOf(rootView),stampOf(home))
assert(!/localStorage|sessionStorage|indexedDB|caches.open/.test(home))
for(const path of ['/live/upcoming']){
 assert.equal((await call(path,null)).status,401)
 const page=await (await call(path,'test')).text()
 assert(page.includes('unavailable')&&page.includes('Everyday'))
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
 assert((await monthHome()).includes('<strong>$3.01</strong>'))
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
assert.match(await budgetPage(),/No limits.*Uncategorised.*[$]3.01.*Set target/s)
assert((await monthHome('JOINT','2026-05')).includes('No imported activity'))
assert.equal((await postLimit({},'https://other.invalid')).status,403)
assert.equal((await postLimit({},origin,'other')).status,400)
for(const invalid of [{amount:'0'},{amount:'2.002'},{amount:'-1'},{scope:'ALL'},{month:'2026-13'},{category:''}])assert.equal((await postLimit(invalid)).status,400)
for(const amount of ['10','10','2.50'])assert.equal((await postLimit({amount})).status,303)
assert.equal(db.prepare('SELECT count(*) n FROM budgets').get().n,1)
assert.match(await budgetPage(),/Partial imports.*Uncategorised.*\$3\.01<\/b>.*\$0\.51 over · \$2\.01 pending/s)
assert.match(await budgetPage('INDIVIDUAL'),/No limits/)
assert.match(await monthHome(),/Partial imports.*[$]0.51 over.*[$]3.01 of [$]2.50/s)
assert(!(await monthHome('INDIVIDUAL')).includes('$3.01'))
assert.match(await budgetPage('JOINT','2026-05'),/No imported activity/)
assert.equal((await postLimit({scope:'INDIVIDUAL'})).status,303)
assert.match(await budgetPage('INDIVIDUAL'),/\$0\.00<\/b>.*\$10\.00 left/)
console.log('Budgets: access, scope, validation, upserts, coverage, transfers and pending passed')
const reviewPath='/live/insights?month=2026-04&scope=JOINT'
assert.equal((await call(reviewPath,null)).status,401)
assert.equal((await send([{...t,id:'credit',amount:400,status:'SETTLED',settledAt:asOf}])).isError,false)
const reviewHtml=await (await call(reviewPath,'test')).text()
assert.match(reviewHtml,/Partial imports.*Settled outflow · AUD<\/small><strong>\$3\.01.*Pending debits · \$2\.01.*Settled credits · \$4\.00/s)
assert.match(reviewHtml,/Spending by category.*Uncategorised.*\$0\.51 over.*Top descriptions.*Sample/s)
assert(!reviewHtml.includes('Transfer from Everyday')&&!reviewHtml.includes('Save limit'))
assert(!(await (await call(reviewPath,'other')).text()).includes('Settled outflow'))
assert.match(await (await call(reviewPath.replace('JOINT','INDIVIDUAL'),'test')).text(),/Settled outflow · AUD<\/small><strong>\$0\.00/)
assert.match(await (await call(reviewPath.replace('04','05'),'test')).text(),/No imported activity/)
console.log('Monthly review coverage, scope, credits, transfers and limits passed')
const upPath='/live/upcoming'
const item={id:'occ-1',upcomingItemId:'item-1',accountId:null,title:'Fixture & test',amount:-450,amountIsEstimate:true,direction:'DEBIT',dueOn:'2026-04-08',dueAt:null,frequency:'Monthly',includedInSpendableBalance:false,section:'BEFORE_NEXT_PAY',status:'DUE',type:'REGULAR'}
const snapshot={accountId:account.id,asOf,currency,occurrences:[item],payCycle:{currentCycleEndsOn:'2026-04-09',nextCycleStartsOn:'2026-04-10',nextCycleEndsOn:'2026-04-23',payDayConfigured:true},totals:{beforeNextPay:450,nextPay:0,later:0,reservedFromSpendable:null}}
const importUpcoming=(args,user='test')=>call('/mcp',user,{jsonrpc:'2.0',method:'tools/call',id:5,params:{name:'import_upcoming',arguments:args}})
const loadUpcoming=async(args,user)=> (await (await importUpcoming(args,user)).json()).result
assert((await rpc('tools/list')).tools.some(x=>x.name==='import_upcoming'))
assert.equal((await importUpcoming(snapshot,null)).status,401)
assert((await loadUpcoming(snapshot,'other')).isError)
for(const patch of [{accountId:'saver'},{currency:'USD'},{occurrences:[item,item]},...[{note:'test'},{performingCustomer:{}},{amount:1},{dueOn:'2026-02-30'},{amount:-1.3}].map(p=>({occurrences:[{...item,...p}]}))])assert((await loadUpcoming({...snapshot,...patch})).isError)
for(const accountId of [account.id,account.id,'second'])assert.equal((await loadUpcoming({...snapshot,accountId})).isError,false)
assert.equal(db.prepare('SELECT count(*) n FROM upcoming_snapshots').get().n,2)
const viewUpcoming=async n=>(await (await call(upPath+'?view='+n,'test')).text())
const schedule=await viewUpcoming(0)
assert.equal(schedule.match(/Fixture &amp; test/g).length,1)
assert(schedule.includes('Est.')&&schedule.includes('Unavailable')&&schedule.includes('Before next pay'))
const empty={...snapshot,asOf:'2026-04-06T00:00:00Z',occurrences:[],totals:{...snapshot.totals,beforeNextPay:0,reservedFromSpendable:0}}
assert.equal((await loadUpcoming(empty)).isError,false)
await loadUpcoming(snapshot)
assert.match(await viewUpcoming(1),/No upcoming items/)
assert.match(await viewUpcoming(0),/Fixture &amp; test/)
console.log('Upcoming discovery, auth, strict validation, scope, duplicate, stale and empty replacement passed')
const shop='/live/groceries'
const groceries=async(scope='personal',user='shopper')=>(await call(shop+'?scope='+scope,user)).text()
const postItem=async(fields,user='shopper',site=origin)=>worker.fetch(new Request(origin+shop,{method:'POST',headers:{origin:site,...(user?{'oai-authenticated-user-id':user}:{})},body:new URLSearchParams(fields)}),{DB})
const baseItem={scope:'personal',id:'line1',action:'add',name:'Fixture & test',quantity:'1.5',unit:'kg',price:'3.01',store:'',source:'',pricedOn:'2026-04-01'}
assert.equal((await call(shop,null)).status,401)
assert.equal((await postItem(baseItem,null)).status,401)
assert.equal((await postItem(baseItem,'shopper','https://other.invalid')).status,403)
assert.match(await groceries(),/This list is empty/)
for(const patch of [{scope:'all'},{name:''},{quantity:'0'},{price:'1.111'},{pricedOn:'2026-02-30'},{price:'-1'}])assert.equal((await postItem({...baseItem,...patch})).status,400)
for(const patch of [{},{},{id:'line2',price:''},{id:'line3',price:'0'}])assert.equal((await postItem({...baseItem,...patch})).status,303)
assert.match(await groceries(),/\$4\.52.*3 remaining · 1 unpriced.*Fixture &amp; test/s)
assert.match(await groceries('shared'),/This list is empty/)
assert.match(await groceries('personal','other'),/This list is empty/)
await postItem({...baseItem,action:'edit',quantity:'2'})
const line={id:'line1',scope:'personal',action:'check'}
await postItem({...line,action:'remove'},'other')
await postItem({...line,action:'remove',scope:'shared'})
assert.match(await groceries(),/\$6\.02/)
await postItem(line)
assert.match(await groceries(),/\$0\.00.*2 remaining · 1 unpriced.*Checked off/s)
await postItem({...line,action:'restore'})
assert.match(await groceries(),/\$6\.02/)
await postItem({...line,action:'remove'})
assert.equal(db.prepare('SELECT count(*) n FROM groceries').get().n,2)
console.log('Groceries: auth, isolation, validation, rounding, missing prices, CRUD and restore passed')
const mp='/live/meals'
const planPost=(args,user='cook')=>worker.fetch(new Request(origin+mp,{method:'POST',headers:{origin,...(user?{'oai-authenticated-user-id':user}:{})},body:new URLSearchParams({scope:'personal',...args})}),{DB})
const meal={action:'meal',id:'meal1',name:'Fixture meal',day:'2026-04-05',servings:'2',food:'Test   food',qty:'1.25',unit:'KG'}
assert.equal((await call(mp,null)).status,401)
assert.equal((await planPost(meal,null)).status,401)
for(const patch of [{qty:'0'},{unit:''},{servings:'1.1'},{day:'2026-02-30'},{scope:'all'}])assert.equal((await planPost({...meal,...patch})).status,400)
for(const patch of [{},{id:'meal2',food:' test food ',unit:'kg',servings:'1'}])assert.equal((await planPost({...meal,...patch})).status,303)
const stockRow={action:'stock',food:'TEST FOOD',unit:'kg',qty:'1'}
await planPost(stockRow)
await planPost({...stockRow,unit:'g'})
await postItem({...baseItem,name:'Test Food',quantity:'0.5'},'cook')
const planText=async(user='cook',scope='personal')=>(await (await call(mp+'?scope='+scope,user)).text())
assert.match(await planText(),/No unit conversion.*2.25 kg/s)
assert(!(await planText('other')).includes('Fixture meal'))
assert(!(await planText('cook','shared')).includes('Fixture meal'))
const generatedRows=()=>db.prepare("SELECT * FROM groceries WHERE owner='cook' AND generated=1").all()
const syncMeals=async()=>assert.equal((await planPost({action:'sync'})).status,303)
await syncMeals()
const firstNeeds=generatedRows()
assert.equal(firstNeeds[0].quantity,2250)
await syncMeals()
assert.deepEqual(generatedRows(),firstNeeds)
await planPost({action:'exclude',id:'meal2'})
await syncMeals()
assert.equal(generatedRows()[0].quantity,1000)
await postItem({action:'check',id:firstNeeds[0].id,scope:'personal'},'cook')
await syncMeals()
assert.equal(generatedRows().length,0)
assert.equal(db.prepare("SELECT price FROM groceries WHERE owner='cook' AND id='line1'").get().price,301)
console.log('Meal selection, normalization, mismatches, stock, isolation, manual prices and repeat sync passed')
const forecast='/live/forecast'
const planKey={month:'2026-04',scope:'personal',id:'pay'}
const forecastInput={...planKey,action:'add',label:'Test & income',amount:'100.01',kind:'income'}
const submitFlow=(fields,user='test',site=origin)=>worker.fetch(new Request(origin+forecast,{method:'POST',headers:{origin:site,...(user?{'oai-authenticated-user-id':user}:{})},body:new URLSearchParams(fields)}),{DB})
const flowText=async (scope='personal',month='2026-04',user='test')=>(await (await call(forecast+'?month='+month+'&scope='+scope,user)).text())
assert.equal((await call(forecast,null)).status,401)
assert.equal((await submitFlow(forecastInput,null)).status,401)
assert.equal((await submitFlow(forecastInput,'test','https://other.invalid')).status,403)
assert.match(await flowText(),/No entries for this month/)
for(const patch of [{scope:'JOINT'},{month:'2026-13'},{kind:'constructor'},{amount:'0.00'},{amount:'-1'},{amount:'1.005'},{amount:'1e2'},{label:' '},{extra:'x'}])assert.equal((await submitFlow({...forecastInput,...patch})).status,400)
for(const patch of [{},{},{id:'regular',label:'Test regular',kind:'regular',amount:'30.10'},{id:'irregular',label:'Test irregular',kind:'irregular',amount:'10.99'},{id:'saving',label:'Test saving',kind:'saving',amount:'9.92'}])assert.equal((await submitFlow({...forecastInput,...patch})).status,303)
assert.match(await flowText(),/Forecast net after savings · AUD<\/small><strong>\$49\.00.*Inflow \$100\.01.*Outflow \$51\.01.*Expenses \$41\.09 · Savings \$9\.92.*Test &amp; income/s)
assert.match(await flowText('shared'),/No entries for this month/)
assert.match(await flowText('personal','2026-05'),/No entries for this month/)
assert.match(await flowText('personal','2026-04','other'),/No entries for this month/)
await submitFlow({...forecastInput,scope:'shared',amount:'0.01'})
await submitFlow({...forecastInput,action:'edit',amount:'1.01'})
await submitFlow({...planKey,action:'remove'},'other')
assert.match(await flowText(),/-\$50\.00/)
assert.match(await flowText('shared'),/Inflow \$0\.01/)
await submitFlow({...planKey,action:'remove',scope:'shared'})
assert.match(await flowText('shared'),/No entries for this month/)
assert.equal(db.prepare("SELECT sum(cents) n FROM forecast_entries WHERE owner='test'").get().n,5202)
console.log('Cash flow: manual-only totals, shortfall, edits, removal, replay, validation and isolation passed')

assert.match(reviewHtml,/Uncategorised · \$0\.51 over limit/)
assert(!reviewHtml.includes('weekly cap')&&!reviewHtml.includes('Possible subscription'))
const june='/live/insights?month=2026-06&scope=JOINT'
const juneText=async(path=june,user='test')=>(await (await call(path,user)).text())
const charge=(key,day,patch={})=>{
 const when='2026-'+day+'T00:00:00Z'
 return {...t,id:key,description:'Fixture & stream',category:'subscriptions',amount:-600,status:'SETTLED',createdAt:when,settledAt:when,asOf:'2026-07-01T00:00:00Z',...patch}
}
assert.equal((await send([
 charge('one','06-01'),charge('two','06-02'),
 charge('hold','05-01',{status:'HELD',settledAt:null}),
 charge('internal','05-01',{transferAccountId:'saver'}),
 charge('wrongAccount','05-01',{accountId:'second'}),
 charge('wrongPrice','05-01',{amount:-601}),
 charge('tooClose','05-31'),
 charge('essential','06-03',{category:'rent',amount:-1600}),
 charge('flex1','06-05',{category:'entertainment',amount:-1000})
])).isError,false)
assert(!(await juneText()).includes('Where to review spending'))
assert.equal((await send([charge('flex2','06-06',{category:'entertainment',amount:-200})])).isError,false)
const discretionary=await juneText()
assert.match(discretionary,/entertainment · \$12\.00.*2 purchases made up 30%/s)
assert(!discretionary.includes('Possible subscription'))
await send([charge('prior','05-01')])
const suggestions=await juneText()
assert.match(suggestions,/Partial imports · Review prompts only.*Possible subscription · Fixture &amp; stream.*\$6\.00 on/s)
assert.equal(suggestions.match(/Possible subscription/g).length,1)
assert(!(await juneText(june.replace('JOINT','INDIVIDUAL'))).includes('Possible subscription'))
assert(!(await juneText(june,'other')).includes('Where to review spending'))
assert(!(await juneText(june.replace('06','07'))).includes('Where to review spending'))
console.log('Review prompts: observed overage, category share, matched billing periods, exclusions and isolation passed')
const links=['/','/live/transactions','/live/budgets','/live/plan']
const secondary=['forecast','savers','upcoming','insights','groceries','meals'].map(k=>'/live/'+k)
const hub=await (await call('/live/plan','test')).text()
for(const path of [...links,'/live',...secondary]){
 const out=await call(path,'test')
 assert.equal(out.status,200)
 assert.equal((await call(path,null)).status,401)
 const html=await out.text()
 const nav=html.match(/<nav[^>]*>(.*?)<\/nav>/s)[1]
 assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map(m=>m[1]),links)
 assert.equal(nav.match(/aria-current="page"/g).length,1)
 const active=path==='/live'?'/':path==='/live/insights'?links[1]:links.includes(path)?path:links[3]
 assert(nav.includes('href="'+active+'" aria-current="page"')&&!nav.includes('More'))
 if(secondary.includes(path))assert(hub.includes('href="'+path+'"'))
}
assert(!home.includes('aria-label="Shortcuts"')&&home.includes('safe-area-inset-bottom'))
console.log('Shell: root, aliases, 4 tabs, all 6 secondary destinations and denial passed')

const timeline=async()=> (await (await call('/live/transactions','timeline')).text())
const loadTimeline=async(accounts,transactions)=>{
 const result=await (await call('/mcp','timeline',{jsonrpc:'2.0',id:11,method:'tools/call',params:{name:'import_up_snapshot',arguments:{accounts,transactions}}})).json()
 assert.equal(result.result.isError,false)
}
const spendingAccount={...account,ownership:'INDIVIDUAL',name:'Spending'}
await loadTimeline([spendingAccount,{...spendingAccount,id:'vault',name:'Reserve',type:'SAVER'}],[
 {...t,description:'Test Market',category:'groceries'},
 {...charge('pay','06-02'),description:'Sample employer',category:'salary',amount:10000},
 {...charge('other','06-01'),description:'Sample credit',category:null,amount:200},
 {...charge('move','06-03'),transferAccountId:'vault',category:null,description:'Test move'}
])
const personalOnly=await timeline()
assert(!personalOnly.includes('2Up')&&personalOnly.includes('Personal · Spending'))
for(const text of ['Income','Uncategorised','Credit','Internal transfer','Transfer to Reserve','Pending','Groceries','About coverage and transfers','class=categoryIcon'])assert(personalOnly.includes(text))
await loadTimeline([{...account,id:'pair',name:'Spending'}],[{...charge('joint','06-04'),accountId:'pair',description:'Sample Cafe',category:'restaurants-and-cafes'}])
const bothOwners=await timeline()
assert.match(bothOwners,/Joint · 2Up · Spending/)
assert(bothOwners.includes('Personal · Spending')&&bothOwners.includes('value="JOINT"'))
assert(!(await (await call('/live/transactions','other')).text()).includes('Sample Cafe'))
console.log('Spending: distinct ownership, no-joint, account names, credit, payroll, pending and internal transfer passed')

await send([{...t,id:'withoutlimit',category:'Transport',status:'SETTLED',settledAt:asOf,amount:-450}])
const mixed=await monthHome()
assert(mixed.includes('$4.50 without limits')&&mixed.includes('$0.51 over')&&mixed.includes('Transport'))
console.log('Home: scoped categories, partial, pending, unplanned, mixed limits and transfer exclusion passed')

const jan=()=>budgetPage('JOINT','2027-01')
const tokenOf=h=>h.match(/name="preview" value="([a-f0-9]{64})"/)?.[1]
const applyTargets=(preview,scope='JOINT',who='test',site=origin)=>worker.fetch(new Request(origin+budgetPath,{method:'POST',headers:{origin:site,...(who?{'oai-authenticated-user-id':who}:{})},body:new URLSearchParams({month:'2027-01',scope,preview})}),{DB})
assert(!tokenOf(await jan()))
for(const [category,amount,scope] of [['Existing','42','JOINT'],['Bus & rail','13.09','JOINT'],['Private only','25','INDIVIDUAL']]){
 assert.equal((await postLimit({month:'2026-12',scope,category,amount})).status,303)
}
await postLimit({month:'2027-01',category:'existing',amount:'3.27'})
const beforeCopy=await jan()
const token=tokenOf(beforeCopy)
assert(token&&beforeCopy.includes('Copy last month (1)')&&beforeCopy.includes('Bus &amp; rail')&&!beforeCopy.includes('Private only')&&!beforeCopy.includes('$42.00'))
assert.equal((await applyTargets(token,'JOINT',null)).status,401)
assert.equal((await applyTargets(token,'JOINT','other')).status,400)
assert.equal((await applyTargets(token,'JOINT','test','https://other.invalid')).status,403)
assert.equal((await applyTargets(token,'INDIVIDUAL')).status,409)
assert.equal((await applyTargets('bad')).status,400)
await postLimit({month:'2026-12',category:'Bus & rail',amount:'14.07'})
assert.equal((await applyTargets(token)).status,409)
const current=tokenOf(await jan())
for(let i=0;i<2;i++){
 const r=await applyTargets(current)
 assert.equal(r.status,303)
 assert.equal(r.headers.get('location'),'/live/budgets?month=2027-01&scope=JOINT')
}
assert.deepEqual(db.prepare("SELECT cents FROM budgets WHERE owner='test' AND scope='JOINT' AND month='2027-01' ORDER BY cents").all().map(r=>r.cents),[327,1407])
assert(!tokenOf(await jan()))
const inlinePage=await budgetPage()
assert.match(inlinePage,/data-budget.*class=emblem.*inputmode=decimal.*type=submit>Save.*type=reset>Cancel/s)
assert(!inlinePage.includes('<small>No limit'))
assert(inlinePage.includes('Set target')&&inlinePage.includes('Edit target')&&inlinePage.includes('name="category" value="Transport"'))
for(const amount of ['5.53','7.15'])assert.equal((await postLimit({category:'Transport',amount})).status,303)
assert((await monthHome()).includes('$7.51 of $9.65'))
console.log('Targets: empty, mixed, inline set/edit, refresh, December to January, isolation, stale, replay, existing targets preserved')
{
 const intent=async(name,args,user='test')=>(await (await call('/mcp',user,{jsonrpc:'2.0',id:11,method:'tools/call',params:{name,arguments:args}})).json()).result
 const preview=opts=>intent('preview_budget_target',{month:'2030-01',category:'Fixture',scope:'JOINT',cents:234,...opts})
 const apply=(preview,user,confirmed=true)=>intent('apply_budget_target',{preview,confirmed},user)
 const value=r=>JSON.parse(r.content[0].text)
 for(const opts of [{cents:1.5},{cents:0},{cents:1e10},{scope:'ALL'},{month:'2030-13'},{category:'<bad>'},{owner:'other'}])assert((await preview(opts)).isError)
 const first=value(await preview())
 assert.equal(first.previousCents,null)
 assert((await apply(first.preview,'other')).isError)
 assert((await apply(first.preview,'test',false)).isError)
 const next=value(await preview())
 assert((await apply(first.preview)).isError)
 assert(value(await apply(next.preview)).applied)
 assert((await apply(next.preview)).isError)
 const edit=value(await preview({cents:555}))
 assert.equal(edit.previousCents,234)
 db.exec("UPDATE budgets SET cents=789 WHERE category='Fixture'")
 assert((await apply(edit.preview)).isError)
 const expired=value(await preview())
 db.exec("INSERT INTO budget_preview SELECT 'other',preview,0,month,scope,category,cents,previous FROM budget_preview WHERE owner='test'")
 db.exec("UPDATE budget_preview SET expires=0 WHERE owner='test'")
 assert((await apply(expired.preview)).isError)
 assert.deepEqual(db.prepare('SELECT owner FROM budget_preview').all().map(r=>r.owner),['other'])
 assert.equal(db.prepare("SELECT cents FROM budgets WHERE category='Fixture'").get().cents,789)
 assert(value(await apply(value(await preview({cents:456})).preview)).applied)
 const pending=value(await preview({cents:567}))
 for(const change of [
  'DROP TRIGGER invalidate_preview_insert',
  'DROP TRIGGER invalidate_preview_update; CREATE TRIGGER invalidate_preview_update AFTER UPDATE ON budgets BEGIN SELECT 1; END',
  'ALTER TABLE budget_preview ADD COLUMN unexpected TEXT',
  'CREATE TRIGGER extra AFTER INSERT ON budget_preview BEGIN SELECT 1; END'
 ]){
  db.exec('SAVEPOINT drift')
  db.exec(change)
  db.exec(migration)
  if(change.startsWith('DROP TRIGGER invalidate_preview_insert'))db.exec(change)
  const before=db.prepare('SELECT total_changes() n').get().n
  for(const response of [await preview(),await apply(pending.preview)]){
   assert(response.isError)
   assert.match(response.content[0].text,/schema unavailable/)
  }
  assert.equal(db.prepare('SELECT total_changes() n').get().n,before)
  db.exec('ROLLBACK TO drift; RELEASE drift')
 }
 assert(value(await apply(pending.preview)).applied)
 console.log('Budget MCP validation, confirmation, isolation, expiry, replacement, stale edit and replay passed')
}

{
 const preview=async(args,user='recipe-test')=>(await (await call('/mcp',user,{jsonrpc:'2.0',id:55,method:'tools/call',params:{name:'preview_recipe',arguments:args}})).json()).result
 const item=(name,quantity,unit,estimated=false,reportedOnHand=false)=>({name,quantity,unit,estimated,reportedOnHand})
 const args={recipe:'Chicken katsu',scope:'personal',ingredients:[
  item('Soy  Sauce','1','tbsp'),item('chicken','250','g',true),item(' Chicken ','50','G'),
  item('oil',null,null,false,true),item('rice','1','kg')]}
 const read=async(a=args,user)=>JSON.parse((await preview(a,user)).content[0].text)
 assert((await rpc('tools/list')).tools.find(t=>t.name==='preview_recipe').annotations.readOnlyHint)
 assert.equal((await call('/mcp',null,{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'preview_recipe',arguments:args}})).status,401)
 for(const patch of [{scope:'all'},{owner:'other'},{confirmed:true},{ingredients:[]},{ingredients:[item('oil','0','ml')]},{ingredients:[item('oil','1.2345','ml')]},{ingredients:[item('oil','1',null)]}]){
  assert((await preview({...args,...patch})).isError)
 }
 const stock=async(food,qty,unit)=>assert.equal((await planPost({action:'stock',food,qty,unit},'recipe-test')).status,303)
 await stock('soy sauce','2','tbsp')
 await stock('chicken','100','g')
 await stock('rice','50','g')
 await postItem({...baseItem,name:'chicken',quantity:'25',unit:'g'},'recipe-test')
 const changes=()=>db.prepare('SELECT total_changes() n').get().n
 const n=changes(),plan=await read()
 assert.equal(plan.ingredients.length,4)
 assert.deepEqual(plan.ingredients.map(r=>r.buy),[0,175,null,null])
 assert.equal(plan.unpriced,1)
 assert.equal(plan.needsReview,2)
 assert(plan.ingredients[1].estimated)
 assert.equal(plan.ingredients[0].status,'in pantry')
 assert.equal(plan.ingredients[2].status,'check quantity')
 assert.equal(plan.ingredients[3].status,'check units')
 assert.deepEqual(await read(),plan)
 assert.equal((await read({...args,scope:'shared'})).ingredients[0].buy,1)
 assert.equal((await read(args,'other')).ingredients[1].buy,300)
 assert.equal(changes(),n)
 await stock('chicken','300','g')
 assert.equal((await read()).ingredients[1].buy,0)
 await planPost({...meal,food:'soy sauce',qty:'1',unit:'tbsp'},'recipe-test')
 assert.match(await planText('recipe-test'),/Already covered.*soy sauce.*In pantry/s)
 assert.equal((await read({...args,ingredients:[item('soy sauce',null,null,false,true)]})).ingredients[0].otherUnits[0].pantry,2)
 console.log('Recipe preview: scope, stock, duplicate units, unknowns, refreshed quantities, read-only and covered UI passed')
}

{
 const owner='recipe-apply'
 const tool=async(name,args,user=owner)=>(await (await call('/mcp',user,{jsonrpc:'2.0',id:71,method:'tools/call',params:{name,arguments:args}})).json()).result
 const line=(name,quantity)=>({name,quantity,unit:'g',estimated:false,reportedOnHand:false})
 const input={recipe:'Fixture',scope:'personal',ingredients:[line('Rice','25'),line(' rice ','20'),line('flour','10')]}
 const prepare=async()=>JSON.parse((await tool('prepare_recipe_list',input)).content[0].text)
 const apply=(proposal,patch={},user)=>tool('apply_recipe_list',{proposal,confirmed:true,scope:'personal',...patch},user)
 const rows=()=>db.prepare('SELECT name,quantity,done,price FROM groceries WHERE owner=? ORDER BY name').all(owner)
 assert((await tool('prepare_recipe_list',{...input,ingredients:[{...line('salt',null),unit:null}]})).isError)
 const first=await prepare(),next=await prepare()
 assert((await apply(first.proposal)).isError)
 const id=next.proposal
 for(const patch of [{scope:'shared'},{confirmed:false},{confirmed:'yes'},{extra:1}])assert((await apply(id,patch)).isError)
 assert((await apply(id,{},'other')).isError)
 await planPost({action:'stock',food:'rice',qty:'5',unit:'g'},owner)
 assert((await apply(id)).isError)
 const stale=await prepare()
 await postItem({...baseItem,name:'rice',quantity:'4',unit:'g'},owner)
 assert((await apply(stale.proposal)).isError)
 const expired=await prepare()
 db.prepare('UPDATE recipe_proposals SET expires=0 WHERE owner=?').run(owner)
 assert((await apply(expired.proposal)).isError)
 const ready=await prepare()
 assert.equal(ready.ingredients[0].buy,36)
 const prior=rows()
 db.exec(recipeMigration)
 db.exec("CREATE TRIGGER synthetic_abort BEFORE INSERT ON groceries WHEN NEW.name='flour' BEGIN SELECT RAISE(ABORT,'fixture'); END;")
 await apply(ready.proposal)
 assert.deepEqual(rows(),prior)
 db.exec('DROP TRIGGER synthetic_abort')
 const results=await Promise.all([apply(ready.proposal),apply(ready.proposal)])
 assert.equal(results.filter(r=>!r.isError).length,1)
 assert.deepEqual(rows().filter(r=>r.price===null).map(r=>[r.name,r.quantity,r.done]),[['flour',10000,0],['rice',36000,0]])
 assert(rows().some(r=>r.price===301&&r.quantity===4000))
 assert((await apply(ready.proposal)).isError)
 db.exec('ALTER TABLE recipe_proposals ADD COLUMN incompatible TEXT')
 assert((await tool('prepare_recipe_list',{...input,ingredients:[line('pepper','1')]})).isError)
 console.log('Recipe confirmation, isolation, stale inventory, replay, rollback, preservation and schema drift passed')
}

{
 const stamp=n=>'2026-08-'+String(n).padStart(2,'0')+'T10:00:00Z'
 const old={...t,id:'historic',createdAt:'2020-01-02T00:00:00Z',settledAt:'2020-01-03T00:00:00Z',status:'SETTLED',asOf:stamp(1)}
 delete old.category
 const importOne=async(n,patch)=>send([{...old,...patch,asOf:stamp(n)}])
 const state=()=>db.prepare("SELECT category,categoryId,parentCategoryId,tags,isCategorizable,amount FROM entries JOIN entry_metadata USING(owner,id) WHERE owner='test' AND id='historic'").get()
 const initial={category:'Groceries',categoryId:'groceries',parentCategoryId:'food',tags:['Lunch','Family'],isCategorizable:true}
 assert(!(await importOne(1,initial)).isError)
 const saved=state()
 assert.equal(saved.categoryId,'groceries')
 assert.equal(saved.isCategorizable,1)
 db.exec(metadataMigration)
 await importOne(2,{})
 await importOne(1,{category:null,tags:[],amount:-999})
 await importOne(2,{category:null})
 await importOne(3,{accountId:'second',category:null,tags:[]})
 assert.deepEqual(state(),saved)
 await importOne(3,{categoryId:'unmapped-leaf',tags:[],isCategorizable:false})
 assert.deepEqual({...state()},{category:null,categoryId:'unmapped-leaf',parentCategoryId:null,tags:'[]',isCategorizable:0,amount:-301})
 await importOne(4,initial)
 await importOne(5,{category:'Transport'})
 assert.equal(state().categoryId,null)
 assert.equal(state().parentCategoryId,null)
 await importOne(6,initial)
 await importOne(7,{category:null})
 assert.equal(state().category,null)
 assert.equal(state().categoryId,null)
 assert.equal(state().parentCategoryId,null)
 assert.deepEqual(JSON.parse(state().tags),initial.tags)
 for(const patch of [{tags:['a','a']},{tags:[' ']},{tags:[1]},{tags:null},{tags:['Bearer private']},{isCategorizable:'false'},{categoryId:'bad id'},{category:null,categoryId:'food'},{parentCategoryId:'food'}])
  assert((await importOne(8,patch)).isError)
 assert.equal(db.prepare("SELECT count(*) n FROM entries WHERE id='historic'").get().n,1)
 assert.equal(db.prepare("SELECT count(*) n FROM entries WHERE owner='test' AND id='test1'").get().n,1)
 assert.match(await monthHome('JOINT','2020-01'),/Uncategorised/)
 assert(!(await (await call('/live/transactions','other')).text()).includes('unmapped-leaf'))
 console.log('Historical category edits, tag clearing, pagination, stale guards and legacy omissions passed')
}

{
 const month='2020-03',category='Restaurants And Cafes',categoryId='restaurants-and-cafes'
 const probe={...t,id:'label-check',status:'SETTLED',createdAt:'2020-03-02T00:00:00Z',settledAt:'2020-03-02T00:00:00Z'}
 delete probe.category
 assert.equal((await postLimit({category,month,amount:'10.00'})).status,303)
 const edit=async(n,patch)=>assert.equal((await send([{...probe,asOf:'2026-05-'+String(n).padStart(2,'0')+'T00:00:00Z',...patch}])).isError,false)
 const usage=async expected=>{
  for(const html of [await monthHome('JOINT',month),await budgetPage('JOINT',month)])
   assert(html.includes('$'+expected+' of $10.00'),html.match(/\$[\d.]+ of \$10.00/)?.[0])
 }
 const current=()=>db.prepare("SELECT category,categoryId,tags FROM entries JOIN entry_metadata USING(owner,id) WHERE owner='test' AND id='label-check'").get()
 await edit(1,{category,categoryId})
 await usage('3.01')
 await edit(2,{categoryId,tags:['Lunch']})
 await usage('3.01')
 assert.equal(current().category,category)
 assert.equal(current().tags,'["Lunch"]')
 await edit(3,{tags:[]})
 await edit(4,{})
 await usage('3.01')
 await edit(5,{categoryId:'transport',category:'Transport'})
 await usage('0.00')
 assert.equal(current().category,'Transport')
 await edit(6,{categoryId:'new-unknown'})
 assert.equal(current().category,null)
 assert.equal(current().categoryId,'new-unknown')
 await edit(7,{category,categoryId})
 await edit(6,{categoryId:'stale'})
 await usage('3.01')
 await edit(8,{category:null})
 assert.equal(current().categoryId,null)
 assert.equal(current().category,null)
 await usage('0.00')
 assert.deepEqual({...db.prepare("SELECT count(*) n,sum(amount) cents FROM entries WHERE owner='test' AND id='label-check'").get()},{n:1,cents:-301})
 assert.equal(db.prepare("SELECT cents FROM budgets WHERE owner='test' AND month=? AND category=?").get(month,category).cents,1000)
 console.log('Same ID label preservation, tag edits, budget usage and clear passed')
}

{
 const month='2020-04',createdAt='2020-04-02T00:00:00Z'
 const base={...t,status:'SETTLED',createdAt,settledAt:createdAt,categoryId:'tv-and-music'}
 delete base.category
 const update=async(n,...edits)=>assert.equal((await send(edits.map(edit=>({...base,asOf:'2026-06-0'+n+'T00:00:00Z',...edit})))).isError,false)
 assert.equal((await postLimit({month,category:'TV And Music'})).status,303)
 await update(1,{id:'catalog-a'},{id:'catalog-b',category:'Old label',parentCategoryId:'home'},
  {id:'catalog-c',categoryId:'unknown-leaf',category:'Local legacy'},
  {id:'catalog-d',categoryId:null},{id:'catalog-e',amount:400})
 const checkUsage=async used=>{
  for(const html of [await budgetPage('JOINT',month),await monthHome('JOINT',month)]){
   assert(html.includes('$12.04'))
   assert(html.includes('$'+used+' of $10.00'))
   assert(html.includes('TV, Music &amp; Streaming'))
   assert(html.includes('title="Good Life"'))
   assert(html.includes('Local Legacy'))
   assert(html.includes('Uncategorised'))
  }
 }
 await checkUsage('6.02')
 assert((await budgetPage('JOINT',month)).includes('value="TV And Music"'))
 assert(!(await monthHome('INDIVIDUAL',month)).includes('$12.04'))
 await update(2,{id:'catalog-a',tags:['Test']},{id:'catalog-b',categoryId:'fuel'})
 await checkUsage('3.01')
 await update(3,{id:'catalog-b',categoryId:null})
 await checkUsage('3.01')
 assert(!(await budgetPage('JOINT',month)).includes('title="Transport"'))
 console.log('Up catalogue: hierarchy, ID-only, legacy edit key, unknown, changes, clear and totals passed')
}

{
 const month='2020-04', scope='JOINT'
 const set=async(category,amount)=>assert.equal((await postLimit({month,category,amount})).status,303)
 const views=async()=>[await monthHome(scope,month),await budgetPage(scope,month),await (await call('/live/insights?month='+month+'&scope='+scope,'test')).text()]
 await set('Good Life','80.00')
 for(const html of await views()){
  assert(html.includes('Parent excluded')&&html.includes('$80.00')&&html.includes('$12.04'))
  assert(!html.includes('$90.00'))
 }
 assert((await monthHome(scope,month)).includes('$3.01 of $10.00'))
 await set('TV, Music & Streaming','28.45')
 for(const html of await views()){
  assert(html.includes('Conflicting limits excluded')&&html.includes('$28.45')&&html.includes('$10.00'))
  assert(html.includes('$12.04')&&!html.includes('$3.01 of'))
 }
 const page=await budgetPage(scope,month)
 for(const label of ['TV And Music','TV, Music &amp; Streaming','Good Life'])assert(page.includes('Edit target for '+label))
 assert(!(await monthHome('INDIVIDUAL',month)).includes('Overlapping limits'))
 assert.deepEqual(db.prepare("SELECT cents FROM budgets WHERE owner='test' AND scope=? AND month=? ORDER BY cents").all(scope,month).map(r=>r.cents),[1000,2845,8000])
 await set('TV, Music & Streaming','10.00')
 const home=await monthHome(scope,month)
 assert(home.includes('Matching limits counted once')&&home.includes('$3.01 of $10.00'))
 console.log('Overlapping limits: preserved originals, conflict, edit, scope, parent exclusion and totals passed')
}

{
 const month='2020-08', createdAt='2020-08-10T01:00:00Z'
 const meal={...t,createdAt,settledAt:createdAt,status:'SETTLED',category:'Restaurants And Cafes',categoryId:'restaurants-and-cafes'}
 const credit={...meal,amount:2000,isCategorizable:true}
 const page=[
  {...meal,id:'meal',amount:-6000},
  {...credit,id:'meal-share',description:'Dinner'},
  {...meal,id:'meal-refund',amount:500,description:'Refund: order'},
  {...credit,id:'own',transferAccountId:'saver'},
  {...credit,id:'pay',description:'Salary'},
  {...credit,id:'unclear',isCategorizable:null,tags:[]},
  {...credit,id:'internal-credit',description:'Internal transfer'},
  {...credit,id:'saver-credit',accountId:'saver'},
  {...credit,id:'unknown-credit',categoryId:'unknown-category',category:'Unknown'},
  {...credit,id:'other-leaf',categoryId:'fuel',category:'Fuel'},
  {...credit,id:'tagged-income',tags:['Payroll']},
  {...credit,id:'pending-share',status:'HELD',settledAt:null},
  {...credit,id:'no-category',category:null,categoryId:null},
  {...credit,id:'blocked-credit',isCategorizable:false},
  {...credit,id:'personal-share',accountId:'second'},
  {...credit,id:'next-period',createdAt:'2020-08-31T14:00:00Z',settledAt:'2020-08-31T14:00:00Z'},
  {...meal,id:'unassigned',category:null,categoryId:null,amount:-700}
 ]
 assert.equal((await postLimit({month,category:'Restaurants And Cafes',amount:'50.00'})).status,303)
 for(let i=0;i<2;i++)assert.equal((await send(page)).isError,false)
 const screens=async()=>[await monthHome('JOINT',month),await budgetPage('JOINT',month),await (await call('/live/insights?scope=JOINT&month='+month,'test')).text()]
 const views=await screens()
 for(const html of views){
  assert(html.includes('<strong>$42.00</strong>'))
  assert(html.includes('Restaurants &amp; Cafes')&&html.includes('$35.00')&&html.includes('$15.00 left'))
  assert(html.includes('Gross $67.00 · Categorized credits applied $25.00'))
 }
 assert(views[1].includes('title="Good Life"'))
 assert(views[2].includes('Other credits · $180.00'))
 for(const html of [await monthHome('INDIVIDUAL',month),await monthHome('JOINT','2020-09')])assert(html.includes('<strong>$0.00</strong>')&&!html.includes('Categorized credits applied'))
 assert.equal((await send([{...credit,id:'excess',amount:4000}])).isError,false)
 for(const html of await screens())assert(html.includes('<strong>$7.00</strong>')&&html.includes('Categorized credits applied $60.00'))
 console.log('Net spending: category-only meal, explicit refund, exclusions, scope, Brisbane boundary, replay, cap and all three views passed')
}

{
 const ddl=readFileSync('drizzle/0010_grocery_edits.sql','utf8')
 const user='edit-fixture',scope='personal'
 await postItem({...baseItem,name:'Test food'},user)
 await planPost(meal,user)
 await planPost(stockRow,user)
 db.exec(ddl);db.exec(ddl)
 const tool=async(name,args,actor=user)=>(await (await call('/mcp',actor,{jsonrpc:'2.0',id:17,method:'tools/call',params:{name,arguments:args}})).json()).result
 const data=r=>JSON.parse(r.content[0].text)
 const list=async(actor=user)=>data(await tool('list_grocery_items',{scope,afterId:null},actor)).items
 const edit={scope,id:'line1',quantityMilli:1500,estimatedUnitCents:452,store:'Fixture',source:'Quote',pricedOn:'2026-05-01',purchased:true}
 const prep=(patch={})=>tool('prepare_grocery_edit',{...edit,...patch})
 const apply=(proposal,patch={},actor=user)=>tool('apply_grocery_edit',{proposal,scope,confirmed:true,...patch},actor)
 assert.equal((await list())[0].estimatedUnitCents,301)
 assert.deepEqual(await list('other-edit'),[])
 for(const patch of [{quantityMilli:0},{estimatedUnitCents:-1},{pricedOn:'2026-02-30'},{scope:'shared'},{paid:true}])assert((await prep(patch)).isError)
 const stale=data(await prep())
 assert.equal(stale.before.purchased,false)
 assert.equal((await list())[0].purchased,false)
 await postItem({...baseItem,name:'Test food',action:'edit',quantity:'1'},user)
 assert((await apply(stale.proposal)).isError)
 const expired=data(await prep())
 db.prepare('UPDATE grocery_edits SET expires=0 WHERE owner=?').run(user)
 assert((await apply(expired.proposal)).isError)
 const {proposal,after}=data(await prep())
 assert((await apply(proposal,{confirmed:false})).isError)
 assert((await apply(proposal,{scope:'shared'})).isError)
 assert((await apply(proposal,{},'other-edit')).isError)
 const attempts=await Promise.all([apply(proposal),apply(proposal)])
 assert.equal(attempts.filter(r=>!r.isError).length,1)
 assert.deepEqual(await list(),[{id:edit.id,...after}])
 assert.match(await groceries(scope,user),/Checked off.*Fixture.*Quote/s)
 assert.equal(db.prepare('SELECT quantity FROM pantry WHERE owner=?').get(user).quantity,1000)
 assert.match(await planText(user),/Already covered.*2\.5 kg.*Purchased/s)
 console.log('Grocery MCP: scoped read, stale, expiry, confirmation, repeat purchase, estimate and pantry coverage passed')
}

{
 const user='stock-fixture',scope='personal',item={name:'Test food',unit:'kg'}
 await planPost(stockRow,user)
 const ddl=readFileSync('drizzle/0011_pantry_edits.sql','utf8')
 db.exec(ddl);db.exec(ddl)
 const tool=async(name,args,actor=user)=>(await (await call('/mcp',actor,{jsonrpc:'2.0',id:18,method:'tools/call',params:{name,arguments:args}})).json()).result
 const data=r=>JSON.parse(r.content[0].text)
 const list=async(actor=user)=>data(await tool('list_pantry_items',{scope,after:null},actor)).items
 const prep=(quantity,patch={})=>tool('prepare_pantry_edit',{scope,item,quantity,...patch})
 const apply=(proposal,patch={},actor=user)=>tool('apply_pantry_edit',{proposal,scope,confirmed:true,...patch},actor)
 assert.equal((await rpc('tools/list')).tools.filter(t=>t.name.includes('pantry')).length,3)
 assert.equal((await list())[0].quantity,'1')
 assert.deepEqual(await list('another'),[])
 for(const patch of [{scope:'all'},{price:1},{quantity:'-1'},{quantity:'1.2345'}])assert((await prep('2',patch)).isError)
 const stale=data(await prep('2'))
 assert.equal(stale.before,'1')
 assert.equal((await list())[0].quantity,'1')
 await planPost({...stockRow,qty:'1.1'},user)
 assert((await apply(stale.proposal)).isError)
 const expired=data(await prep('2'))
 db.prepare('UPDATE pantry_edits SET expires=0 WHERE owner=?').run(user)
 assert((await apply(expired.proposal)).isError)
 const {proposal}=data(await prep('2.5',{item:{name:'TEST  Food',unit:'KG'}}))
 assert((await apply(proposal,{confirmed:false})).isError)
 assert((await apply(proposal,{scope:'shared'})).isError)
 assert((await apply(proposal,{},'another')).isError)
 assert.equal((await Promise.all([apply(proposal),apply(proposal)])).filter(r=>!r.isError).length,1)
 assert.equal((await list()).length,1)
 assert.equal((await list())[0].quantity,'2.5')
 await planPost(meal,user)
 assert.match(await planText(user),/Already covered.*In pantry/s)
 const add=data(await prep('5',{item:{name:item.name,unit:'g'}}))
 assert.equal(add.action,'add')
 assert(!(await apply(add.proposal)).isError)
 assert.deepEqual((await list()).map(r=>r.quantity),['5','2.5'])
 const pending=data(await prep('3'))
 await postItem({...baseItem,name:' TEST  food '},user)
 await postItem({action:'check',id:'line1',scope},user)
 assert((await apply(pending.proposal)).isError)
 assert((await prep('3')).isError)
 assert.equal((await list())[1].quantity,'2.5')
 const remove=data(await prep('0'))
 assert.equal(remove.action,'remove')
 assert(!(await apply(remove.proposal)).isError)
 assert.deepEqual((await list()).map(r=>r.quantity),['5'])
 assert.match(await groceries(scope,user),/Checked off/)
 console.log('Pantry MCP: migration replay, stock preservation, units, auth, expiry, stale, replay and checked purchase guard passed')
}

{
 const user='inventory-fixture'
 const view=()=>groceries('personal',user)
 await postItem({...baseItem,name:'Test   food',unit:'KG'},user)
 await planPost(stockRow,'unrelated-fixture')
 await planPost({...stockRow,scope:'shared'},user)
 assert(!(await view()).includes('class=onHand'))
 await planPost({...stockRow,qty:'250',unit:'g'},user)
 assert((await view()).includes('In pantry · 250 g · Different unit'))
 await planPost({...stockRow,qty:'1.25'},user)
 const html=await view()
 assert(html.includes('In pantry · 250 g · 1.25 kg</small>'))
 assert(html.includes('$4.52')&&html.includes('1.5 KG'))
 await postItem(line,user)
 assert(!(await view()).includes('class=onHand'))
 assert.equal(db.prepare('SELECT quantity FROM pantry WHERE owner=? AND scope=? AND unit=?').get(user,'personal','kg').quantity,1250)
 console.log('Grocery stock: normalized names, distinct units, scope, owner, subtotal and check-off passed')
}

{
 const user='store-fixture',view=()=>groceries('personal',user)
 const save=async patch=>assert.equal((await postItem({...baseItem,...patch},user)).status,303)
 await save({store:'Shop & One',price:''})
 assert.match(await view(),/Still to buy<\/small><strong>Unpriced/)
 await save({id:'other',store:'shop   & one',price:'0'})
 await save({id:'third',store:'Market',price:''})
 await save({id:'fourth'})
 const breakdown=async()=> (await view()).split('Estimates by store</summary>')[1].split('</details>')[0]
 assert.match(await breakdown(),/Market<\/b><b>Unpriced.*Shop &amp; One<\/b><b>\$0.00.*2 remaining · 1 unpriced.*No store selected.*\$4.52/s)
 await save({action:'edit',store:'Market',quantity:'2',price:'3.12',source:'Fixture quote'})
 const edited=await view()
 assert.match(edited,/Still to buy.*\$10.76.*Market<\/b><b>\$6.24.*2 remaining · 1 unpriced.*Fixture quote/s)
 await postItem(line,user)
 assert.match(await breakdown(),/Market<\/b><b>Unpriced/)
 assert(!(await groceries('shared',user)).includes('Estimates by store'))
 console.log('Store estimates: edits, grouping, scope, rounding, missing and zero prices, check-off passed')
}

{
 const user='coverage-fixture'
 await planPost(meal,user)
 await planPost(stockRow,user)
 await planPost({...stockRow,qty:'500',unit:'g'},user)
 await postItem({...baseItem,name:'Test food',quantity:'0.5'},user)
 await postItem({...baseItem,id:'extra',name:'Test food',quantity:'0.25'},user)
 await postItem({...line,id:'extra'},user)
 const partial=await planText(user)
 assert.match(partial,/No unit conversion.*test food · 2\.5 kg.*Add 0\.75 kg.*Pantry 1 kg · Checked off 0\.25 kg · Manual list 0\.5 kg/s)
 assert(!(await planText(user,'shared')).includes('Add 0.75 kg'))
 const count=()=>db.prepare('SELECT count(*) n FROM groceries WHERE owner=?').get(user).n
 assert.equal(count(),2)
 await planPost({action:'sync'},user)
 assert((await planText(user)).includes('On meal list · 0.75 kg'))
 await planPost({...stockRow,qty:'1.25'},user)
 assert.match(await planText(user),/Update to 0\.5 kg.*Current meal list 0\.75 kg/s)
 assert.equal(count(),3)
 console.log('Meal coverage: partial, checked, listed, mixed units, scope, generated quantities and read-only preview passed')
}

{
 const user='move-fixture',view=()=>groceries('personal',user)
 const ddl=readFileSync('drizzle/0012_pantry_moves.sql','utf8')
 const purchase={...baseItem,name:' Test FOOD ',unit:'KG'}
 await postItem(purchase,user)
 assert(!(await view()).includes('Confirm move'))
 await postItem(line,user)
 await planPost(meal,user)
 await planPost(stockRow,user)
 await planPost({...stockRow,unit:'g',qty:'300'},user)
 db.exec(ddl);db.exec(ddl)
 const stock=()=>db.prepare('SELECT quantity FROM pantry WHERE owner=? ORDER BY unit').all(user).map(r=>r.quantity)
 assert.deepEqual(stock(),[300000,1000])
 const preview=async()=> (await view()).match(/name=preview value="([a-f0-9]+)"/)[1]
 const first=await preview()
 const move=(key,patch={},actor=user)=>postItem({...line,action:'move',confirm:'yes',preview:key,...patch},actor)
 assert.equal((await move(first,{},null)).status,401)
 assert.equal((await move(first,{},'other')).status,409)
 assert.equal((await move(first,{scope:'shared'})).status,409)
 assert.equal((await move(first,{confirm:'no'})).status,400)
 await postItem({...purchase,action:'edit',price:'2'},user)
 assert.equal((await move(first)).status,409)
 const second=await preview()
 await planPost({...stockRow,qty:'1.25'},user)
 assert.equal((await move(second)).status,409)
 const ready=await view()
 assert(ready.includes('1.25 kg + 1.5 kg = 2.75 kg'))
 assert.match(await planText(user),/Already covered.*Purchased/s)
 const key=await preview()
 db.exec("CREATE TRIGGER fail_move BEFORE DELETE ON groceries BEGIN SELECT RAISE(ABORT,'test'); END;")
 assert(!(await move(key)).ok)
 assert.deepEqual(stock(),[300000,1250])
 db.exec('DROP TRIGGER fail_move')
 const race=await Promise.all([move(key),move(key)])
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409])
 assert.deepEqual(stock(),[300000,2750])
 assert.match(await planText(user),/Already covered.*In pantry/s)
 await postItem(purchase,user)
 assert((await view()).includes('This list is empty'))
 assert.equal((await move(key)).status,409)
 assert.equal(db.prepare('SELECT count(*) n FROM pantry_moves WHERE owner=?').get(user).n,1)
 console.log('Purchase move: migration, owner, scope, confirmation, stale stock and price, rollback, replay, units and meal coverage passed')
}
