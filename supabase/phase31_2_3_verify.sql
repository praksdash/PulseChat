-- Read-only deployment verification. No exceptions means success.
do $$declare signature text;begin
 if not exists(select 1 from pg_class where oid='public.community_general_conversations'::regclass and relrowsecurity)
 or has_table_privilege('authenticated','public.community_general_conversations','SELECT') then raise exception 'General must be RPC-only with RLS enabled';end if;
 foreach signature in array array['public.get_my_community_general_conversation(uuid)','public.get_my_community_discussion_context(uuid)','public.list_my_community_discussion_access()'] loop
 if not has_function_privilege('authenticated',signature,'EXECUTE') or has_function_privilege('anon',signature,'EXECUTE') then raise exception 'Invalid privilege: %',signature;end if;end loop;
 if exists(select 1 from public.communities c where not exists(select 1 from public.community_general_conversations g where g.community_id=c.id)) then raise exception 'Missing General';end if;
 if exists(select 1 from public.community_general_conversations g join public.conversation_members cm on cm.conversation_id=g.conversation_id join public.communities c on c.id=g.community_id left join public.community_memberships m on m.community_id=c.id and m.user_id=cm.user_id where c.status<>'active' or m.status is distinct from 'approved' or cm.role<>'member') then raise exception 'Invalid General participant';end if;
end;$$;
select count(*) as community_general_count from public.community_general_conversations;
