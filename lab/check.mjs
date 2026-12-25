import { readFileSync, lstatSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { bundle } from './record.mjs'

function fail(message) { throw new Error(message) }
function read(file) {
  for (const path of file.split('/').map((_, i, parts) => parts.slice(0, i+1).join('/'))) {
    if (lstatSync(path, {throwIfNoEntry:false})?.isSymbolicLink()) fail('Do not use a symlink for '+path)
  }
  const stat = lstatSync(file, {throwIfNoEntry:false})
  if (!stat?.isFile() || !stat.size || stat.size > (file.endsWith('.json') ? 350000 : 2000000)) fail('Supply a non-empty '+file+' within the file limit.')
  return readFileSync(file, 'utf8')
}
const git = (...args) => execFileSync('git', args, {encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
try {
  const args = process.argv.slice(2), example=args[0]==='--example', release=args[0]==='--release'
  const [,repo,tag]=args
  if (args.length && !(example && args.length===1) && !(release && args.length===3 && /^[\w-]+\/[\w.-]+$/.test(repo) && /^[\w.-]+$/.test(tag))) fail('Use node lab/check.mjs [--example | --release OWNER/REPO TAG]')
  const rows = JSON.parse(read(example?'lab/example/records.json':'lab/records.json'))
  if (!Array.isArray(rows)) fail('Supply a JSON array.')
  bundle(rows)
  if (!example) {
    const artifacts = rows.filter(r=>r.kind==='artifact')
    if (!artifacts.length) fail('Include a software artifact and its capability.')
    for(const file of ['README.md','CONTRIBUTING.md','SECURITY.md','CITATION.cff','LICENSE','THIRD_PARTY_NOTICES.md','CHANGELOG.md']) {
      const body=read(file)
      if (!body.trim() || /\bREPLACE\b|OWNER\/REPOSITORY|\[Maintainer must|Start with the \[Lab handbook\]|Summarize changes by task/i.test(body)) fail('Complete the starter in '+file)
      if(file==='CITATION.cff' && ['cff-version','title','authors','version'].some(k=>!new RegExp('^'+k+':','m').test(body))) fail('Include cff-version, title, authors and version in CITATION.cff.')
    }
    if (/example\.(com|net|org)\b|Example team|Illustrative placeholders/i.test(JSON.stringify(rows))) fail('Replace demonstration records and URLs.')
    for(const r of artifacts) {
      if (!r.repository || !r.commit || !r.path) fail(r.id+' needs repository, commit and path.')
      if (release && r.repository!=='https://github.com/'+repo) fail(r.id+' belongs to a different repository.')
      const prefix=r.repository+'/releases/tag/'
      if (!r.source.startsWith(prefix) || !/^[\w.-]+$/.test(r.source.slice(prefix.length)) || (release && r.source!==prefix+tag)) fail('Use the exact GitHub Release URL for '+r.id)
      if (rows.some(p=>p.kind==='preview' && p.artifact===r.id && p.source!==r.source)) fail('Match preview and artifact release URLs.')
      try {
        git('merge-base','--is-ancestor',r.commit,'HEAD')
        if (git('cat-file','-t',r.commit+':'+r.path)!=='blob') fail('Pin a file.')
      } catch {fail('Fetch full history and pin an existing source file in an ancestor commit for '+r.id)}
      if (git('rev-parse',r.commit+':'+r.path)!==git('rev-parse','HEAD:'+r.path)) fail('Pinned file changed since the source commit for '+r.id)
    }
    if(release && git('status','--porcelain')) fail('Run the release check in a clean checkout of the manifest commit.')
  }
  console.log(example?'Example structure passed. No release was submitted.':rows.length+' records passed. Check rights, build, evidence and public links separately.')
} catch(e) { console.error(e.message); process.exitCode=1 }
