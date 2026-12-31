// PN-01 shadow calculation only. Caller supplies one authorized owner's Up
// observations (normalized UTC), canonical catalogue and trusted decisions by
// transaction ID. Decisions are never inferred from labels or client input.
const cents = n => {
  if (!Number.isSafeInteger(n)) throw Error('Invalid AUD cents')
  return n
}
function utc(value) {
  const ms = Date.parse(value)
  if (!Number.isFinite(ms) || !value.endsWith('Z')) throw Error('Expected UTC')
  return ms
}
const period = value => new Date(utc(value)+36000000).toISOString().slice(0,7)
const order = (a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0

export function householdMonth({month, accounts, entries, catalogue,
  decisions = new Map(), targets = new Map()}) {
  if (!/^\d{4}-(0[1-9]|1[012])$/.test(month)) throw Error('Invalid month')
  const sources = new Map(), latest = new Map()
  for (const a of [...accounts].sort(order)) {
    if (!a.id || sources.has(a.id)) throw Error('Invalid account')
    utc(a.asOf)
    sources.set(a.id,{id:a.id, ownership:a.ownership, asOf:a.asOf,
      first:null,last:null,coverage:'partial'})
  }
  for (const e of entries) {
    if (!e.id || !sources.has(e.accountId) || e.currency !== 'AUD' ||
        !['HELD','SETTLED'].includes(e.status) || e.estimate) throw Error('Invalid observation')
    cents(e.amount)
    utc(e.createdAt)
    const old = latest.get(e.id)
    const delta = utc(e.asOf) - (old ? utc(old.asOf) : 0)
    if (old && old.accountId !== e.accountId) throw Error('Conflicting Up identity')
    if (old && old.status === e.status && !delta &&
        JSON.stringify(old,Object.keys(old).sort())!==JSON.stringify(e,Object.keys(e).sort())) throw Error('Conflicting observation')
    if (!old || (old.status === e.status ? delta>0 : e.status==='SETTLED'))
      latest.set(e.id,e)
  }
  const totals = {gross:0,offsets:0,net:0,held:0,income:0,internalOut:0,savingsOut:0}
  const categories = new Map(), expenses = new Map(), credits = [], review = [], rows = []
  const flag = (e,reason,amount=e.amount) => review.push({id:e.id,reason,amount})
  for (const e of [...latest.values()].sort(order)) {
    if (period(e.createdAt)!==month) continue
    const s = sources.get(e.accountId)
    if (!s.first || utc(e.createdAt)<utc(s.first)) s.first=e.createdAt
    if (!s.last || utc(e.createdAt)>utc(s.last)) s.last=e.createdAt
    const d=decisions.get(e.id)
    rows.push(e)
    if (e.transferAccountId != null) {
      if (!sources.has(e.transferAccountId) || e.transferAccountId===e.accountId)
        flag(e,'unverified transfer')
      else if (e.status==='SETTLED' && e.amount<0) {
        const field=d?.kind==='savings'?'savingsOut':'internalOut'
        totals[field]=cents(totals[field]-e.amount)
      }
      continue
    }
    if (e.status==='HELD') {
      if (e.amount<0) totals.held=cents(totals.held-e.amount)
      else flag(e,'pending credit')
      continue
    }
    if (e.amount>0) {
      if (d?.kind==='external-income') totals.income=cents(totals.income+e.amount)
      else credits.push(e)
      continue
    }
    const leaf=e.isCategorizable===false || e.isCategorizable===0 ? null : catalogue.get(e.categoryId)
    const key=leaf?.parent ? leaf.id : null
    if (!key) flag(e,'unallocated')
    if (!categories.has(key)) categories.set(key,{id:key,gross:0,offsets:0,net:0})
    const bucket=categories.get(key)
    bucket.gross=cents(bucket.gross-e.amount)
    expenses.set(e.id,{bucket,left:-e.amount})
  }
  for (const e of credits) {
    const d=decisions.get(e.id)
    const expense=d?.kind==='verified-external-offset' && expenses.get(d.expenseId)
    if (!expense) { flag(e,'unmatched or outside period'); continue }
    const applied=Math.min(expense.left,e.amount)
    expense.left-=applied
    expense.bucket.offsets+=applied
    if (applied<e.amount) flag(e,'excess credit',e.amount-applied)
  }
  const excluded=new Set(), limits=new Map()
  for (const [id,limit] of targets) {
    if (!catalogue.has(id) || cents(limit)<=0) throw Error('Invalid target')
    const parent=catalogue.get(id).parent
    if (parent && targets.has(parent)) excluded.add(parent)
    limits.set(id,{id,limit,spent:0})
  }
  for (const b of categories.values()) {
    b.net=b.gross-b.offsets
    for (const field of ['gross','offsets','net']) totals[field]=cents(totals[field]+b[field])
    const id=targets.has(b.id)?b.id:catalogue.get(b.id)?.parent
    if (limits.has(id) && !excluded.has(id)) limits.get(id).spent+=b.net
  }
  for (const limit of limits.values()) {
    limit.excluded=excluded.has(limit.id)
    limit.remaining=limit.excluded?null:limit.limit-limit.spent
  }
  return {month,totals,rows,review,categories,limits,sources,householdCoverage:'unknown'}
}
