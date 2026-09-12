-- Phase 27.10: participant-only history. Cursor timestamps retain microseconds.
begin;
create or replace function public.list_my_call_history(page_size integer default 30,before_created_at timestamptz default null,before_call_id uuid default null)
returns table(call_session_id uuid,conversation_id uuid,peer_user_id uuid,peer_display_name text,direction text,call_type text,status text,created_at timestamptz,ended_at timestamptz,duration_seconds integer)
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if actor is null then raise exception using errcode='42501',message='Authentication required.'; end if;
  if page_size is null or page_size<1 or page_size>50 or ((before_created_at is null)<>(before_call_id is null)) then
    raise exception using errcode='22023',message='Invalid history cursor or page size.';
  end if;
  update public.call_sessions cs set status='missed',ended_at=cs.ring_expires_at,ended_by_user_id=null
  where actor in(cs.caller_user_id,cs.callee_user_id) and cs.status='ringing' and cs.ring_expires_at<=now();
  return query select cs.id,cs.conversation_id,p.id,coalesce(nullif(p.display_name,''),'PulseChat member'),
    case when cs.caller_user_id=actor then 'outgoing' else 'incoming' end,cs.call_type,cs.status,cs.created_at,cs.ended_at,
    case when cs.connected_at is not null and cs.ended_at is not null then greatest(0,floor(extract(epoch from cs.ended_at-cs.connected_at)))::integer else null end
  from public.call_sessions cs join public.profiles p on p.id=case when cs.caller_user_id=actor then cs.callee_user_id else cs.caller_user_id end
  where actor in(cs.caller_user_id,cs.callee_user_id) and cs.status in('missed','declined','cancelled','ended','failed')
    and (before_created_at is null or (cs.created_at,cs.id)<(before_created_at,before_call_id))
  order by cs.created_at desc,cs.id desc limit page_size;
end;
$$;
revoke all on function public.list_my_call_history(integer,timestamptz,uuid) from public,anon;
grant execute on function public.list_my_call_history(integer,timestamptz,uuid) to authenticated;
commit;
