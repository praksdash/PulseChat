import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTypeScript } from './helpers/load-typescript.mjs';
import * as limitedBody from '../supabase/functions/_shared/read-call-request.mjs';
import * as tokens from '../supabase/functions/_shared/livekit-token.mjs';
const alice='10000000-0000-4000-8000-000000000001',bob='10000000-0000-4000-8000-000000000002',callId='30000000-0000-4000-8000-000000000001';
const environment={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_ANON_KEY:'fixture-public-key',SUPABASE_SERVICE_ROLE_KEY:'fixture-service-role',
 LIVEKIT_URL:'wss://fixture.livekit.cloud',LIVEKIT_API_KEY:'fixture-key',LIVEKIT_API_SECRET:'fixture-secret-with-more-than-thirty-two-characters',CALL_MAINTENANCE_SECRET:'fixture-worker-secret-with-more-than-thirty-two-characters'};
function endpoint(file,db,modules={}){
 let handler;
 loadTypeScript(file,{'npm:@supabase/supabase-js@2.111.0':{createClient:()=>db},...modules},{
  Deno:{env:{get:name=>environment[name]},serve:callback=>{handler=callback;}},Request,Response,URL,TextEncoder,
 });
 return handler;
}
function tokenEndpoint({userId=alice,hidden=false,denied=false,limited=false,status='ringing'}={}){
 let authorizations=0;
 const row={id:callId,caller_user_id:alice,callee_user_id:bob,call_type:'voice',status,ring_expires_at:new Date(Date.now()+45000).toISOString()};
 const db={auth:{getUser:async()=>({data:{user:userId?{id:userId}:null},error:null})},
  from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:hidden?null:row,error:null})})})}),
  rpc:async(name,args)=>{authorizations++;assert.equal(name,'authorize_my_call_token');assert.equal(args.target_call_session_id,callId);return{data:denied||limited?null:[row],error:denied||limited?{message:limited?'Too many call attempts. Please wait and try again.':'Call unavailable.'}:null};}};
 return{handler:endpoint('supabase/functions/issue-call-token/index.ts',db,{'../_shared/read-call-request.mjs':limitedBody,'../_shared/livekit-token.mjs':tokens}),authorizations:()=>authorizations};
}
const tokenRequest=(headers={Authorization:'Bearer fixture-user-session'})=>new Request('https://fixture.invalid/token',{method:'POST',headers,body:JSON.stringify({callSessionId:callId})});
test('Phase 27.12 Edge token endpoint rejects unauthenticated, hidden and reblocked calls',async()=>{
 for(const options of [{userId:null},{hidden:true},{denied:true}]){
  const {handler}=tokenEndpoint(options);const response=await handler(tokenRequest());assert.ok([401,403,404].includes(response.status));assert.equal((await response.json()).token,undefined);
 }
 const {handler,authorizations}=tokenEndpoint();const response=await handler(tokenRequest({}));assert.equal(response.status,401);assert.equal(authorizations(),0);
});
test('Phase 27.12 Edge token endpoint enforces callee acceptance and rate-limit response',async()=>{
 assert.equal((await tokenEndpoint({userId:bob}).handler(tokenRequest())).status,409);
 assert.equal((await tokenEndpoint({limited:true}).handler(tokenRequest())).status,429);
 const {handler,authorizations}=tokenEndpoint({userId:bob,status:'accepted'});const response=await handler(tokenRequest());const body=await response.json();
 assert.equal(response.status,200);assert.equal(authorizations(),1);assert.equal(body.callSessionId,callId);assert.equal(response.headers.get('Cache-Control'),'no-store');assert.ok(body.token);assert.equal(body.apiSecret,undefined);
});
test('Phase 27.12 maintenance endpoint requires its own secret before any database access',async()=>{
 let calls=0;const handler=endpoint('supabase/functions/reconcile-call-rooms/index.ts',{rpc:()=>{calls++;throw new Error('Must not reach database');}},{'../_shared/livekit-room-admin.mjs':{}});
 assert.equal((await handler(new Request('https://fixture.invalid/maintenance',{method:'POST'}))).status,401);
 assert.equal((await handler(new Request('https://fixture.invalid/maintenance',{method:'GET'}))).status,405);
 assert.equal(calls,0);
});
test('Phase 27.12 provider failure leaves cleanup pending and does not count as missing participants',async()=>{
 const names=[],updates=[];const call={call_session_id:callId,caller_user_id:alice,callee_user_id:bob};
 const db={rpc:async name=>{names.push(name);return{data:name==='list_call_provider_checks'||name==='claim_call_room_cleanups'?[call]:null,error:null};},
  from:()=>({update:data=>({eq:async()=>{updates.push(data);return{error:null};}})})};
 const handler=endpoint('supabase/functions/reconcile-call-rooms/index.ts',db,{'../_shared/livekit-room-admin.mjs':{
  liveKitRoomRequest:async()=>{throw new Error('Provider offline');},revokeCallRoom:async()=>{throw new Error('Provider offline');},
 }});
 const response=await handler(new Request('https://fixture.invalid/maintenance',{method:'POST',headers:{'x-pulsechat-call-secret':environment.CALL_MAINTENANCE_SECRET}}));
 assert.equal(response.status,502);assert.ok(!names.includes('record_call_provider_check'));assert.ok(updates.every(update=>!update.completed_at));assert.equal(updates[0].last_error_code,'PROVIDER_CLEANUP_FAILED');
});
