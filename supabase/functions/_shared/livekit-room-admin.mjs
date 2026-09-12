import { callRoomName, normalizeCallSessionId } from './livekit-token.mjs';
const encode = value => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/u,'');
async function adminToken(config, grant) {
  if (!config.apiKey || config.apiSecret?.length < 32) throw new Error('PROVIDER_CONFIG');
  const now = Math.floor(Date.now()/1000);
  const input = `${encode({alg:'HS256',typ:'JWT'})}.${encode({iss:config.apiKey,iat:now,nbf:now-5,exp:now+60,video:grant})}`;
  const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(config.apiSecret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signed = new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(input)));
  return `${input}.${btoa(String.fromCharCode(...signed)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/u,'')}`;
}
export async function liveKitRoomRequest(config, method, callId, identity, fetcher = fetch) {
  const url = new URL(config.serverUrl);
  if(url.protocol!=='wss:' || !url.hostname.endsWith('.livekit.cloud') || url.username || url.password) throw new Error('PROVIDER_CONFIG');
  if(!['RemoveParticipant','DeleteRoom','ListParticipants'].includes(method)) throw new Error('PROVIDER_METHOD');
  const room = callRoomName(callId);
  const token = await adminToken(config,method==='DeleteRoom'?{roomCreate:true}:{roomAdmin:true,room});
  const body = {room};
  if(method==='RemoveParticipant') body.identity=normalizeCallSessionId(identity);
  const response = await fetcher(`https://${url.host}/twirp/livekit.RoomService/${method}`,{
    method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000),
  });
  const result = await response.json().catch(()=>({}));
  if(!response.ok) {
    if(response.status===404 && result.code==='not_found') return {participants:[]};
    throw new Error('PROVIDER_REQUEST_FAILED');
  }
  if(method==='ListParticipants' && !Array.isArray(result.participants)) throw new Error('PROVIDER_INVALID_RESPONSE');
  return result;
}
export async function revokeCallRoom(config, call, fetcher = fetch) {
  // Cloud removes/revokes both identities, even if they already left. Deleting
  // a room alone does not provide equivalent access-token revocation.
  for(const identity of [call.caller_user_id,call.callee_user_id]) await liveKitRoomRequest(config,'RemoveParticipant',call.call_session_id,identity,fetcher);
  await liveKitRoomRequest(config,'DeleteRoom',call.call_session_id,undefined,fetcher);
}
