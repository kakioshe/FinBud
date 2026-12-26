const glyph=(d,w=1.9)=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>'
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const cash=x=>(x/100).toLocaleString('en-AU',{style:'currency',currency:'AUD'})
const local=(x,time=false)=>new Date(x).toLocaleString('en-AU',{timeZone:'Australia/Brisbane',day:'numeric',month:'short',...(time?{hour:'numeric',minute:'2-digit'}:{year:'numeric'})})
const stamp=x=>local(x,true)
async function summary(db,user){
 const stats=await db.prepare(`SELECT count(*) AS transactions,
 count(CASE WHEN status='SETTLED' THEN 1 END) AS settled,
 count(CASE WHEN status='HELD' THEN 1 END) AS held,
 count(transferAccountId) AS linkedTransferRows,
 count(CASE WHEN transferAccountId IS NOT NULL AND NOT EXISTS(SELECT 1 FROM accounts a WHERE a.owner=e.owner AND a.id=e.transferAccountId) THEN 1 END) AS unresolvedLinks,
 min(createdAt) AS earliest,max(createdAt) AS latest,max(asOf) AS transactionAsOf
 FROM entries e WHERE owner=?`).bind(user).first()
 const accounts=await db.prepare('SELECT count(*) AS accounts,min(asOf) AS oldestBalance,max(asOf) AS newestBalance FROM accounts WHERE owner=?').bind(user).first()
 return {...stats,...accounts,statusCountsMatch:stats.settled+stats.held===stats.transactions}
}
const planning={
 '/live/budgets':['Budgets','Monthly limits are unavailable. Check settled debits on Overview or review individual purchases in Transactions.'],
 '/live/plan':['Plan'],
 '/live/forecast':['Cash flow'],
 '/live/savers':['Savings'],
 '/live/meals':['Meals & pantry'],
 '/live/groceries':['Groceries'],
 '/live/upcoming':['Upcoming','Scheduled bills are unavailable. Pending transactions show card holds already recorded by the bank.'],
 '/live/insights':['Monthly review','Monthly comparisons are unavailable. Overview shows all imported dates together.']
}
const primary=[
 ['/','Home','M3 10L12 3L21 10V21H15V14H9V21H3Z'],
 ['/live/transactions','Spending','M3 7H20M16 3L20 7L16 11M21 17H4M8 13L4 17L8 21'],
 ['/live/budgets','Budget','M10 3A9 9 0 1 0 21 14H10ZM14 2V10H22A9 9 0 0 0 14 2Z'],
 ['/live/plan','Plan','M4 5H20V21H4ZM8 3V7M16 3V7M4 10H20M8 15L11 18L16 13']
]
const destinations=[
 ['savers','Savings','M3 9H21L12 3ZM5 12V18M12 12V18M19 12V18M3 21H21'],
 ['upcoming','Upcoming','M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 7V12L16 14'],
 ['insights','Monthly review','M4 4V20H21M8 15V11M13 15V6M18 15V9'],
 ['groceries','Groceries','M3 4H6L9 16H19L22 8H7M10 20H11M18 20H19'],
 ['forecast','Cash flow','M3 17L10 10L14 14L21 6M14 6H21V13'],
 ['meals','Meals &amp; pantry','M4 3V9Q8 13 12 9V3M8 3V21M20 21V3Q15 6 16 14H20']
]
function shellLinks(path){
 const active=path==='/live'?'/':path==='/live/insights'?'/live/transactions':primary.some(([u])=>u===path)?path:'/live/plan'
 const tabs=primary.map(([url,label,d])=>'<a href="'+url+'"'+(active===url?' aria-current="page"':'')+'>'+glyph(d)+label+'</a>').join('')
 return '<nav aria-label="Main">'+tabs+'</nav>'
}
function planMenu(){
 const group=(name,keys)=>'<h2>'+name+'</h2>'+keys.map(key=>{
  const [url,label,d]=destinations.find(([u])=>u===key)
  return '<a class=destination href="/live/'+url+'">'+glyph(d)+label+glyph('M9 6L15 12L9 18')+'</a>'
 }).join('')
 return group('Money',['forecast','savers','upcoming','insights'])+group('Household',['groceries','meals'])
}
async function live(db,user,path,q,nonce){
 const identity=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(nonce+':owner:'+user))),n=>n.toString(16).padStart(2,'0')).join('')
 const review=path==='/live/insights'
 const budgets=review || path==='/live/budgets'
 const activity=path==='/live/transactions'
 const savings=path==='/live/savers'
 const future=!budgets&&!savings&&planning[path]
 // Keep the link-integrity audit in the MCP summary, off the navigation path.
 const s=future?{}:await db.prepare(`SELECT a.accounts,a.newestBalance,e.* FROM
 (SELECT count(*) AS accounts,max(asOf) AS newestBalance FROM accounts WHERE owner=?) a
 CROSS JOIN (SELECT count(*) AS transactions,max(asOf) AS transactionAsOf,
 min(createdAt) AS earliest,max(createdAt) AS latest FROM entries WHERE owner=?) e`).bind(user,user).first()
 const title=review?'Monthly review':budgets?'Budgets':future?future[0]:savings?'Savings':activity?'Spending':'Overview'
 const latest=[s.newestBalance,s.transactionAsOf].filter(Boolean).sort().at(-1)
 let body=''
 if(path==='/live/plan'){body=planMenu()}else if(path==='/live/forecast'){body=await forecastPage(db,user,q)}else if(path==='/live/meals'){body=await mealPage(db,user,q)}else if(path==='/live/groceries'){body=await groceryView(db,user,q)}else if(budgets){body=await budgetView(db,user,q,review)}else if(path==='/live/upcoming'){body=await upcomingView(db,user,q)}else if(future){body='<section class=empty>'+future[1]+'</section>'}else if(savings){
 const {results}=await db.prepare(`SELECT a.name,a.balance,a.ownership,m.goalAmount,m.goalDate,m.autoTransferEnabled,m.autoTransferPaused
 FROM accounts a LEFT JOIN saver_metadata m ON a.owner=m.owner AND a.id=m.accountId AND a.ownership=m.ownership
 WHERE a.owner=? AND a.type='SAVER' ORDER BY a.balance DESC,a.name`).bind(user).all()
 const total=rows=>cash(rows.reduce((sum,a)=>sum+a.balance,0))
 body=results.length?'<article><small>Total saved · AUD</small><strong>'+total(results)+'</strong></article>':'<section class=empty>No Saver accounts imported yet.</section>'
 for(const key of ['INDIVIDUAL','JOINT']){
  const rows=results.filter(a=>a.ownership===key)
  if(!rows.length)continue
  body+='<h2 class=split><span>'+(key==='JOINT'?'Shared · 2Up':'Personal')+'</span><span>'+total(rows)+'</span></h2><section>'+rows.map(a=>{
   const goal=a.goalAmount
   const auto=a.autoTransferPaused===1?'Auto transfer paused':a.autoTransferEnabled===0?'Auto transfer off':a.autoTransferEnabled===1&&a.autoTransferPaused===0?'Auto transfer on':''
   const bar=goal>0?'<progress aria-label="Goal progress" max="'+goal+'" value="'+Math.max(0,Math.min(goal,a.balance))+'"></progress><small>'+cash(goal)+' goal'+(a.goalDate?' · '+local(a.goalDate+'T00:00:00Z'):'')+' · '+(a.balance>=goal?'Reached':cash(goal-a.balance)+' left')+'</small>':''
   return '<div class=pot><div class=split><b>'+esc(a.name)+'</b><b>'+cash(a.balance)+'</b></div>'+bar+(auto?'<small>'+auto+'</small>':'')+'</div>'
  }).join('')+'</section>'
 }
 const {results:accounts}=await db.prepare("SELECT ownership,type,name,balance,asOf FROM accounts WHERE owner=? AND type!='SAVER' ORDER BY ownership,type,name").bind(user).all()
 if(accounts.length)body+='<details><summary>Other account balances</summary>'
 for(const key of ['INDIVIDUAL','JOINT']){
 const group=accounts.filter(a=>a.ownership===key)
 if(group.length)body+='<h2>'+(key==='JOINT'?'Shared · 2Up':'Personal')+'</h2><section>'+group.map(a=>'<div class=row><div><b>'+esc(a.name)+'</b><small>'+({SAVER:'Savings',TRANSACTIONAL:'Spending',HOME_LOAN:'Home loan'}[a.type]||'Account')+ (Date.parse(latest)-Date.parse(a.asOf)>7200000?' · Older balance':'')+'</small></div><b>'+cash(a.balance)+'</b></div>').join('')+'</section>'
 }
 if(accounts.length)body+='</details>'
 }else if(!activity){
 body=await budgetView(db,user,q,false,true)
 }else{
 const {results}=await db.prepare(`SELECT e.description,e.amount,e.category,e.status,e.createdAt,e.transferAccountId IS NOT NULL AS linked,a.name AS source,a.ownership,b.name AS other FROM entries e JOIN accounts a ON a.owner=e.owner AND a.id=e.accountId LEFT JOIN accounts b ON b.owner=e.owner AND b.id=e.transferAccountId WHERE e.owner=? ORDER BY e.createdAt DESC,e.id LIMIT 200`).bind(user).all()
 const today=Date.now(),groups=new Map()
 const clock=new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Brisbane',hour:'numeric',minute:'2-digit'})
 for(const t of results){
  const day=local(t.createdAt)
  if(!groups.has(day))groups.set(day,[])
  groups.get(day).push(t)
 }
 const formatEntry=t=>{
  const title=t.linked?'Transfer '+(t.amount<0?'to ':'from ')+(t.other||'linked account'):t.description.trim()
  const category=(t.category||'').trim().replace(/[-_]+/g,' ').replace(/ +/g,' ').toLowerCase()
  const income=!t.linked&&t.amount>0&&['income','salary','wages','salary and wages','pay','payroll'].includes(category)
  const label=t.linked?'Internal transfer':income?'Income':category?category[0].toUpperCase()+category.slice(1):'Uncategorised'
  const owner=t.ownership==='JOINT'?'Joint · 2Up':'Personal'
  const path=t.linked?primary[1][2]:income?'M12 3V16M6 10L12 16L18 10M4 20H20':
   /grocer|supermarket/.test(category)?destinations[3][2]:
   /food|takeaway|restaurant|cafe|coffee|dining/.test(category)?destinations[5][2]:
   /rent|housing|mortgage/.test(category)?primary[0][2]:
   /transport|fuel|parking|^car$/.test(category)?'M3 11L6 5H18L21 11V18H3ZM3 11H21M7 14H8M16 14H17M5 18V20M19 18V20':
   /utilit|electric|energy/.test(category)?'M14 2L4 14H11L10 22L20 10H13Z':
   /subscription|streaming/.test(category)?destinations[1][2]:
   /entertainment|cinema|music/.test(category)?'M5 3L21 12L5 21Z':
   category?'M3 3H12L21 12L12 21L3 12ZM8 8H8.1':'M4 5H20V19H4ZM8 10H16M8 14H12'
  const marker=t.amount>0&&!t.linked&&!income?'Credit':''
  const icon='<span class=categoryIcon aria-hidden="true">'+glyph(path,1.8)+'</span>'
  const meta=owner+' · '+esc(t.source)
  const search=esc([t.description,t.category,t.source,t.other].filter(Boolean).join(' ')).replaceAll('"','&quot;')
  return '<div class=row data-search="'+search+'" data-owner="'+(t.ownership==='JOINT'?'JOINT':'INDIVIDUAL')+'" data-kind="'+(t.status==='HELD'?'HELD':'SETTLED')+(t.linked?' transfer':'')+'">'+icon+'<div class=merchant><b>'+esc(title)+'</b><small class=category>'+esc(label)+'</small><small>'+meta+'</small></div><div class=right><b class="'+(t.linked?'purple':t.amount>0?'green':'')+'">'+(t.amount>0?'+':'')+cash(t.amount)+'</b><small>'+clock.format(new Date(t.createdAt))+'</small>'+(marker?'<small>'+marker+'</small>':'')+(t.status==='HELD'?'<small class=hold>Pending</small>':'')+'</div></div>'
 }
 const options=['INDIVIDUAL','JOINT'].filter(k=>results.some(r=>r.ownership===k)).map(k=>'<option value="'+k+'">'+(k==='JOINT'?'Joint · 2Up':'Personal')+'</option>').join('')
 const first=local(results.at(-1)?.createdAt||today),last=local(results[0]?.createdAt||today)
 const range=first===last?first:first+' – '+last
 body='<input autocomplete=off type=search aria-label="Search transactions" placeholder="Search spending"><div class=tools><select aria-label="Ownership"><option value="">All accounts</option>'+options+'</select><select aria-label="Status or type"><option value="">All activity</option><option value=SETTLED>Settled</option><option value=HELD>Pending</option><option value=transfer>Transfers</option></select></div>'+
 '<details class=history><summary><span>'+(s.transactions>results.length?'Latest 200':'Partial')+' · '+range+'</span>'+glyph('M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 11V16M12 7.5V8')+'<span class=sr>About coverage and transfers</span></summary><p>Imported Up activity · Brisbane time · AUD. Filters apply to the displayed history only. Linked transfers appear on each account and are excluded from spending.</p></details><p role=status id=count></p>'+
 [...groups].map(([day,items])=>'<div class=day><h2>'+(day===local(today)?'Today':day===local(today-86400000)?'Yesterday':day)+'</h2><section>'+items.map(formatEntry).join('')+'</section></div>').join('')

 }
 return `<!doctype html><html lang=en data-owner="${identity}"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#075951"><meta name="apple-mobile-web-app-title" content="PocketNest"><link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials"><link rel="icon" href="/nest-192.png"><link rel="apple-touch-icon" href="/nest-180.png"><title>PocketNest · ${title}</title><style>
 *{box-sizing:border-box}html{background:#f4f6f7;color:#17252d;font:16px/1.45 system-ui,sans-serif;font-variant-numeric:tabular-nums;scroll-padding-bottom:110px}
 body{max-width:820px;margin:auto;padding:calc(16px + env(safe-area-inset-top)) max(16px,4%,env(safe-area-inset-right)) 60px max(16px,4%,env(safe-area-inset-left))}
 header,header b,.row,.tools,.destination,nav a,.quick a{display:flex;align-items:center;gap:10px}
 header,.row,.tools{justify-content:space-between}header b{font-size:19px;letter-spacing:-.7px}header img{border-radius:10px;width:32px;height:32px}header small{max-width:48%;text-align:right;font-size:12px}
 a,summary{color:#00685f;text-decoration:none;font-weight:600;font-size:15px}summary,button{cursor:pointer;min-height:44px;padding:11px 0}button{font:inherit}a:focus-visible,:focus-visible{outline:3px solid #00746c;outline-offset:3px}
 nav,.quick{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:20px 0;border-bottom:1px solid #ced8dc}
 nav a,.quick a{justify-content:center;color:#475964;min-height:52px}svg{width:22px;height:22px;flex:none}
 nav a[aria-current]{color:#00685f;font-weight:750;box-shadow:inset 0 -3px #008478}
 .quick{margin:18px 0 0;padding-bottom:14px}.quick a{flex-direction:column;gap:6px;font-size:clamp(12px,3vw,14px)}.quick svg{color:#00776c}
 .destination{min-height:58px;font-size:16px;color:inherit;gap:16px;border-bottom:1px solid #d8e0e3}.destination svg{color:#00776c}.destination svg:last-child{margin-left:auto;width:17px;color:#54656d}
 h1{font-size:clamp(27px,5vw,34px);letter-spacing:-1.2px;margin:22px 0 10px}h2{font-size:18px;margin:22px 0 6px;letter-spacing:-.35px}
 small,p{display:block;color:#4c5e68;font-size:14px}p{margin:6px 0 14px}article{border-block:1px solid #ced8dc;padding:16px 0;margin:14px 0}strong{display:block;font-size:clamp(32px,7vw,44px);letter-spacing:-1.4px;color:#00685f;margin:2px 0}
 .row{padding:14px 0;overflow-wrap:anywhere;border-bottom:1px solid #d8e0e3}.row>div:first-child{flex:1;min-width:0}.row>:last-child{max-width:45%;text-align:right}.green{color:#00685f}.purple{color:#465978}[hidden]{display:none}
 input,select{width:100%;min-width:0;padding:11px;border:1px solid #b9c7cb;background:#fafbfc;border-radius:10px;font:inherit;color:inherit;min-height:44px}.tools{margin:9px 0}footer{margin-top:24px}.empty{padding:18px 0;line-height:1.6}.method summary{width:fit-content}
 @media(max-width:700px){body{padding-bottom:calc(100px + env(safe-area-inset-bottom))}nav{position:fixed;inset:auto 0 0;z-index:5;margin:0;background:#f4f6f7;border-top:1px solid #ced8dc;border-bottom:none;padding:0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}nav a{font-size:13px;flex-direction:column;gap:4px;min-height:65px}nav a[aria-current]{box-shadow:inset 0 3px #008478}}
 .limits{padding:10px 0}.limits form{display:flex;flex-wrap:wrap;gap:7px;margin:8px 0}.limits :is(input,select,label,button){min-width:0;max-width:100%;flex:1 1 115px;font-size:16px}.limits button{background:#075951;color:white;border:none;border-radius:12px;min-height:44px}.limits label{flex-basis:100%}.limits summary{color:#075951}.limits input[type=hidden]{display:none}
 .split{display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;overflow-wrap:anywhere;font-size:16px}.pot{padding:14px 0}.pot+.pot{border-top:1px solid #d8e0e3}.pot progress{width:100%;height:10px;accent-color:#08756a}article strong{overflow-wrap:anywhere}
 .history summary{display:flex;align-items:center;justify-content:space-between;gap:5px;font-size:13px}.history summary::-webkit-details-marker{display:none}.history summary span:first-child{background:#e3efed;border-radius:8px;padding:4px 7px}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 .day .row{align-items:flex-start;gap:8px}.categoryIcon{color:#086b62;padding-top:2px}.categoryIcon svg{width:19px;height:19px}.merchant{min-width:0;flex:1}.day .category{color:#28665f;font-weight:550}.day .right{font-variant-numeric:tabular-nums}.day h2{font-size:15px;color:#365f59;margin:12px 0 0;border-bottom:1px solid #cdd9db;padding-bottom:5px}.day .row{padding:11px 0;font-size:15px}.day section{padding:0}.day small{font-size:13px;margin-top:2px}.day .hold{background:#e4ebef;color:#405061;padding:2px 7px;border-radius:7px;width:fit-content;margin-left:auto}.day .right{flex-shrink:0}.day .purple{color:#5261a2}#count:empty{display:none}.tools+.method summary{padding:11px 0}h1{margin-bottom:12px}
 .monthTotal{position:relative;padding:12px 0;overflow-wrap:anywhere;border-bottom:1px solid #ced8dc}.monthTotal summary{position:absolute;right:0;top:0;width:44px;display:grid;place-items:center;font-size:21px;padding:0}.monthTotal summary::-webkit-details-marker{display:none}.monthTotal p{padding-right:40px}.monthTotal small span{color:#07675d;font-weight:600}.monthTotal .split{margin-top:12px}.monthTotal progress,.limits .pot progress{height:8px;width:100%;accent-color:#007568}.budgetLink{display:inline-block;padding:12px 0}.limits:has(.monthTotal)>form{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr) 50px}.limits:has(.monthTotal)>form :is(input,select){padding:6px;font-size:14px}.limits:has(.monthTotal)>form button{font-size:14px;padding:2px}
 @media(max-width:400px){.limits:has(.monthTotal)>form{grid-template-columns:1fr 72px}.limits:has(.monthTotal)>form input{grid-column:1/-1}.limits:has(.monthTotal){padding-top:0}}
 main[aria-busy]{opacity:.6;pointer-events:none}.total{position:relative}.total summary{position:absolute;top:0;right:0;display:grid;place-items:center;width:44px!important;font-size:21px;padding:0}.total summary::-webkit-details-marker{display:none}.total p{font-size:14px;line-height:1.45}
 </style><header><b><img src="/nest-192.png" alt="" width=38 height=38>PocketNest</b><small>${latest?'Synced '+stamp(latest)+' AEST':'Private'}</small></header>
 ${shellLinks(path)}
 <main>
 <h1>${title}</h1>${future?body:!s.accounts?'<section class=empty>No imports yet. Your accounts will appear after the first successful sync.</section>':
 (activity&&!s.transactions?'<section class=empty>Waiting for transaction history. Account balances are available in Savings.</section>':body)}
 </main><script>
 function bindFilters(){
 const input=document.querySelector('input[type=search]')
 if(input){
 const [scope,kind]=document.querySelectorAll('select'),rows=[...document.querySelectorAll('.row')]
 function filter(){
 let n=0
 for(const el of rows){
 el.hidden=!!((scope.value&&scope.value!==el.dataset.owner)||!el.dataset.kind.includes(kind.value)||!(el.dataset.search+' '+el.textContent).toLowerCase().includes(input.value.toLowerCase().trim()))
 if(!el.hidden)n++
 }
 for(const group of document.querySelectorAll('.day'))group.hidden=!group.querySelector('.row:not([hidden])')
 document.getElementById('count').textContent=n===0?'No matching transactions':n===rows.length?'':n+' matching'

 }
 input.oninput=scope.onchange=kind.onchange=filter;filter()
 }
 }
 bindFilters()
 if(window.navigation){
 const tabs=new Set(Array.from(document.querySelectorAll('nav a'),a=>a.href))
 const views=new Map(),requests=new Map()
 const identity=document.documentElement.dataset.owner
 let epoch=0,locked=false
 function clearViews(){
 epoch++
 for(const entry of views.values())clearTimeout(entry.timer)
 views.clear()
 for(const job of requests.values())job.controller.abort()
 requests.clear()
 }
 function invalidate(){
 clearViews()
 document.body.replaceChildren()
 location.reload()
 }
 function save(key,doc){
 if(!tabs.has(key))return
 clearTimeout(views.get(key)?.timer)
 const timer=setTimeout(()=>views.delete(key),30000)
 views.set(key,{doc,at:Date.now(),timer})
 }
 function load(key){
 if(requests.has(key))return requests.get(key).promise
 const controller=new AbortController(),signal=controller.signal
 const promise=(async()=>{
 try{
 const r=await fetch(key,{cache:'no-store',credentials:'same-origin',redirect:'manual',signal,headers:{'X-View-Nonce':'${nonce}'}})
 if(signal.aborted)throw Error()
 if(r.status===401||r.status===403||r.type==='opaqueredirect'||(r.ok&&r.headers.get('X-PocketNest')!=='shell25')){
 invalidate();throw Error()
 }
 if(!r.ok)throw Error()
 const doc=new DOMParser().parseFromString(await r.text(),'text/html')
 if(signal.aborted)throw Error()
 if(doc.documentElement.dataset.owner!==identity||!doc.querySelector('main h1')){
 invalidate();throw Error()
 }
 save(key,doc)
 return doc
 }finally{if(!signal.aborted)requests.delete(key)}
 })()
 requests.set(key,{promise,controller})
 return promise
 }
 function warm(){
 if(!document.hidden&&!locked)for(const key of tabs)if(!views.has(key))load(key).catch(()=>{})
 }
 if(tabs.has(location.href))save(location.href,document.cloneNode(true))
 warm()
 addEventListener('pagehide',clearViews)
 addEventListener('submit',clearViews,true)
 addEventListener('change',e=>{if(e.target.matches('select,input[type=month]'))clearViews()},true)
 document.addEventListener('visibilitychange',async()=>{
 clearViews()
 if(document.hidden){locked=true;document.body.hidden=true;return}
 if(document.querySelector('main[aria-busy]')){invalidate();return}
 const id=epoch
 try{
 await load(location.href)
 if(id===epoch){locked=false;document.body.hidden=false;warm()}
 }catch{if(id===epoch)invalidate()}
 })
 navigation.addEventListener('navigate',event=>{
 const url=new URL(event.destination.url)
 if(!event.canIntercept||event.hashChange||event.formData||event.downloadRequest!=null||url.origin!==location.origin)return
 if(event.navigationType!=='traverse'&&(event.navigationType!=='push'||!event.sourceElement?.closest('nav a, a.destination')))return
 if(event.navigationType==='traverse'&&!event.destination.sameDocument)return
 const main=document.querySelector('main')
 const signal=event.signal,id=epoch
 for(const [k,j] of requests)if(!tabs.has(k)&&k!==url.href){j.controller.abort();requests.delete(k)}
 event.intercept({handler:async()=>{
 main.setAttribute('aria-busy','true')
 try{
 const key=url.href,entry=views.get(key)
 const hit=entry&&Date.now()-entry.at<30000
 const fresh=load(key)
 if(hit)fresh.catch(()=>{})
 const doc=(hit?entry.doc:await fresh).cloneNode(true)
 if(signal.aborted||locked||epoch!==id)return
 const next=doc.querySelector('main')
 if(!next?.querySelector('h1'))throw Error()
 document.title=doc.title
 document.querySelector('header small').textContent=doc.querySelector('header small').textContent
 document.querySelector('nav').replaceChildren(...doc.querySelector('nav').children)
 main.replaceChildren(...next.children)
 main.removeAttribute('aria-busy')
 bindFilters()
 warm()
 }catch{
 if(!signal.aborted&&id===epoch)invalidate()
 }
 }})
 })
 }
 addEventListener('pagehide',()=>document.body.replaceChildren())
 addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 </script></html>`
}

const validMonth=m=>/^20\d\d-(0[1-9]|1[0-2])$/.test(m)
const scopes={INDIVIDUAL:'Personal',JOINT:'Shared · 2Up'}
async function previousTargets(db,user,month,scope){
 const previous=new Date(month+'-01T00:00:00Z')
 previous.setUTCMonth(previous.getUTCMonth()-1)
 const source=previous.toISOString().slice(0,7)
 const {results}=await db.prepare(`SELECT p.category,p.cents FROM budgets p
 WHERE p.owner=? AND p.scope=? AND p.month=? AND NOT EXISTS
 (SELECT 1 FROM budgets t WHERE t.owner=p.owner AND t.scope=p.scope AND t.month=? AND t.category=p.category)
 ORDER BY p.category`).bind(user,scope,source,month).all()
 const bytes=new TextEncoder().encode(JSON.stringify([user,scope,month,results.map(r=>[r.category,r.cents])]))
 const preview=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
 return {source,results,preview}
}
async function saveBudget(req,db,user){
 const url=new URL(req.url)
 if(req.headers.get('origin')!==url.origin||req.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')return reply({},403)
 const raw=await req.text()
 const data=new URLSearchParams(raw)
 const [month,scope,category,amount]=['month','scope','category','amount'].map(k=>data.get(k)?.trim()||'')
 if(!await compatiblePreview(db))return reply({error:'Budget schema unavailable.'},503)
 const back=()=>new Response(null,{status:303,headers:{...headers,location:'/live/budgets?month='+month+'&scope='+scope}})
 if(data.has('preview')){
  const token=data.get('preview')
  if(raw.length>512||data.size!==3||!validMonth(month)||!Object.hasOwn(scopes,scope)||!/^[a-f0-9]{64}$/.test(token))return reply({},400)
  if(!await db.prepare('SELECT 1 FROM accounts WHERE owner=? AND ownership=? LIMIT 1').bind(user,scope).first())return reply({},400)
  const {source,results,preview}=await previousTargets(db,user,month,scope)
  if(!results.length)return back()
  if(token!==preview)return new Response('Targets changed. Return to Budget and review the latest preview.',{status:409,headers})
  await db.prepare(`INSERT INTO budgets(owner,month,scope,category,cents)
   SELECT p.owner,?,p.scope,p.category,p.cents FROM budgets p
   JOIN json_each(?) j ON p.category=json_extract(j.value,'$.category') AND p.cents=json_extract(j.value,'$.cents')
   WHERE p.owner=? AND p.scope=? AND p.month=?
   ON CONFLICT(owner,month,scope,category) DO NOTHING`).bind(month,JSON.stringify(results),user,scope,source).run()
  return back()
 }
 if(raw.length>2048||data.size!==4||!validTarget(month,scope,category)||!/^\d{1,8}(?:\.\d{1,2})?$/.test(amount))return reply({error:'Check month, category and AUD amount.'},400)
 const [whole,part='']=amount.split('.')
 const cents=Number(whole)*100+Number(part.padEnd(2,'0'))
 if(!cents||!await db.prepare('SELECT 1 FROM accounts WHERE owner=? AND ownership=? LIMIT 1').bind(user,scope).first())return reply({error:'Choose an available account group and a positive amount.'},400)
 await writeTarget(db,user,month,scope,category,cents)
 return back()
}
function validTarget(month,scope,category){
 return validMonth(month)&&Object.hasOwn(scopes,scope)&&valid(str,category)&&!/[<>"]/.test(category)
}
function writeTarget(db,user,month,scope,category,cents,preview=null){
 return db.prepare(`INSERT INTO budgets(owner,month,scope,category,cents)
 SELECT ?1,?2,?3,?4,?5 WHERE ?6 IS NULL OR EXISTS (
 SELECT 1 FROM budget_preview WHERE owner=?1 AND month=?2 AND scope=?3 AND category=?4
 AND cents=?5 AND preview=?6 AND expires>unixepoch()
 AND EXISTS(SELECT 1 FROM accounts WHERE owner=?1 AND ownership=?3))
 ON CONFLICT(owner,month,scope,category) DO UPDATE SET cents=excluded.cents RETURNING cents`)
 .bind(user,month,scope,category,cents,preview).first()
}
async function budgetView(db,user,q,review,overview=false){
 const month=validMonth(q.get('month'))?q.get('month'):new Date(Date.now()+36000000).toISOString().slice(0,7)
 const {results:groups}=await db.prepare('SELECT DISTINCT ownership FROM accounts WHERE owner=? ORDER BY ownership').bind(user).all()
 if(!groups.length)return ''
 const scope=groups.find(g=>g.ownership===q.get('scope'))?.ownership||groups[0].ownership
 const {results:plans}=await db.prepare('SELECT category,cents FROM budgets WHERE owner=? AND month=? AND scope=? ORDER BY category').bind(user,month,scope).all()
 const {results:rows}=await db.prepare(`SELECT coalesce(nullif(trim(e.category),''),'Uncategorised') COLLATE NOCASE AS label,
 min(e.createdAt) AS first,max(e.createdAt) AS last,
 sum(CASE WHEN e.amount<0 AND e.transferAccountId IS NULL AND e.status='SETTLED' THEN -e.amount ELSE 0 END) AS spent,
 count(CASE WHEN e.amount<0 AND e.transferAccountId IS NULL AND e.status='SETTLED' THEN 1 END) AS purchases,
 sum(CASE WHEN e.amount<0 AND e.transferAccountId IS NULL AND e.status='HELD' THEN -e.amount ELSE 0 END) AS held,
 sum(CASE WHEN e.amount>0 AND e.transferAccountId IS NULL AND e.status='SETTLED' THEN e.amount ELSE 0 END) AS credits
 FROM entries e JOIN accounts a ON a.owner=e.owner AND a.id=e.accountId
 WHERE e.owner=? AND a.ownership=? AND strftime('%Y-%m',e.createdAt,'+10 hours')=? GROUP BY label ORDER BY spent DESC`).bind(user,scope,month).all()
 const coverage=rows.length?'Partial imports · '+local(rows.map(r=>r.first).sort()[0])+' – '+local(rows.map(r=>r.last).sort().at(-1)):'No imported activity this month'
 const field=(name,value)=>'<input type=hidden name="'+name+'" value="'+esc(value).replaceAll('"','&quot;')+'">'
 const editor=(p,label=p?.category)=>'<details><summary>'+(p?'Edit target':label?'Set target':'+ Add category')+'</summary><form method=post autocomplete=off action="/live/budgets">'+field('month',month)+field('scope',scope)+(label?field('category',label):'<label>Category<input required maxlength=96 name=category list=categories></label>')+'<label>Monthly target · AUD<input required inputmode=decimal name=amount type=number min=0.01 max=99999999.99 step=0.01 value="'+(p?(p.cents/100).toFixed(2):'')+'"></label><button>Save · '+scopes[scope]+' · '+month+'</button></form></details>'
 let html='<section class=limits><form><input type=month required aria-label="Month" name=month value="'+month+'"><select aria-label="Account group" name=scope>'+groups.map(g=>'<option value="'+g.ownership+'" '+(scope===g.ownership?'selected':'')+'>'+scopes[g.ownership]+'</option>').join('')+'</select><button>View</button></form>'
 if(review){
  html+='<small>'+coverage+' · Brisbane</small></section>'
  if(!rows.length)return html
  const total=k=>cash(rows.reduce((n,r)=>n+r[k],0))
  const {results:top}=await db.prepare(`SELECT e.description AS label,sum(-e.amount) AS spent
   FROM entries e JOIN accounts a ON a.owner=e.owner AND a.id=e.accountId
   WHERE e.owner=? AND a.ownership=? AND strftime('%Y-%m',e.createdAt,'+10 hours')=?
   AND e.status='SETTLED' AND e.amount<0 AND e.transferAccountId IS NULL
   GROUP BY e.description COLLATE NOCASE ORDER BY spent DESC,label LIMIT 5`).bind(user,scope,month).all()
  const list=(heading,items)=>items.length?'<h2>'+heading+'</h2><section>'+items.map(r=>'<div class="split pot"><span>'+esc(r.label)+'</span><b>'+esc(r.value??cash(r.spent))+'</b></div>').join('')+'</section>':''
  const variance=plans.map(p=>{
   const diff=p.cents-(rows.find(r=>r.label.toLowerCase()===p.category.toLowerCase())?.spent||0)
   return {diff,category:p.category,label:p.category+' · '+cash(p.cents)+' limit',value:diff===0?'At limit':cash(Math.abs(diff))+(diff<0?' over':' left')}
  })
  return html+'<article><small>Settled outflow · AUD</small><strong>'+total('spent')+'</strong><div>Pending debits · '+total('held')+'</div><div>Settled credits · '+total('credits')+'</div></article><small>Linked transfers excluded. Credits may include refunds.</small>'+
   await reviewIdeas(db,user,scope,month,rows,variance)+list('Spending by category',rows.filter(r=>r.spent))+list('Monthly limits',variance)+list('Top descriptions',top)
 }
 const spend=rows.filter(r=>r.spent||r.held)
 const match=(a,b)=>a.toLowerCase()===b.toLowerCase()
 const items=spend.map(r=>({...r,plan:plans.find(p=>match(p.category,r.label))}))
 for(const plan of plans)if(!items.some(r=>r.plan===plan))items.push({label:plan.category,spent:0,held:0,plan})
 const total=items.reduce((n,r)=>n+r.spent,0)
 const held=items.reduce((n,r)=>n+r.held,0)
 const limit=plans.reduce((n,p)=>n+p.cents,0)
 const used=items.reduce((n,r)=>n+(r.plan?r.spent:0),0)
 const left=n=>n===0?'At limit':cash(Math.abs(n))+(n<0?' over':' left')
 const bar=(n,max)=>'<progress aria-label="Limit used" max="'+max+'" value="'+Math.min(n,max)+'"></progress>'
 const target='/live/budgets?month='+month+'&amp;scope='+scope

 html+='<div class=monthTotal><details><summary aria-label="About monthly spending">ⓘ</summary><p>'+coverage+' · Brisbane. Settled AUD debits only. Transfers, credits and pending charges are excluded. Remaining amounts cover categories with limits.</p></details>'
 html+=rows.length?'<small>Spent · <span>Partial imports</span></small><strong>'+cash(total)+'</strong>':'<b>No imported activity this month</b>'
 if(held)html+='<small>'+cash(held)+' pending</small>'
 if(limit&&rows.length)html+='<div class=split><b>'+left(limit-used)+'</b><span>'+cash(used)+' of '+cash(limit)+'</span></div>'+bar(used,limit)+(total>used?'<small>'+cash(total-used)+' without limits</small>':'')
 else if(limit)html+='<small>'+cash(limit)+' planned</small>'
 else html+='<small>No limits set</small>'
 html+='</div>'
 if(overview)html+='<a class=budgetLink href="'+target+'">'+(limit?'View budget':'Set a budget')+' →</a>'
 else{
  html+='<datalist id=categories>'+spend.map(r=>'<option>'+esc(r.label)+'</option>').join('')+'</datalist>'+editor(null)
  const {source,results,preview}=await previousTargets(db,user,month,scope)
  if(results.length)html+='<details class=copy><summary>Copy last month ('+results.length+')</summary><small>'+source+' → '+month+' · '+scopes[scope]+' · Unset only</small>'+
   results.map(r=>'<div class="split pot"><span>'+esc(r.category)+'</span><b>'+cash(r.cents)+'</b></div>').join('')+
   '<form method=post action="/live/budgets">'+field('month',month)+field('scope',scope)+field('preview',preview)+'<button>Apply '+results.length+(results.length===1?' target':' targets')+'</button></form></details>'
 }
 if(items.length)html+='<h2>'+(overview&&items.length>4?'Top categories':'Categories')+'</h2>'
 else if(rows.length)html+='<small>No imported expenses</small>'
 for(const r of overview?items.slice(0,4):items){
  const p=r.plan
  html+='<div class=pot><div class=split><b>'+esc(r.label)+'</b><b>'+(rows.length?cash(r.spent):'—')+'</b></div>'
  if(p)html+=(rows.length?bar(r.spent,p.cents)+'<small>'+left(p.cents-r.spent):'<small>Awaiting activity')+(r.held?' · '+cash(r.held)+' pending':'')+' · '+cash(p.cents)+' limit</small>'
  else html+='<small>No limit'+(r.held?' · '+cash(r.held)+' pending':'')+'</small>'
  if(!overview)html+=editor(p,r.label)
  html+='</div>'
 }
 return html+'</section>'
}

async function upcomingView(db,user,q){
 const {results:accounts}=await db.prepare(`SELECT a.id,a.name,a.ownership,a.type,u.asOf FROM accounts a
 LEFT JOIN upcoming_snapshots u ON a.owner=u.owner AND a.id=u.accountId
 WHERE a.owner=? ORDER BY a.name,a.id`).bind(user).all()
 const choices=accounts.filter(a=>['TRANSACTIONAL','HOME_LOAN'].includes(a.type))
 if(!choices.length)return '<section class=empty>Upcoming unavailable until a spending or home loan account is imported.</section>'
 const selected=(q.has('view')&&choices[Number(q.get('view'))])||choices.find(a=>a.asOf)||choices[0]
 let html='<section class=limits><form><select aria-label="Account" name=view>'+choices.map((a,n)=>'<option value="'+n+'" '+(selected===a?'selected':'')+'>'+scopes[a.ownership]+' · '+esc(a.name)+'</option>').join('')+'</select><button>View</button></form></section>'
 if(!selected.asOf)return html+'<section class=empty>Upcoming unavailable for this account. Awaiting import.</section>'
 const saved=await db.prepare('SELECT payload FROM upcoming_snapshots WHERE owner=? AND accountId=?').bind(user,selected.id).first()
 const {payCycle:c,totals:t,occurrences,asOf}=JSON.parse(saved.payload)
 const day=d=>local(d+'T00:00:00Z')
 html+='<article><small>Reserved from Spendable · AUD</small><strong>'+(t.reservedFromSpendable===null?'Unavailable':cash(t.reservedFromSpendable))+'</strong><div>'+stamp(asOf)+' AEST</div></article>'
 if(!occurrences.length)html+='<p>No upcoming items in this snapshot.</p>'
 const pretty=s=>s[0]+s.slice(1).toLowerCase().replaceAll('_',' ')
 for(const [key,title,total] of [['BEFORE_NEXT_PAY',c.payDayConfigured?'Before next pay':'This cycle',t.beforeNextPay],['NEXT_PAY',c.payDayConfigured?'Next pay':'Next cycle',t.nextPay],['LATER','Later',t.later]]){
  const range=key==='NEXT_PAY'?day(c.nextCycleStartsOn)+' – '+day(c.nextCycleEndsOn):key==='LATER'?'After '+day(c.nextCycleEndsOn):'Through '+day(c.currentCycleEndsOn)
  html+='<section class=limits><h2 class=split><span>'+title+'</span><span>'+cash(total)+'</span></h2><small>'+range+' · Up total</small>'
  for(const i of occurrences.filter(i=>i.section===key)){
   const source=accounts.find(a=>a.id===i.accountId)
   const when=i.dueAt?stamp(i.dueAt)+' AEST':i.dueOn?day(i.dueOn):'Date unavailable'
   const from=i.accountId&&i.accountId!==selected.id?' · '+esc(source?.name||'Other account'):''
   html+='<div class=pot><div class=split><b>'+esc(i.title)+'</b><b>'+(i.amountIsEstimate?'Est. ':'')+(i.amount>0?'+':'')+cash(i.amount)+'</b></div><small>'+pretty(i.status)+' · '+when+from+'</small><small>'+pretty(i.type)+' · '+esc(i.frequency)+(i.includedInSpendableBalance?' · In Spendable':'')+'</small></div>'
  }
  html+='</section>'
 }
 return html+'<small>Up totals include unpaid debits and incoming home loan repayments. Account views can overlap.</small>'
}

async function groceryView(db,user,q){
 const scope=q.get('scope')==='shared'?'shared':'personal'
 const {results:items}=await db.prepare('SELECT * FROM groceries WHERE owner=? AND scope=? ORDER BY done,name COLLATE NOCASE,id').bind(user,scope).all()
 const open=items.filter(i=>!i.done)
 const cost=i=>Math.round(i.quantity*i.price/1000)
 const attr=x=>esc(x).replaceAll('"','&quot;')
 const form=(key,action)=>'<form method=post autocomplete=off action="/live/groceries"><input type=hidden name=scope value="'+scope+'"><input type=hidden name=id value="'+attr(key)+'"><input type=hidden name=action value="'+action+'">'
 const field=(label,k,v,opts='maxlength=96')=>'<label>'+label+'<input name='+k+' value="'+attr(v??'')+'" '+opts+'></label>'
 const editor=i=>'<details><summary>'+(i?'Edit item':'+ Add item')+'</summary>'+form(i?.id??crypto.randomUUID(),i?'edit':'add')+
  field('Item','name',i?.name,'required maxlength=96')+field('Quantity','quantity',i?i.quantity/1000:1,'type=number required min=0.001 step=0.001 max=999.999')+
  field('Unit or pack','unit',i?.unit??'each','required maxlength=16')+
  field('Estimated AUD per unit','price',i?.price!=null?(i.price/100).toFixed(2):'','type=number min=0 step=0.01 max=99999.99')+
  '<details><summary>Store, source &amp; date</summary>'+field('Store','store',i?.store)+field('Source label','source',i?.source)+field('Price date','pricedOn',i?.pricedOn,'type=date')+'</details><button>'+(i?'Save changes':'Add item')+'</button></form>'+
  (i?'<details><summary>Remove item</summary>'+form(i.id,'remove')+'<button>Confirm removal</button></form></details>':'')+'</details>'
 let html='<style>.shop form>details{width:100%}.shop input{display:block;width:100%}.shop .tick{display:inline-flex;margin:0}.shop .tick button{padding:0 12px}.shop small{overflow-wrap:anywhere}.shop .choice{padding:10px;border-radius:10px}.shop [aria-current=page]{background:#ccefe1}</style><section class="limits shop"><div class=split>'+
 ['personal','shared'].map(k=>'<a class=choice href="?scope='+k+'" aria-current="'+(scope===k?'page':'false')+'">'+(k==='personal'?'Personal':'Shared')+'</a>').join('')+'</div><small>Private planning lists · Only you have access</small><a href="/live/meals?scope='+scope+'">Meals &amp; pantry →</a>'+editor(null)+'</section>'
 if(!items.length)return html+'<section class=empty>This list is empty.</section>'
 html+='<article><small>Estimated subtotal · Still to buy</small><strong>'+cash(open.reduce((n,i)=>n+cost(i),0))+'</strong><div>'+open.length+' remaining · '+open.filter(i=>i.price===null).length+' unpriced</div></article>'
 for(const done of [0,1]){
  const rows=items.filter(i=>i.done===done)
  if(!rows.length)continue
  html+='<h2>'+(done?'Checked off':'To buy')+'</h2><section class="limits shop">'+rows.map(i=>{
   const meta=[i.generated?'Meal plan':'',i.quantity/1000+' '+i.unit,i.price===null?'':cash(i.price)+' per '+i.unit,i.store,i.source,i.pricedOn].filter(Boolean).map(esc).join(' · ')
   return '<div class=pot><div class=split><b>'+esc(i.name)+'</b><b>'+(i.price===null?'Unpriced':cash(cost(i)))+'</b></div><small>'+meta+'</small><div class=split>'+form(i.id,done?'restore':'check').replace('<form ','<form class=tick ')+'<button aria-label="'+(done?'Restore ':'Check off ')+attr(i.name)+'">'+(done?'Restore':'Check off')+'</button></form>'+editor(i)+'</div></div>'
  }).join('')+'</section>'
 }
 return html
}

async function mealPage(db,user,q){
 const scope=q.get('scope')==='shared'?'shared':'personal'
 const {meals,stock,missing,mixed}=await mealPlan(db,user,scope)
 const form=(action,key='')=>'<form method=post autocomplete=off action="/live/meals"><input type=hidden name=scope value="'+scope+'"><input type=hidden name=action value="'+action+'"><input type=hidden name=id value="'+key+'">'
 const fields='<fieldset><input aria-label="Ingredient" name=food maxlength=96 placeholder="Ingredient"><input aria-label="Quantity" name=qty type=number min=0 max=999.999 step=0.001 placeholder="Qty"><input aria-label="Unit" name=unit maxlength=16 placeholder="Unit"></fieldset>'
 const row=i=>'<div class="split pot"><b>'+esc(i.name)+'</b><span>'+i.quantity/1000+' '+esc(i.unit)+'</span></div>'
 let html='<style>.plan fieldset{display:grid;grid-template-columns:2fr 1fr 1fr;gap:4px;width:100%;min-width:0;border:none;padding:0;margin:0}.plan input{width:100%;padding:8px}.plan small{overflow-wrap:anywhere}.plan form>details{width:100%}</style><section class="limits plan"><div class=split><b>'+(scope==='shared'?'Shared':'Personal')+' plan</b><a href="?scope='+(scope==='shared'?'personal':'shared')+'">Switch list</a></div><a href="/live/groceries?scope='+scope+'">View groceries →</a></section>'
 html+='<section class="limits plan"><details><summary>+ Plan a meal</summary>'+form('meal',crypto.randomUUID())+'<label>Meal<input required name=name maxlength=96></label><label>Date<input required type=date name=day></label><label>Servings<input name=servings type=number required min=1 max=99 value=1></label><small>Ingredients per serving</small>'+fields+'<button type=button onclick="this.before(this.form.querySelector(\'fieldset\').cloneNode(true));this.previousElementSibling.querySelectorAll(\'input\').forEach(i=>i.value=\'\');if(this.form.querySelectorAll(\'fieldset\').length>=24)this.disabled=true">+ Ingredient</button><button>Save meal</button></form></details>'
 for(const m of meals)html+='<div class=pot><b>'+esc(m.name)+'</b><small>'+m.day+' · '+m.servings+' servings · '+(m.selected?'Selected':'Excluded')+'</small><small>'+m.ingredients.map(i=>esc(i.name)+' × '+i.quantity*m.servings/1000+' '+esc(i.unit)).join(' · ')+'</small>'+form(m.selected?'exclude':'include',m.id)+'<button>'+(m.selected?'Exclude':'Include')+'</button></form><details><summary>Remove meal</summary>'+form('remove',m.id)+'<button>Confirm removal</button></form></details></div>'
 html+='</section><section class="limits plan"><details><summary>Pantry · '+stock.length+'</summary>'+stock.map(row).join('')+'<small>Set total stock by ingredient and unit. Zero removes it.</small>'+form('stock')+fields+'<button>Set stock</button></form></details></section>'
 return html+'<section class="limits plan"><h2>Needed for selected meals</h2><small>Subtracts pantry, manual list items and checked purchases. Record each quantity once.</small>'+mixed.map(([n,u])=>'<p>'+esc(n)+' · '+esc([...u].join(' / '))+' · No unit conversion</p>').join('')+(missing.length?missing.map(row).join(''):'<p>No additional items needed.</p>')+form('sync')+'<button>Update grocery list</button></form><small>Replaces unchecked meal items only. Edited items become manual.</small></section>'
}

const flowKinds={income:'Expected income',regular:'Regular expense',irregular:'Irregular expense',saving:'Savings contribution'}
async function forecastPage(db,user,q){
 const month=validMonth(q.get('month'))?q.get('month'):new Date(Date.now()+36000000).toISOString().slice(0,7)
 const scope=q.get('scope')==='shared'?'shared':'personal'
 const plan=scope==='personal'?'Personal':'Shared'
 const {results:rows}=await db.prepare('SELECT id,label,kind,cents FROM forecast_entries WHERE owner=? AND scope=? AND month=? ORDER BY label COLLATE NOCASE,id').bind(user,scope,month).all()
 const total=kind=>rows.reduce((n,r)=>n+(r.kind===kind?r.cents:0),0)
 const inflow=total('income'),expenses=total('regular')+total('irregular'),saving=total('saving')
 const outflow=expenses+saving,net=inflow-outflow
 const form=(action,key)=>'<form action="/live/forecast" method=post autocomplete=off><input type=hidden name=action value="'+action+'"><input type=hidden name=id value="'+key+'"><input type=hidden name=scope value="'+scope+'"><input type=hidden name=month value="'+month+'">'
 const editor=r=>'<details><summary>'+(r?'Edit':'+ Add entry')+'</summary>'+form(r?'edit':'add',r?.id??crypto.randomUUID())+
  '<label>Type<select required name=kind><option value="">Choose type</option>'+Object.entries(flowKinds).map(([k,title])=>'<option value="'+k+'" '+(r?.kind===k?'selected':'')+'>'+title+'</option>').join('')+'</select></label>'+
  '<label>Label<input name=label required maxlength=96 value="'+esc(r?.label??'').replaceAll('"','&quot;')+'"></label>'+
  '<label>Monthly amount · AUD<input required name=amount type=number inputmode=decimal min=0.01 max=99999999.99 step=0.01 value="'+(r?(r.cents/100).toFixed(2):'')+'"></label>'+
  '<button>Save · '+plan+' · '+month+'</button></form>'+
  (r?'<details><summary>Remove entry</summary>'+form('remove',r.id)+'<button>Confirm removal</button></form></details>':'')+'</details>'
 let html='<style>.flow label :is(input,select){width:100%;display:block}.flow .pot{overflow-wrap:anywhere}.flow summary{min-height:44px}</style>'+
  '<section class="limits flow"><form><input aria-label="Month" name=month type=month required value="'+month+'"><select aria-label="Planning scope" name=scope><option value=personal>Personal</option><option value=shared '+(scope==='shared'?'selected':'')+'>Shared</option></select><button>View</button></form>'+
  '<small>Private forecast · '+plan+' · '+month+'</small>'+editor(null)+'</section>'
 if(rows.length)html+='<article><small>Forecast net after savings · AUD</small><strong>'+cash(net)+'</strong><div class=split><span>Inflow '+cash(inflow)+'</span><span>Outflow '+cash(outflow)+'</span></div><div>Expenses '+cash(expenses)+' · Savings '+cash(saving)+'</div></article>'
 else html+='<section class=empty>No entries for this month. Add expected income, expenses or savings.</section>'
 html+='<small>Manual estimates for this month only. Outflow includes savings. No automatic repeats, bank activity, budgets or upcoming payments.</small>'
 for(const [kind,title] of Object.entries(flowKinds)){
  const group=rows.filter(r=>r.kind===kind)
  if(group.length)html+='<h2 class=split><span>'+title+'</span><span>'+cash(total(kind))+'</span></h2><section class="limits flow">'+group.map(r=>'<div class=pot><div class=split><span>'+esc(r.label)+'</span><b>'+cash(r.cents)+'</b></div>'+editor(r)+'</div>').join('')+'</section>'
 }
 return html
}

async function reviewIdeas(db,user,scope,month,rows,variance){
 const spent=rows.reduce((n,r)=>n+r.spent,0)
 if(!spent)return ''
 const ideas=[]
 const over=variance.filter(v=>v.diff<0).sort((a,b)=>a.diff-b.diff)[0]
 if(over)ideas.push([over.category+' · '+cash(-over.diff)+' over limit','Check the largest purchases for one-off costs before adjusting your limit.'])
 const flexible=new Set(['restaurants-and-cafes','restaurants-and-cafés','takeaway','takeaway-food','eating-out','entertainment','games-and-software','hobbies','bars-and-pubs'])
 const large=rows.find(r=>r.purchases>=2&&r.spent*5>=spent&&flexible.has(r.label.toLowerCase().replace(/[ _]+/g,'-'))&&r.label.toLowerCase()!==over?.category.toLowerCase())
 if(large)ideas.push([large.label+' · '+cash(large.spent),large.purchases+' purchases made up '+Math.round(100*large.spent/spent)+'% of imported outflow. Consider a weekly cap if you want to cut back.'])
 const repeated=await db.prepare(`WITH charges AS (
  SELECT e.accountId,trim(e.description) AS merchant,-e.amount AS price,
   date(e.createdAt,'+10 hours') AS day
  FROM entries e JOIN accounts a ON a.id=e.accountId AND a.owner=e.owner
  WHERE e.owner=? AND a.ownership=? AND e.status='SETTLED' AND e.amount<0
   AND e.transferAccountId IS NULL AND lower(trim(e.category)) IN ('subscriptions','subscription','tv-and-music','streaming')
   AND date(e.createdAt,'+10 hours')>=date(?||'-01','-1 month')
   AND date(e.createdAt,'+10 hours')<date(?||'-01','+1 month')
 )
 SELECT c.merchant,c.price,c.day,p.day AS prior FROM charges c JOIN charges p
 ON c.accountId=p.accountId AND c.merchant=p.merchant COLLATE NOCASE AND c.price=p.price
 WHERE substr(c.day,1,7)=? AND substr(p.day,1,7)=strftime('%Y-%m',?||'-01','-1 month')
 AND julianday(c.day)-julianday(p.day) BETWEEN 25 AND 35
 ORDER BY c.price DESC,c.day DESC LIMIT 1`).bind(user,scope,month,month,month,month).first()
 if(repeated)ideas.push(['Possible subscription · '+repeated.merchant,cash(repeated.price)+' on '+local(repeated.prior+'T00:00:00Z')+' and '+local(repeated.day+'T00:00:00Z')+'. Check whether the plan still suits your usage.'])
 if(!ideas.length)return ''
 return '<h2>Where to review spending</h2><section class=limits><small>Partial imports · Review prompts only</small>'+ideas.map(([title,body])=>'<div class=pot style="overflow-wrap:anywhere"><b>'+esc(title)+'</b><small>'+esc(body)+'</small></div>').join('')+'</section>'
}
