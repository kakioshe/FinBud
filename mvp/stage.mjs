import {readFileSync as read,writeFileSync as write,mkdirSync as mkdir} from 'node:fs'
mkdir('dist/server',{recursive:true})
// Derive expected sqlite_schema definitions from the same packaged DDL.
const definitions=read('drizzle/0007_budget_preview.sql','utf8').split('--> statement-breakpoint').map(statement=>{
 const sql=statement.trim().replace(/^CREATE (TABLE|TRIGGER) IF NOT EXISTS /,'CREATE $1 ').replace(/;$/,'')
 if(!/^CREATE (TABLE|TRIGGER) /.test(sql))throw Error('Expected preview DDL')
 return sql
})
write('dist/server/index.js','const previewDDL='+JSON.stringify(definitions)+'\n'+read('icons.mjs','utf8')+'\n'+read('live.mjs','utf8')+'\n'+read('worker.mjs','utf8'))
import {cpSync} from 'node:fs'
const {project_id}=JSON.parse(read('.openai/hosting.json','utf8'))
mkdir('dist/.openai',{recursive:true})
write('dist/.openai/hosting.json',JSON.stringify({project_id,d1:'DB',capabilities:['mcp']},null,2))
cpSync('drizzle','dist/drizzle',{recursive:true})
