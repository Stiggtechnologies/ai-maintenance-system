create or replace function public.get_asset_service_level_editor(
  p_observed_actor_id uuid, p_observed_organization_id uuid,
  p_section text, p_asset_id uuid default null
)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare v_org uuid; v_rows jsonb;
begin
  select p.organization_id into v_org from public.user_profiles p
  where p.id=auth.uid() for share of p nowait;
  if not found or auth.uid() is null
    or p_observed_actor_id is distinct from auth.uid()
    or p_observed_organization_id is distinct from public.app_current_org()
    or v_org is distinct from p_observed_organization_id then
    return jsonb_build_object('error','observed named actor and workspace must match the current request');
  end if;
  if p_section in ('assets','assets_after') then
    if p_section='assets_after' and not exists (
      select 1 from public.assets where id=p_asset_id and organization_id=v_org
    ) then
      return jsonb_build_object('error','asset list changed; reload the current workspace');
    end if;
    select coalesce(jsonb_agg(to_jsonb(x) order by x.name,x.id),'[]'::jsonb) into v_rows
    from (select a.id,coalesce(nullif(a.asset_tag,''),a.tag) as tag,a.name from public.assets a
      where a.organization_id=v_org and (p_section='assets' or (a.name,a.id) > (
        select cursor_asset.name,cursor_asset.id from public.assets cursor_asset
        where cursor_asset.id=p_asset_id and cursor_asset.organization_id=v_org
      ))
      order by a.name,a.id limit 500) x;
  elsif p_section='levels' then
    select coalesce(jsonb_agg((to_jsonb(s)-'evidence_snapshot'-'organization_id')
      ||jsonb_build_object('analysis_eligible',s.status='verified'
        and public.asset_service_level_standing(s.organization_id,s.asset_id,s.evidence_item_id,s.evidence_snapshot)
        and s.tolerable_downtime_hours is null and s.restoration_rank is null)
      order by s.updated_at desc,s.asset_id),'[]'::jsonb) into v_rows
    from public.asset_service_levels s where s.organization_id=v_org;
  elsif p_section='evidence' then
    if not exists(select 1 from public.assets a where a.id=p_asset_id and a.organization_id=v_org) then
      return jsonb_build_object('error','asset not found in this organization');
    end if;
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id),'[]'::jsonb) into v_rows
    from (select e.id,e.asset_id,e.description,e.source_system,e.evidence_class,e.created_at
      from public.evidence_items e where e.organization_id=v_org
        and public.asset_service_level_evidence_standing(v_org,p_asset_id,e.id,null)
      order by e.created_at desc,e.id limit 200) x;
  elsif p_section='history' then
    if not exists(select 1 from public.assets a where a.id=p_asset_id and a.organization_id=v_org) then
      return jsonb_build_object('error','asset not found in this organization');
    end if;
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at,x.id),'[]'::jsonb) into v_rows
    from (select a.id,a.created_at,a.entity_type,a.actor,a.previous_state,a.new_state,
        a.event_data,a.approval_reference from public.audit_events a
      where a.organization_id=v_org
        and a.entity_type in ('asset_service_level','asset_service_level_verification')
        and a.new_state->>'asset_id'=p_asset_id::text) x;
  else
    return jsonb_build_object('error','unsupported service consequence editor section');
  end if;
  return jsonb_build_object('actor_id',auth.uid(),'organization_id',v_org,
    'section',p_section,'rows',v_rows);
exception when lock_not_available then
  return jsonb_build_object('error','current workspace membership is busy; reload manually');
end;
$$;
