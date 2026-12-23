import {readFileSync as read,writeFileSync as write,mkdirSync as mkdir} from 'node:fs'
mkdir('dist/server',{recursive:true})
write('dist/server/index.js',read('icons.mjs','utf8')+'\n'+read('live.mjs','utf8')+'\n'+read('worker.mjs','utf8'))
import {cpSync} from 'node:fs'
const {project_id}=JSON.parse(read('.openai/hosting.json','utf8'))
mkdir('dist/.openai',{recursive:true})
write('dist/.openai/hosting.json',JSON.stringify({project_id,d1:'DB',capabilities:['mcp']},null,2))
cpSync('drizzle','dist/drizzle',{recursive:true})
