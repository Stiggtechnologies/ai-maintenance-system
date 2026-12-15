-- Readiness and signoff operate in the authenticated customer's workspace.
revoke execute on function public.get_golive_readiness(uuid) from public, anon;
revoke execute on function public.approve_asset_golive(uuid) from public, anon;
grant execute on function public.get_golive_readiness(uuid) to authenticated;
grant execute on function public.approve_asset_golive(uuid) to authenticated;
