import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { loadTypeScript } from './helpers/load-typescript.mjs';
const credentials={serverUrl:'wss://fixture.livekit.cloud',token:'fixture-only'};
function fixture(){
 const events=[];let registered=false,camera='user',muted=false,instance;
 let connectOperation=async()=>{},switchOperation=async()=>{};
 class Room extends EventEmitter{
  constructor(){super();assert.equal(registered,true);events.push('construct');instance=this;}
  remoteParticipants=new Map();
  localParticipant={
   setMicrophoneEnabled:async value=>{events.push(`mic:${value}`);},
   setCameraEnabled:async(value,options)=>{muted=!value;if(options)camera=options.facingMode;events.push(`camera:${value}`);},
   getTrackPublication:()=>({isMuted:muted,videoTrack:{restartTrack:async({facingMode})=>{await switchOperation();camera=facingMode;events.push(`camera:${camera}`);},mediaStreamTrack:{getSettings:()=>({facingMode:camera})}}}),
  };
  async connect(){events.push('connect');await connectOperation();}
  async disconnect(){events.push('disconnect');}
 }
 const roomEvents=Object.fromEntries(['LocalTrackPublished','LocalTrackUnpublished','TrackSubscribed','TrackUnsubscribed','TrackMuted','TrackUnmuted','ParticipantConnected','ParticipantDisconnected'].map(k=>[k,k]));
 const runtime=loadTypeScript('src/services/call-room-runtime.native.ts',{
  'livekit-client':{Room,RoomEvent:roomEvents,Track:{Source:{Camera:'camera'}}},
  '@/services/call-media-runtime':{initializeCallMediaRuntime:()=>{registered=true;events.push('globals');},startCallAudioSession:async()=>{events.push('audio:start');},stopCallAudioSession:async()=>{events.push('audio:stop');},setCallSpeakerEnabled:async v=>{events.push(`speaker:${v}`);}},
  '@/services/call-background-runtime':{startCallForegroundService:async()=>{events.push('service:start');},stopCallForegroundService:async()=>{events.push('service:stop');}},
 });return {runtime,events,room:()=>instance,connecting:fn=>{connectOperation=fn;},switching:fn=>{switchOperation=fn;}};
}
test('Phase 27.12 lazy native room survives ten calls without retaining video listeners',async()=>{
 const {runtime,events,room}=fixture();assert.equal(events.length,0);
 for(let i=0;i<10;i++){const call=await runtime.connectOutgoingVideoRoom(credentials);let seen=0;call.subscribeVideoTracks(()=>seen++);
  assert.equal(await call.switchCamera(),'back');assert.equal(await call.switchCamera(),'front');await call.disconnect();const previous=seen;room().emit('TrackSubscribed');assert.equal(seen,previous);assert.equal(room().eventNames().length,0);}
 assert.equal(events.filter(e=>e==='construct').length,1);assert.equal(events.filter(e=>e==='audio:stop').length,10);assert.equal(events.filter(e=>e==='service:stop').length,10);
});
test('Phase 27.12 duplicate route cannot steal an active call',async()=>{
 const {runtime,events}=fixture();const first=await runtime.connectOutgoingVoiceRoom(credentials);await assert.rejects(runtime.connectOutgoingVideoRoom(credentials),/already open/);assert.equal(events.includes('disconnect'),false);await first.disconnect();
});
test('Phase 27.12 a late teardown cannot stop a newer room lease',async()=>{
 const {runtime,events}=fixture();const first=await runtime.connectOutgoingVoiceRoom(credentials);const done=first.disconnect();assert.equal(first.disconnect(),done);
 const second=await runtime.connectOutgoingVoiceRoom(credentials);const stops=events.filter(e=>e==='audio:stop').length;await first.disconnect();assert.equal(events.filter(e=>e==='audio:stop').length,stops);await assert.rejects(first.setMicrophoneMuted(false),/ended/);await second.disconnect();
});
test('Phase 27.12 cancelled connection never enables microphone or camera',async()=>{
 const f=fixture();let resolve;f.connecting(()=>new Promise(r=>{resolve=r;}));const controller=new AbortController();const pending=f.runtime.connectOutgoingVideoRoom(credentials,controller.signal);
 await new Promise(r=>setImmediate(r));controller.abort();resolve();await assert.rejects(pending,/cancelled/);assert.equal(f.events.includes('mic:true'),false);assert.equal(f.events.includes('camera:true'),false);assert.ok(f.events.includes('service:stop'));
});
test('Phase 27.12 failed call connection can retry without clearing data',async()=>{
 const f=fixture();f.connecting(async()=>{throw new Error('transport unavailable');});await assert.rejects(f.runtime.connectOutgoingVoiceRoom(credentials),/transport/);assert.ok(f.events.includes('audio:stop'));
 f.connecting(async()=>{});const call=await f.runtime.connectOutgoingVoiceRoom(credentials);await call.disconnect();
});
test('Phase 27.12 camera switching completes before queued teardown',async()=>{
 const f=fixture();const call=await f.runtime.connectOutgoingVideoRoom(credentials);let resolve;f.switching(()=>new Promise(r=>{resolve=r;}));const flip=call.switchCamera();await new Promise(r=>setImmediate(r));const stop=call.disconnect();assert.equal(f.events.includes('audio:stop'),false);resolve();assert.equal(await flip,'back');await stop;assert.ok(f.events.indexOf('camera:environment')<f.events.indexOf('audio:stop'));
});
test('Phase 27.12 history preserves microseconds and distinguishes unanswered from short connected calls',()=>{
 const {callHistoryCursor,callHistoryLabel,formatCallDuration,mergeCallHistory}=loadTypeScript('src/utils/call-history.ts');
 const row={call_session_id:'a',created_at:'2026-09-12T01:02:03.456789Z',status:'ended',direction:'incoming',duration_seconds:0};
 assert.equal(callHistoryCursor(row).before_created_at,row.created_at);assert.equal(callHistoryLabel(row),'Completed');assert.equal(callHistoryLabel({...row,duration_seconds:null}),'Ended before connecting');assert.equal(callHistoryLabel({...row,status:'cancelled'}),'Cancelled by caller');assert.equal(formatCallDuration(0),'0:00');assert.equal(formatCallDuration(125),'2:05');assert.equal(mergeCallHistory([row],[row,{...row,call_session_id:'b'}]).length,2);
});
test('Phase 27.12 notification Answer survives until consumed and clears on account teardown',()=>{
 const actions=loadTypeScript('src/services/call-notification-actions.ts');actions.queueIncomingCallNotificationAction({callSessionId:'a',action:'answer'});const unsub=actions.subscribeToIncomingCallNotificationActions(()=>{});
 assert.equal(actions.consumeIncomingCallNotificationAction('a').action,'answer');assert.equal(actions.consumeIncomingCallNotificationAction('a'),null);actions.queueIncomingCallNotificationAction({callSessionId:'b',action:'open'});actions.clearIncomingCallNotificationActions();assert.equal(actions.peekIncomingCallNotificationAction('b'),null);unsub();
});
