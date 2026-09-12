import { createClient } from 'npm:@supabase/supabase-js@2.111.0';
import { liveKitRoomRequest, revokeCallRoom } from '../_shared/livekit-room-admin.mjs';
type CallReference = { call_session_id: string; caller_user_id: string; callee_user_id: string };
const json = (body: unknown,status=200) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async (request: Request) => {
  if(request.method!=='POST')return json({ok:false},405);
  const expected=Deno.env.get('CALL_MAINTENANCE_SECRET');
  const provided=request.headers.get('x-pulsechat-call-secret');
  if(!expected || expected.length<32 || !provided || provided.length!==expected.length)return json({ok:false},401);
  let difference=0;
  for(let i=0;i<expected.length;i++)difference|=expected.charCodeAt(i)^provided.charCodeAt(i);
  if(difference!==0)return json({ok:false},401);
  try {
    const url=Deno.env.get('SUPABASE_URL');
    const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??Deno.env.get('SUPABASE_SECRET_KEY');
    const config={serverUrl:Deno.env.get('LIVEKIT_URL'),apiKey:Deno.env.get('LIVEKIT_API_KEY'),apiSecret:Deno.env.get('LIVEKIT_API_SECRET')};
    if(!url||!key||!config.serverUrl||!config.apiKey||!config.apiSecret)return json({ok:false,error:'WORKER_CONFIG'},503);
    const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    const {error:sweepError}=await db.rpc('sweep_expired_call_sessions');
    if(sweepError)throw new Error('SWEEP_FAILED');
    const {data:checks,error:checkError}=await db.rpc('list_call_provider_checks');
    if(checkError)throw new Error('CHECKS_FAILED');
    let failed=0;
    await Promise.all((checks??[]).map(async (call: CallReference)=>{
      try {
        const result=await liveKitRoomRequest(config,'ListParticipants',call.call_session_id);
        const identities=new Set(result.participants.map((party:{identity:string})=>party.identity));
        const {error}=await db.rpc('record_call_provider_check',{target_call_session_id:call.call_session_id,both_present:identities.has(call.caller_user_id)&&identities.has(call.callee_user_id)});
        if(error)throw new Error('CHECK_WRITE_FAILED');
      }catch{failed++;}
    }));
    const {data:pending,error:claimError}=await db.rpc('claim_call_room_cleanups');
    if(claimError)throw new Error('CLAIM_FAILED');
    let cleaned=0;
    await Promise.all((pending??[]).map(async (call: CallReference)=>{
      try {
        await revokeCallRoom(config,call);
        const {error}=await db.from('call_room_cleanup_queue').update({completed_at:new Date().toISOString(),last_error_code:null}).eq('call_session_id',call.call_session_id);
        if(error)throw new Error('CLEANUP_WRITE_FAILED');cleaned++;
      }catch{
        failed++;
        await db.from('call_room_cleanup_queue').update({last_error_code:'PROVIDER_CLEANUP_FAILED'}).eq('call_session_id',call.call_session_id);
      }
    }));
    return json({ok:failed===0,cleaned,failed},failed?502:200);
  }catch{
    console.error('Call maintenance failed safely.');return json({ok:false,error:'CALL_MAINTENANCE_FAILED'},500);
  }
});
