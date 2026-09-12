import assert from 'node:assert/strict';
import test from 'node:test';
import {createHmac} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {revokeCallRoom,liveKitRoomRequest} from '../supabase/functions/_shared/livekit-room-admin.mjs';
import {readLimitedText} from '../supabase/functions/_shared/read-call-request.mjs';
const config={serverUrl:'wss://fixture.livekit.cloud',apiKey:'fixture-key',apiSecret:'fixture-secret-with-32-characters-only'};
const call={call_session_id:'20000000-0000-4000-8000-000000000001',caller_user_id:'10000000-0000-4000-8000-000000000001',callee_user_id:'10000000-0000-4000-8000-000000000002'};
test('Phase 27.12 provider cleanup removes both parties before room deletion, using valid scoped HMAC',async()=>{
 const methods=[];await revokeCallRoom(config,call,async(url,request)=>{const method=url.split('/').at(-1);methods.push(method);const [header,payload,signature]=request.headers.Authorization.slice(7).split('.');assert.equal(signature,createHmac('sha256',config.apiSecret).update(`${header}.${payload}`).digest('base64url'));const claims=JSON.parse(Buffer.from(payload,'base64url').toString());assert.equal(claims.exp-claims.iat,60);assert.equal(claims.video.roomJoin,undefined);if(method==='DeleteRoom')assert.deepEqual(claims.video,{roomCreate:true});else assert.equal(claims.video.room,`pulsechat-call-${call.call_session_id}`);return Response.json({});});assert.deepEqual(methods,['RemoveParticipant','RemoveParticipant','DeleteRoom']);
});
test('Phase 27.12 provider failure is retryable, not-found is idempotent, self-hosted is not silently accepted',async()=>{
 await assert.rejects(revokeCallRoom(config,call,async()=>Response.json({sensitive:'must not escape'},{status:500})),/PROVIDER_REQUEST_FAILED/);await revokeCallRoom(config,call,async()=>Response.json({code:'not_found'},{status:404}));await assert.rejects(revokeCallRoom({...config,serverUrl:'wss://unapproved.example'},call),/PROVIDER_CONFIG/);
});
test('Phase 27.12 invalid provider response cannot prove that a participant left',async()=>{await assert.rejects(liveKitRoomRequest(config,'ListParticipants',call.call_session_id,undefined,async()=>Response.json({})),/PROVIDER_INVALID_RESPONSE/);});
test('Phase 27.12 request body limit counts bytes, including chunked Unicode',async()=>{
 assert.equal(await readLimitedText(new Request('https://fixture.test',{method:'POST',body:'{"a":1}'})),'{"a":1}');
 await assert.rejects(readLimitedText(new Request('https://fixture.test',{method:'POST',body:'😀'.repeat(600)})),/Invalid request/);
});
