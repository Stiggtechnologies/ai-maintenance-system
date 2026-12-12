-- A previously seeded asset can be missing a checklist row for a required
-- catalog entry. Include that entry in both the denominator and the work queue.
create or replace function public.get_golive_readiness(p_asset_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_readiness jsonb;
begin
  if not exists (
    select 1 from assets where id = p_asset_id and organization_id = app_current_org()
  ) then
    return jsonb_build_object('error', 'forbidden');
  end if;

  with required_items as (
    select r.key, r.item_label, r.section_title, r.section_number, r.sort_order,
           coalesce(i.status, 'pending') as status
    from onboarding_requirements r
    left join asset_onboarding_items i
      on i.requirement_key = r.key and i.asset_id = p_asset_id
    where r.required_for_golive
  ), evaluated as (
    select *, status in ('auto_filled','deduced','human_provided','not_applicable') as satisfied
    from required_items
  )
  select jsonb_build_object(
    'required', count(*),
    'satisfied', count(*) filter (where satisfied),
    'ready', count(*) > 0 and count(*) = count(*) filter (where satisfied),
    'missing', coalesce(jsonb_agg(jsonb_build_object(
      'key', key, 'label', item_label, 'section', section_title, 'status', status
    ) order by section_number, sort_order, key) filter (where not satisfied), '[]'::jsonb)
  ) into v_readiness from evaluated;

  return v_readiness;
end
$$;
