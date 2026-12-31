import {test} from 'node:test'
import assert from 'node:assert/strict'
import {householdMonth} from './household.mjs'
const asOf='2026-05-02T00:00:00Z', createdAt='2026-03-31T14:00:00Z'
const accounts=['INDIVIDUAL','JOINT'].map((ownership,i)=>({id:String(i),ownership,asOf}))
const parent='good-life', leaf='restaurants-and-cafes'
const catalogue=new Map([parent,leaf,'takeaway'].map(id=>[id,{id,parent:id===parent?null:parent}]))
const debit={id:'a',accountId:'0',amount:-6000,categoryId:leaf,currency:'AUD',status:'SETTLED',asOf,createdAt}
const credit={...debit,id:'c',accountId:'1',amount:2000,isCategorizable:true}
const link=['c',{kind:'verified-external-offset',expenseId:'a'}]
function read(entries,decisions=[],targets=[]){
 return householdMonth({accounts,entries,month:'2026-04',catalogue,decisions:new Map(decisions),targets:new Map(targets)})
}
test('parent only and pooled sibling',()=>{
 const p=[[parent,10000]]
 assert.equal(read([debit],[],p).limits.get(parent).remaining,4000)
 const sibling={...debit,id:'b',accountId:'1',categoryId:'takeaway',amount:-101}
 assert.equal(read([sibling,debit],[],p).limits.get(parent).remaining,3899)
 const r=read([debit,sibling],[],[...p,[leaf,4000]])
 assert.equal(r.limits.get(parent).remaining,null)
 assert.equal(r.limits.get(leaf).remaining,-2000)
 assert.equal(r.totals.net,6101)
})
test('unlinked credit, verified cross-account offset, cap and replay',()=>{
 assert.equal(read([debit,credit]).totals.net,6000)
 const r=read([credit,debit,credit],[link])
 assert.equal(r.totals.net,4000)
 assert.equal(r.categories.get(leaf).offsets,2000)
 assert.equal(read([debit,{...credit,amount:8000}],[link]).review[0].amount,2000)
})
test('Brisbane midnight and cross-period review',()=>{
 const prev={...debit,createdAt:'2026-03-31T13:59:59Z'}
 const r=read([prev,credit],[link])
 assert.equal(r.review.length,1)
 assert.equal(r.totals.gross,0)
 assert.equal(read([debit,{...credit,createdAt:'2026-04-30T14:00:00Z'}],[link]).totals.net,6000)
})
test('paired transfers, verified allocation, income, held and unknown',()=>{
 const out={...debit,transferAccountId:'1'}
 const r=read([out,{...credit,amount:6000,transferAccountId:'0'},
  {...out,id:'s'}, {...credit,id:'i'}, {...debit,id:'h',status:'HELD'},
  {...debit,id:'u',categoryId:null}], [['s',{kind:'savings'}],['i',{kind:'external-income'}]])
 assert.deepEqual(r.totals,{gross:6000,offsets:0,net:6000,held:6000,income:2000,internalOut:6000,savingsOut:6000})
 assert.equal(r.review[0].id,'u')
 assert.equal(r.sources.get('1').coverage,'partial')
})
test('settlement and historical edits independent of replay order',()=>{
 const held={...debit,status:'HELD'}
 const edit={...debit,asOf:'2026-05-03T00:00:00Z',categoryId:'takeaway',tags:['sample']}
 assert.deepEqual(read([edit,held,debit]),read([held,debit,edit]))
 assert.equal(read([edit,held,debit]).categories.get('takeaway').net,6000)
 assert.throws(()=>read([{...debit,amount:-0.5}]))
 assert.throws(()=>read([{...debit,accountId:'outside'}]))
})
test('reordered fields replay, conflicting identities and snapshots',()=>{
 const replay=Object.fromEntries(Object.entries(debit).reverse())
 assert.equal(read([debit,replay]).totals.gross,6000)
 assert.throws(()=>read([debit,{...debit,accountId:'1'}]),/identity/)
 assert.throws(()=>read([debit,{...debit,amount:-1}]),/observation/)
})
test('unknown or self transfers cannot offset, empty transfer ID fails closed',()=>{
 for(const transferAccountId of ['outside','1','']){
  const r=read([debit,{...credit,transferAccountId}],[link])
  assert.equal(r.totals.offsets,0)
  assert.equal(r.review[0].reason,'unverified transfer')
 }
})
test('missing expense, partial accounts and unknown household coverage',()=>{
 const r=read([credit],[link])
 assert.equal(r.totals.income,0)
 assert.equal(r.review[0].id,'c')
 assert.equal(r.householdCoverage,'unknown')
 assert.equal(r.sources.get('0').first,null)
 assert.equal(r.sources.get('1').first,createdAt)
 assert.equal(r.sources.get('1').last,createdAt)
 assert.equal(r.sources.get('1').asOf,asOf)
 assert.equal(r.sources.get('1').coverage,'partial')
})
