import {build} from 'vite';
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

const targets = ['dasheets'];
const selected = process.argv[2];
if (selected && !targets.includes(selected)) throw new Error('Choose ' + targets.join(', '));
for (const id of selected ? [selected] : targets) {
  const outDir = resolve('dist',id);
  await build({
    root: resolve('apps', id), base:'./', publicDir:false,
    build: {outDir,assetsDir:'', emptyOutDir:true, license:{fileName:'license.md'}, assetsInlineLimit:16384},
    logLevel:'error'
  });
  // A generated single-chunk entry can also open from an extracted offline preview.
  const entry = resolve(outDir,'index.html');
  const html = readFileSync(entry,'utf8');
  const tag = /<script type="module"[^>]* src="\.\/([\w.-]+\.js)"><\/script>/;
  if (!tag.test(html)) throw Error('Expected a single Vite module for ' + id);
  const result = html.replace(tag, (_,file) => {
    const js = readFileSync(resolve(outDir,file),'utf8').replace(/<\/script/gi,'<\\/script');
    return '<script type="module">' + js + '</script>';
  });
  writeFileSync(entry,result.replace('<link rel="stylesheet" crossorigin ', '<link rel="stylesheet" '));
  console.log('Built ' + id);
}
