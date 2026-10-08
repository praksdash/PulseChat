-- Read-only verification after 202610080044_phase31_2_2_personal_chat_history.sql.
do $$
declare signature text;
begin
  if to_regclass('public.personal_chat_history') is null then
    raise exception 'Personal chat history migration is missing.';
  end if;
  foreach signature in array array[
    'public.set_my_chat_history(uuid,boolean)',
    'public.get_my_chat_history_state(uuid)',
    'public.list_my_chat_history_states()'
  ] loop
    if to_regprocedure(signature) is null
      or not has_function_privilege('authenticated',signature,'EXECUTE')
      or has_function_privilege('anon',signature,'EXECUTE') then
      raise exception 'Incorrect personal history RPC privilege: %',signature;
    end if;
  end loop;
  if has_table_privilege('authenticated','public.personal_chat_history','SELECT')
    or has_table_privilege('authenticated','public.personal_chat_history','INSERT')
    or has_table_privilege('authenticated','public.personal_chat_history','UPDATE')
    or has_table_privilege('authenticated','public.personal_chat_history','DELETE') then
    raise exception 'Personal history table must remain RPC-only.';
  end if;
  if not exists(select 1 from pg_policy where polrelid='public.messages'::regclass
    and polname='personal_chat_history_message_cutoff' and not polpermissive)
    or not exists(select 1 from pg_trigger where tgrelid='public.messages'::regclass
      and tgname='a_personal_chat_message_order' and tgenabled='O') then
    raise exception 'Personal message cutoff policy or insert ordering trigger is missing.';
  end if;
  foreach signature in array array[
    'public.list_my_conversations(integer)',
    'public.search_my_conversations(text,integer)',
    'public.list_conversation_messages(uuid,timestamp with time zone,uuid,integer)',
    'public.get_message_detail(uuid)',
    'public.search_my_messages(text,timestamp with time zone,uuid,integer)',
    'public.get_message_window(uuid,integer,integer)',
    'public.get_my_total_unread_count()',
    'pulsechat_private.can_access_message(uuid)',
    'pulsechat_private.can_read_chat_media_object(text)'
  ] loop
    if position('can_view_chat_message' in pg_get_functiondef(to_regprocedure(signature))) = 0 then
      raise exception 'Read API lacks personal cutoff: %',signature;
    end if;
  end loop;
end;
$$;
select
  to_regclass('public.personal_chat_history') is not null as personal_history_installed,
  not has_table_privilege('authenticated','public.personal_chat_history','UPDATE') as state_is_rpc_only,
  not has_function_privilege('anon','public.set_my_chat_history(uuid,boolean)','EXECUTE') as anonymous_action_denied,
  exists(select 1 from pg_policy where polrelid='public.messages'::regclass
    and polname='personal_chat_history_message_cutoff' and not polpermissive) as raw_reads_enforce_cutoff;
