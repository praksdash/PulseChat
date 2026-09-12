-- PulseChat Phase 27.9 owner verification.

select
  to_regclass('public.call_push_delivery_log') is not null as delivery_ledger_exists,
  to_regprocedure('public.claim_call_push_deliveries(uuid)') is not null as claim_rpc_exists,
  not has_table_privilege('authenticated', 'public.call_push_delivery_log', 'SELECT')
    as authenticated_cannot_read_call_push_ledger,
  has_function_privilege(
    'service_role',
    'public.claim_call_push_deliveries(uuid)',
    'EXECUTE'
  ) as service_role_can_claim_call_push;
