-- PulseChat Phase 27.8 deployed-backend verification.
-- Run after 202609010025_phase27_8_one_to_one_video.sql.

do $$
begin
  if to_regprocedure('public.start_outgoing_video_call(uuid)') is null
     or to_regprocedure('public.get_my_incoming_video_call()') is null
     or to_regprocedure('public.accept_my_incoming_video_call(uuid)') is null
     or to_regprocedure('public.decline_my_incoming_video_call(uuid)') is null
     or to_regprocedure('public.mark_my_video_call_connected(uuid)') is null
     or to_regprocedure('public.end_my_video_call(uuid)') is null then
    raise exception 'Phase 27.8 video-call RPC set is incomplete.';
  end if;
end;
$$;

select
  has_function_privilege(
    'authenticated',
    'public.start_outgoing_video_call(uuid)',
    'EXECUTE'
  ) as authenticated_can_start_video,
  has_function_privilege(
    'authenticated',
    'public.get_my_incoming_video_call()',
    'EXECUTE'
  ) as authenticated_can_read_own_video_invite,
  has_function_privilege(
    'authenticated',
    'public.accept_my_incoming_video_call(uuid)',
    'EXECUTE'
  ) as authenticated_can_accept_own_video,
  has_function_privilege(
    'authenticated',
    'public.decline_my_incoming_video_call(uuid)',
    'EXECUTE'
  ) as authenticated_can_decline_own_video,
  has_function_privilege(
    'authenticated',
    'public.mark_my_video_call_connected(uuid)',
    'EXECUTE'
  ) as authenticated_can_mark_video_join,
  has_function_privilege(
    'authenticated',
    'public.end_my_video_call(uuid)',
    'EXECUTE'
  ) as authenticated_can_end_video,
  not has_table_privilege('authenticated', 'public.call_sessions', 'INSERT')
    and not has_table_privilege('authenticated', 'public.call_sessions', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.call_sessions', 'DELETE')
    as authenticated_has_no_direct_call_writes;
