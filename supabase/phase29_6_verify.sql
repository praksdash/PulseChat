-- PulseChat Phase 29.6 live verification.
-- Run after 202609190034_phase29_6_direct_message_requests.sql.
do $$
declare
  decision_definition text;
  send_guard_definition text;
  call_guard_definition text;
begin
  if to_regclass('public.direct_message_requests') is null
     or to_regprocedure('public.get_my_direct_message_request_state(uuid)') is null
     or to_regprocedure('public.decide_direct_message_request(uuid,bigint,text)') is null then
    raise exception 'Phase 29.6 direct-message-request objects are missing.';
  end if;
  if not has_function_privilege('authenticated',
       'public.get_my_direct_message_request_state(uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated',
       'public.decide_direct_message_request(uuid,bigint,text)', 'EXECUTE')
     or has_function_privilege('anon',
       'public.get_my_direct_message_request_state(uuid)', 'EXECUTE')
     or has_function_privilege('anon',
       'public.decide_direct_message_request(uuid,bigint,text)', 'EXECUTE') then
    raise exception 'Message-request RPC privileges are incorrect.';
  end if;
  if has_table_privilege('authenticated', 'public.direct_message_requests', 'SELECT')
     or has_table_privilege('authenticated', 'public.direct_message_requests', 'INSERT')
     or has_table_privilege('authenticated', 'public.direct_message_requests', 'UPDATE')
     or has_table_privilege('authenticated', 'public.direct_message_requests', 'DELETE') then
    raise exception 'Direct request storage must remain inaccessible.';
  end if;

  decision_definition := lower(pg_get_functiondef(
    'public.decide_direct_message_request(uuid,bigint,text)'::regprocedure));
  send_guard_definition := lower(pg_get_functiondef(
    'pulsechat_private.enforce_direct_block_before_message_insert()'::regprocedure));
  call_guard_definition := lower(pg_get_functiondef(
    'pulsechat_private.call_parties_allowed(uuid,uuid,uuid)'::regprocedure));
  if position('recipient_user_id <> actor_user_id' in decision_definition) = 0
     or position('request_row.version <> expected_request_version' in decision_definition) = 0
     or position('for update' in decision_definition) = 0 then
    raise exception 'Decisions must remain recipient-bound, locked and version checked.';
  end if;
  if position('intro_message_count >= 5' in send_guard_definition) = 0
     or position('char_length(btrim(new.body)) > 200' in send_guard_definition) = 0
     or position('new.message_type is distinct from ''text''' in send_guard_definition) = 0 then
    raise exception 'Introduction constraints are missing from the durable insert guard.';
  end if;
  if position('direct_request_is_accepted(conv)' in call_guard_definition) = 0 then
    raise exception 'Calls must remain locked until request acceptance.';
  end if;
end;
$$;

select
  to_regclass('public.direct_message_requests') is not null as request_table_exists,
  has_function_privilege('authenticated',
    'public.get_my_direct_message_request_state(uuid)', 'EXECUTE')
    and not has_function_privilege('anon',
      'public.get_my_direct_message_request_state(uuid)', 'EXECUTE')
    as state_rpc_is_authenticated_only,
  has_function_privilege('authenticated',
    'public.decide_direct_message_request(uuid,bigint,text)', 'EXECUTE')
    and not has_function_privilege('anon',
      'public.decide_direct_message_request(uuid,bigint,text)', 'EXECUTE')
    as decision_rpc_is_authenticated_only,
  not has_table_privilege('authenticated', 'public.direct_message_requests', 'SELECT')
    and not has_table_privilege('authenticated', 'public.direct_message_requests', 'UPDATE')
    as direct_storage_is_private,
  position('request_row.intro_message_count >= 5' in lower(pg_get_functiondef(
    'pulsechat_private.enforce_direct_block_before_message_insert()'::regprocedure))) > 0
    as five_message_limit_is_enforced,
  position('direct_request_is_accepted(conv)' in lower(pg_get_functiondef(
    'pulsechat_private.call_parties_allowed(uuid,uuid,uuid)'::regprocedure))) > 0
    as calls_require_acceptance;
