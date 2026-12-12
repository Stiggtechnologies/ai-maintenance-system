create or replace function public.approve_asset_golive(p_asset_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_asset assets%rowtype;
  v_state asset_onboarding_state%rowtype;
  v_readiness jsonb;
  v_label text;
begin
  select * into v_asset from assets where id = p_asset_id;
  if auth.uid() is null or v_asset.id is null or v_asset.organization_id is distinct from app_current_org() then
    return jsonb_build_object('error', 'forbidden');
  end if;

  -- Serialize retries and simultaneous decisions on the same asset. Preserve
  -- the original signer, time and audit evidence once approval has succeeded.
  select * into v_state from asset_onboarding_state where asset_id = p_asset_id for update;
  if not found then
    return jsonb_build_object('error', 'asset onboarding has not started');
  end if;
  if v_state.status = 'live' then
    return jsonb_build_object('approved', true, 'asset', v_asset.name, 'approved_by', v_state.approved_by_label);
  end if;

  v_readiness := get_golive_readiness(p_asset_id);
  if (v_readiness->>'ready')::boolean is not true then
    return jsonb_build_object('approved', false, 'missing', v_readiness->'missing');
  end if;

  select coalesce(p.full_name, u.email, 'Operator') into v_label
  from auth.users u left join user_profiles p on p.id = u.id
  where u.id = auth.uid();

  update asset_onboarding_state
  set status = 'live', approved_by = auth.uid(), approved_by_label = v_label,
      approved_at = now(), updated_at = now()
  where asset_id = p_asset_id;

  insert into decisions (organization_id, asset_id, decision_type, action_taken,
    approval_status, autonomy_mode, confidence_score, human_actor, rationale, outcome_status)
  values (v_asset.organization_id, v_asset.id, 'onboarding_gate',
    'Approved ' || v_asset.name || ' for live SyncAI monitoring',
    'approved', 'advisory', 95, v_label,
    'SME sign-off: Section-21 minimum data set complete — hierarchy, function, criticality, failure modes, strategy, monitoring, baseline, ownership and documentation verified.',
    'executed');

  insert into learning_events (organization_id, asset_id, event_type, title, detail)
  values (v_asset.organization_id, v_asset.id, 'lesson_learned',
    v_asset.name || ' approved for live monitoring',
    'Autonomous onboarding complete; SME approval recorded by ' || coalesce(v_label, 'operator') || '.');

  return jsonb_build_object('approved', true, 'asset', v_asset.name, 'approved_by', v_label);
end
$$;
