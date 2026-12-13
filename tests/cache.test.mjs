import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequestCache} from '../client/src/lib/requestCache.js'
const ok = data => ({ok:true,status:200,json:async()=>data})
test('coalesces pending requests and expires from response time',async()=>{
  let now=0,calls=0,resolve;const request=createRequestCache({ttl:10,now:()=>now,fetcher:()=>{calls++;return new Promise(r=>resolve=r)}})
  const a=request('/api/content?q=one'),b=request('/api/content?q=one');assert.equal(a,b);await Promise.resolve();now=100;resolve(ok({items:[1]}));assert.deepEqual(await a,{items:[1]});assert.equal(calls,1);now=109;assert.equal(request('/api/content?q=one'),a);now=111;const c=request('/api/content?q=one');assert.notEqual(c,a);await Promise.resolve();resolve(ok({items:[2]}));assert.deepEqual(await c,{items:[2]});assert.equal(calls,2)
})
test('retry bypasses cache, failed requests do not remain cached',async()=>{
  let calls=0;const request=createRequestCache({fetcher:async()=>{calls++;return calls===1?{ok:false,status:503}:ok(calls)}})
  await assert.rejects(request('/api/content?q=x'));assert.equal(await request('/api/content?q=x'),2);assert.equal(await request('/api/content?q=x'),2);assert.equal(await request('/api/content?q=x',{force:true}),3)
})
test('missing articles and timed-out requests have distinct behavior',async()=>{
  const missing=createRequestCache({fetcher:async()=>({ok:false,status:404})});assert.equal(await missing('/api/content/not-found'),null)
  const timeout=createRequestCache({fetcher:async()=>{throw new DOMException('expired','TimeoutError')}});await assert.rejects(timeout('/api/content?q=one'),/timed out/)
})
