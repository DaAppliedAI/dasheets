// The web editor, intake service, CLI and release reader use the same submission format.
export const kinds={
 program:['Research programme','A line of inquiry that can bring several investigations together.',{question:'Enduring question',scope:'Boundaries and exclusions',steward:'Steward and decision rights'}],
 report:['Field report','One occurrence in a particular setting.',{expected:'What you expected',observed:'What happened',setting:'Setting and relevant conditions'}],
 log:['Research log','A dated step in a line of work, including a failed attempt.',{occurred:'Date of work',action:'What you tried',outcome:'What happened',next:'Next check or decision'}],
 investigation:['Investigation','An open question with competing explanations.',{question:'Question',alternatives:'Explanations to distinguish',next:'What would change your mind?'}],
 concept:['Concept','A reusable definition that helps distinguish cases.',{definition:'Definition',example:'An example',boundary:'A counterexample or boundary',source:'Origin or prior usage'}],
 study:['Study','A planned comparison or an account of a completed test.',{question:'Research question',method:'Conditions and comparator',measure:'Measure and denominator',limits:'Limitations or uncertainty'}],
 capability:['Capability','A task that a person or system can perform across tools.',{actor:'Who performs the task',input:'Inputs and conditions',output:'Observable outcome',check:'Acceptance test',limits:'When it fails'}],
 artifact:['Artifact','A versioned object such as software, a dataset or a test fixture.',{version:'Released version',source:'Public source or release URL',licence:'Licence or reuse terms',capabilities:'Capability IDs',use:'How to use it',limits:'Requirements and limitations'}],
 preview:['Research preview','A public demonstration of one version of an artifact.',{artifact:'Artifact ID',version:'Demonstrated version',capabilities:'Capability IDs',audience:'Who it helps',task:'A task to try',result:'Expected result',limits:'What this cannot show',source:'Exact public release URL',wide:'Landscape poster URL',portrait:'Portrait poster URL',alt:'Accessible description of the visual',rights:'Poster credit, source and permission'}],
 publication:['Publication','A citable account of a method, argument or result.',{version:'Edition',source:'Exact text or release URL',evidence:'Supporting evidence or argument',limits:'Limitations',review:'Review status',licence:'Access and reuse terms'}]
}
export const base={id:'Stable ID',title:'Title',summary:'One-sentence description',credit:'Public credit or pseudonym',revision:'Revision number'}
export const optional={programmes:'Programme IDs',links:'Related record IDs',occurred:'Date of work',evidence:'Evidence and conditions',repository:'GitHub repository URL',commit:'Full Git commit',path:'Path in the repository',doi:'DOI of this edition',published:'Release date',change:'What changed and why',prior:'Previous revision URL',anchor:'Section or item to cite',permalink:'Permanent link to this revision',archived:'Archive deposit date',archive:'Archive record URL',timestamp:'Independent timestamp proof URL'}
export const idPattern=/^[a-z][a-z0-9-]{1,62}$/
export const many=['capabilities','programmes','links']
export const fields=k=>({...base,...kinds[k][2],...optional})
export function create(kind,id=''){
 if(!Object.hasOwn(kinds,kind))throw Error('Choose a supported record type')
 return {schema:'da-lab/1',kind,...Object.fromEntries(Object.keys({...base,...kinds[kind][2]}).map(k=>[k,k==='id'?id:k==='revision'?1:many.includes(k)?[]:'']))}
}
export function secureURL(s){
 try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&u.hostname.includes('.')&&!/\s/.test(s)}catch{return false}
}
export function problems(r){
 if(!r||typeof r.kind!=='string'||r.schema!=='da-lab/1'||!Object.hasOwn(kinds,r.kind))return ['Expected da-lab/1 and a known record type.']
 const p=[], need={...base,...kinds[r.kind][2]},all=fields(r.kind)
 if(r.revision>1)Object.assign(need,{change:optional.change,prior:optional.prior})
 for(const [k,label] of Object.entries(need))if(r[k]==null||r[k]===''||Array.isArray(r[k])&&!r[k].length)p.push(label+' is required.')
 for(const [k,v] of Object.entries(r)){
  if(['kind','schema'].includes(k))continue
  if(!Object.hasOwn(all,k)){p.push('Unexpected field '+k);continue}
  if(v===''&&Object.hasOwn(need,k))continue
  if(k==='revision'){if(!Number.isSafeInteger(v)||v<1||v>999999)p.push('Use a positive revision number.');continue}
  if(many.includes(k)){if(!Array.isArray(v)||v.length>25||v.some(x=>typeof x!=='string'||!idPattern.test(x)||x===r.id)||new Set(v).size!==v.length)p.push(all[k]+' must be distinct IDs of other records.');continue}
  const limit=({title:100,summary:240,id:63,credit:180,version:80,alt:320})[k]||1800
  if(typeof v!=='string'||!v.trim()||v!==v.trim()||v.length>limit||/[\u0000-\u0009\u000b-\u001f\u007f]/.test(v)||(/\n/.test(v)&&['title','credit','id','version'].includes(k)))p.push('Check '+all[k]+' (1–'+limit+' characters).')
  else if(['source','portrait','wide','prior','repository','archive','timestamp','permalink'].includes(k)&&!(k==='source'&&r.kind==='concept')&&!secureURL(v))p.push(all[k]+' needs a public HTTPS URL without query parameters.')
  else if(['occurred','published','archived'].includes(k)&&(!/^\d{4}-\d\d-\d\d$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v))p.push(all[k]+' needs a valid YYYY-MM-DD date.')
 }
 if(!idPattern.test(r.id)||typeof r.id!=='string')p.push('Use 2–63 lower-case letters, digits or hyphens, starting with a letter.')
 if(r.archived&&!r.archive&&!r.doi)p.push('Link the archive record or assigned DOI.')
 if(r.artifact&&(!idPattern.test(r.artifact)||r.artifact===r.id))p.push('Reference another artifact by ID.')
 if(r.id&&typeof r.id!=='string')return ['Expected a text ID.']
 if(r.kind==='preview'&&r.wide===r.portrait)p.push('Provide distinct portrait and landscape posters.')
 if(r.doi&&!/^10\.\d{4,9}\/[^\s]+$/.test(r.doi))p.push('Use the assigned DOI alone.')
 if(r.repository&&!/^https:\/\/github\.com\/[a-zA-Z0-9-]+\/[\w.-]+$/.test(r.repository))p.push('Use a GitHub repository home URL.')
 if(r.commit||r.path){if(!r.repository||!/^[a-f0-9]{40}$/.test(r.commit)||!r.path||!/^([\w.-]+\/)*[\w.-]+$/.test(r.path)||r.path.split('/').some(x=>/^\.+$/.test(x)))p.push('Supply the repository, full commit and relative file path together.')}
 if(r.kind==='artifact'&&r.repository&&!r.commit)p.push('Pin the GitHub artifact to its full commit and path.')
 if(new TextEncoder().encode(JSON.stringify(r)).length>24576)p.push('Keep this record under 24 KiB.')
 return p
}
export const canonical=r=>JSON.stringify(Object.fromEntries(Object.keys(r).sort().map(k=>[k,r[k]])))+'\n'
export function citation(r){
 const pinned=r.commit&&r.repository&&r.path?r.repository+'/blob/'+r.commit+'/'+r.path:''
 return [r.credit,r.published||'Undated',r.title,'['+kinds[r.kind][0]+', '+r.id+' · revision '+r.revision+(r.version?', '+r.version:'')+']',r.anchor||'',r.doi?'https://doi.org/'+r.doi:r.permalink||r.archive||pinned||(r.kind!=='concept'&&secureURL(r.source)?r.source:'Unreleased record')].filter(Boolean).join('. ')
}

// A release bundle resolves capabilities and each demonstration locally.
// Programme and related-work IDs may refer to existing records outside it.
export function bundle(input){
 const rows=Array.isArray(input)?input:[input]
 if(!rows.length||rows.length>60)throw Error('Include 1 to 60 records.')
 const index=new Map()
 for(const r of rows){
  const issues=problems(r)
  if(issues.length)throw Error((r?.id||'Record')+' · '+issues.join(' '))
  if(index.has(r.id))throw Error('Duplicate ID '+r.id)
  index.set(r.id,r)
 }
 if(Array.isArray(input))for(const r of rows){
  for(const id of r.capabilities||[])if(index.get(id)?.kind!=='capability')throw Error('Include capability '+id)
  if(r.kind==='preview'){
   const artifact=index.get(r.artifact)
   if(artifact?.kind!=='artifact'||artifact.version!==r.version||r.capabilities.some(id=>!artifact.capabilities.includes(id)))throw Error('Match the preview to its artifact version and capabilities.')
  }
  for(const id of r.programmes||[])if(index.has(id)&&index.get(id).kind!=='program')throw Error(id+' is not a programme.')
 }
 return rows
}
