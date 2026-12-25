import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {bundle,problems} from './record.mjs'
const example=()=>JSON.parse(readFileSync(new URL('./example/records.json',import.meta.url)))
test('capability, artifact and matching demonstration',()=>assert.equal(bundle(example()).length,3))
test('reject empty bundles, duplicate IDs and missing definitions',()=>{
  const rows=example()
  for(const bad of [[],rows.slice(1),[...rows,rows[0]]]) assert.throws(()=>bundle(bad))
})
test('require both posters, rights and an exact version',()=>{
  for(const patch of [{rights:''},{version:'2.0'},{alt:''},{portrait:example()[2].wide}]){
    const rows=example()
    Object.assign(rows[2],patch)
    assert.throws(()=>bundle(rows))
  }
})
test('require the source pin and the history of a revision',()=>{
  const r=example()[1]
  assert.ok(problems({...r,repository:'https://github.com/example/editor'}).length)
  assert.ok(problems({...r,revision:2}).length)
  assert.equal(problems({...r,revision:2,prior:r.source,change:'Describe the correction.'}).length,0)
})
