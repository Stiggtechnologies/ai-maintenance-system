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

  -- A human attestation or exemption remains an explicit commissioning decision.
  -- Machine-derived workflow claims require linked records in this asset's scope.
  with reviewed_work as (
    select w.status, coalesce(w.closed_at, w.completed_at) as closed_at
    from condition_alerts al
    join work_orders w on w.asset_id = al.asset_id and w.organization_id = al.organization_id
      and (w.id = al.work_order_id or (al.work_order_id is null and w.recommendation_id = al.recommendation_id))
    where al.asset_id = p_asset_id and al.organization_id = app_current_org()
      and ((al.acknowledged_by is not null and al.acknowledged_at is not null)
        or exists (
          select 1 from approvals ap
          where ap.organization_id = al.organization_id and ap.status = 'approved'
            and ap.decided_at is not null and nullif(btrim(ap.approver), '') is not null
            and (ap.work_order_id = w.id or (ap.work_order_id is null
              and ap.recommendation_id = w.recommendation_id
              and ap.recommendation_id = al.recommendation_id))
        ))
  ), required_items as (
    select r.key, r.item_label, r.section_title, r.section_number, r.sort_order,
           case
             when i.status in ('human_provided','not_applicable') then i.status
             when r.key = 's12_alert_workflow_tested' then
               case when exists (select 1 from reviewed_work) then 'auto_filled' else 'pending' end
             when r.key = 's13_wo_integration_verified' then
               case when exists (select 1 from reviewed_work where status = 'completed' and closed_at is not null)
                 then 'auto_filled' else 'pending' end
             else coalesce(i.status, 'pending')
           end as status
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
    'workflow_checks', jsonb_object_agg(key, status) filter (
      where key in ('s12_alert_workflow_tested','s13_wo_integration_verified')
    ),
    'missing', coalesce(jsonb_agg(jsonb_build_object(
      'key', key, 'label', item_label, 'section', section_title, 'status', status
    ) order by section_number, sort_order, key) filter (where not satisfied), '[]'::jsonb)
  ) into v_readiness from evaluated;

  return v_readiness;
end
$$;
