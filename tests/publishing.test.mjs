import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {prepareApp} from '../tools/publish-app.mjs';import {buildSite} from '../tools/build-site.mjs';
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'apps-contract-')),assetsDir=fs.mkdtempSync(path.join(os.tmpdir(),'app-build-'));t.after(()=>{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(assetsDir,{recursive:true,force:true})});fs.writeFileSync(path.join(root,'apps.json'),JSON.stringify({schema:1,apps:[{slug:'osh',name:'Osh'},{slug:'mmp',name:'MMP'}]}));fs.writeFileSync(path.join(assetsDir,'index.html'),'<h1>Synthetic app</h1>');fs.writeFileSync(path.join(assetsDir,'app.js'),'console.log("synthetic")');const allowlist=path.join(assetsDir,'assets.json');fs.writeFileSync(allowlist,JSON.stringify(['index.html','app.js']));return {root,assetsDir,allowlist,app:'mmp',version:'1.0.0'}}
test('preparing one app preserves all other app files and publishes only allowlisted assets',t=>{const f=fixture(t);fs.mkdirSync(path.join(f.root,'osh'));fs.writeFileSync(path.join(f.root,'osh','sentinel'),'other app unchanged');fs.writeFileSync(path.join(f.assetsDir,'household.json'),'private dummy data');prepareApp(f);assert.equal(fs.readFileSync(path.join(f.root,'osh','sentinel'),'utf8'),'other app unchanged');assert.equal(fs.existsSync(path.join(f.root,'mmp','household.json')),false);assert.equal(fs.existsSync(path.join(f.root,'mmp','.app-release.json')),true)});
test('invalid, private, credential-bearing and escaping assets fail before altering the previous release',t=>{const f=fixture(t);prepareApp(f);const before=fs.readFileSync(path.join(f.root,'mmp','index.html'),'utf8');for(const name of ['../secret','.env','household.json','bundle.js.map','backup.tar.gz']){fs.writeFileSync(f.allowlist,JSON.stringify(['index.html',name]));assert.throws(()=>prepareApp(f));assert.equal(fs.readFileSync(path.join(f.root,'mmp','index.html'),'utf8'),before)}fs.symlinkSync(path.join(f.root,'apps.json'),path.join(f.assetsDir,'escape.json'));fs.writeFileSync(f.allowlist,JSON.stringify(['index.html','escape.json']));assert.throws(()=>prepareApp(f));fs.writeFileSync(path.join(f.assetsDir,'app.js'),'const token="ghp_'+('a'.repeat(36))+'"');fs.writeFileSync(f.allowlist,JSON.stringify(['index.html','app.js']));assert.throws(()=>prepareApp(f));assert.equal(fs.readFileSync(path.join(f.root,'mmp','index.html'),'utf8'),before)});
test('shared build validates checksums and contains all released apps while excluding development files',t=>{const f=fixture(t);prepareApp(f);prepareApp({...f,app:'osh',version:'2.0.0'});fs.mkdirSync(path.join(f.root,'mmp','.dev'));fs.writeFileSync(path.join(f.root,'mmp','.dev','notes.md'),'public development note');const apps=buildSite(f.root);assert.equal(apps.length,2);for(const slug of ['osh','mmp'])assert.equal(fs.existsSync(path.join(f.root,'.site',slug,'index.html')),true);assert.equal(fs.existsSync(path.join(f.root,'.site','mmp','.dev')),false);fs.writeFileSync(path.join(f.root,'mmp','app.js'),'unexpected modification');assert.throws(()=>buildSite(f.root),/checksum/)});
test('public-only app development files survive an asset replacement',t=>{const f=fixture(t);prepareApp(f);fs.mkdirSync(path.join(f.root,'mmp','.dev'));fs.writeFileSync(path.join(f.root,'mmp','.dev','test.mjs'),'// public test');prepareApp({...f,version:'1.0.1'});assert.equal(fs.readFileSync(path.join(f.root,'mmp','.dev','test.mjs'),'utf8'),'// public test');buildSite(f.root);assert.equal(fs.existsSync(path.join(f.root,'.site','mmp','.dev')),false)});
test('unlisted files and app symlinks cannot enter the Pages artifact',t=>{const f=fixture(t);prepareApp(f);fs.writeFileSync(path.join(f.root,'mmp','unexpected.json'),'{}');assert.throws(()=>buildSite(f.root),/Unlisted/);fs.rmSync(path.join(f.root,'mmp'),{recursive:true});fs.symlinkSync(f.assetsDir,path.join(f.root,'mmp'));assert.throws(()=>buildSite(f.root),/symlink/)});
test('empty portal links no unpublished app and rejects unregistered publishers',t=>{const f=fixture(t);assert.equal(buildSite(f.root).length,0);const html=fs.readFileSync(path.join(f.root,'.site','index.html'),'utf8');assert.ok(html.includes('Not published here yet'));assert.ok(!html.includes('href="./mmp/"'));assert.throws(()=>prepareApp({...f,app:'another-app'}),/registered/)});

test('Pages upload preserves public release manifests while build output excludes development content',t=>{
 const workflow=fs.readFileSync(new URL('../.github/workflows/pages.yml',import.meta.url),'utf8');
 assert.match(workflow,/uses: actions\/upload-pages-artifact@v5[\s\S]*?with:\s+path: \.site\s+include-hidden-files: true/);
 const f=fixture(t);prepareApp(f);fs.mkdirSync(path.join(f.root,'mmp','.dev'));fs.writeFileSync(path.join(f.root,'mmp','.dev','internal.md'),'public development note');
 buildSite(f.root);assert.equal(fs.existsSync(path.join(f.root,'.site','.nojekyll')),true);assert.equal(fs.existsSync(path.join(f.root,'.site','mmp','.app-release.json')),true);
 assert.equal(fs.existsSync(path.join(f.root,'.site','mmp','.dev')),false);assert.equal(fs.existsSync(path.join(f.root,'.site','.github')),false);
});

test('launcher installs separately and links to sibling apps', t => {
 const f=fixture(t);
 prepareApp(f);
 buildSite(f.root);
 const out=path.join(f.root,'.site');
 const entry=fs.readFileSync(path.join(out,'index.html'),'utf8');
 assert.match(entry,/location\.replace\('\.\/portal\//);
 const dir=path.join(out,'portal');
 const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
 assert.ok(html.includes('href="../mmp/"'));
 assert.ok(html.includes('rel="manifest" href="./manifest.webmanifest"'));
 assert.ok(!fs.existsSync(path.join(out,'sw.js')));
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.webmanifest')));
 const base=new URL('https://example.org/Apps/portal/');
 assert.equal(new URL(manifest.scope,base).href,base.href);
 assert.equal(new URL(manifest.start_url,base).href,base.href);
 assert.equal(manifest.id,base.pathname);
 assert.equal(manifest.display,'standalone');
 for(const size of [192,512]){
  const icon=manifest.icons.find(i=>i.sizes===size+'x'+size);
  const bytes=fs.readFileSync(path.join(dir,icon.src));
  assert.equal(bytes.readUInt32BE(16),size);
  assert.equal(bytes.readUInt32BE(20),size);
 }
});
