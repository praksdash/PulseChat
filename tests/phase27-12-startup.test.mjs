import assert from 'node:assert/strict';
import test from 'node:test';
import {loadTypeScript} from './helpers/load-typescript.mjs';
const {createSessionRestorer}=loadTypeScript('src/utils/session-restorer.ts');
const settle=()=>new Promise(r=>setImmediate(r));
function harness(read){const seen=[];let timeout;const controller=createSessionRestorer({read,ready:s=>seen.push(s),failed:e=>seen.push(e),schedule:(f,ms)=>{assert.equal(ms,12000);timeout=f;return 1;},cancel:()=>{}});return{controller,seen,expire:()=>timeout()};}
test('Phase 27.12 stalled restoration shows a non-destructive retry',async()=>{const h=harness(()=>new Promise(()=>{}));await settle();h.expire();assert.match(h.seen[0],/without clearing app data/);h.controller.stop();});
test('Phase 27.12 late storage result cannot overwrite a newer login',async()=>{let resolve;const h=harness(()=>new Promise(r=>{resolve=r;}));await settle();h.controller.sessionChanged({user:'new'});resolve({user:'old'});await settle();assert.equal(h.seen.length,1);assert.equal(h.seen[0].user,'new');h.controller.stop();});
test('Phase 27.12 stopped restoration cannot update remounted provider',async()=>{let resolve;const h=harness(()=>new Promise(r=>{resolve=r;}));await settle();h.controller.stop();resolve({user:'old'});await settle();h.expire();assert.equal(h.seen.length,0);});
test('Phase 27.12 restored login renders without a network-validation dependency',async()=>{const h=harness(async()=>({user:'saved'}));await settle();assert.equal(h.seen[0].user,'saved');h.controller.stop();});
