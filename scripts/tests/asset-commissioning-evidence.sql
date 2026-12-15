-- Included only after the disposable CI signoff fixture. Undo every scenario.
begin;
do $test$
declare
  org constant uuid := '11111111-1111-1111-1111-111111111111';
  target uuid;
  actor uuid;
  sensor uuid;
  alert uuid;
  work uuid;
  rec uuid;
  missing jsonb;
  workflow constant text := 's12_alert_workflow_tested';
  closeout constant text := 's13_wo_integration_verified';
begin
  if current_setting('app.ci_asset_signoff_fixture',true) is distinct from 'disposable_local_only' then
    raise exception 'Disposable commissioning fixture required';
  end if;
  select id into strict target from assets where organization_id=org and tag='CI-SIGNOFF-0';
  select id into strict actor from user_profiles where organization_id=org and email='admin@syncai.ca';
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
  update asset_onboarding_items set status='auto_filled'
    where asset_id=target and requirement_key in (workflow,closeout);
  insert into recommendations(organization_id,asset_id,title) values(org,target,'Synthetic unreviewed recommendation') returning id into rec;
  insert into work_orders(organization_id,asset_id,title) values(org,target,'Synthetic unrelated work') returning id into work;
  insert into sensors(organization_id,asset_id,name) values(org,target,'Synthetic condition sensor') returning id into sensor;
  insert into condition_alerts(organization_id,asset_id,sensor_id,severity,triggered_value,limit_value,recommendation_id)
    values(org,target,sensor,'warning',12,10,rec) returning id into alert;

  missing := get_golive_readiness(target)->'missing';
  if missing is null or not (missing @> jsonb_build_array(jsonb_build_object('key',workflow),jsonb_build_object('key',closeout))) then
    raise exception 'An unrelated order or stale autofill satisfied commissioning';
  end if;
  update condition_alerts set work_order_id=work where id=alert;
  missing := get_golive_readiness(target)->'missing';
  if not (missing @> jsonb_build_array(jsonb_build_object('key',workflow))) then
    raise exception 'An unreviewed alert satisfied the workflow check';
  end if;
  update condition_alerts set acknowledged_by=actor,acknowledged_at=now() where id=alert;
  missing := get_golive_readiness(target)->'missing';
  if missing @> jsonb_build_array(jsonb_build_object('key',workflow))
    or not (missing @> jsonb_build_array(jsonb_build_object('key',closeout))) then
    raise exception 'Reviewed open work must satisfy only the workflow check';
  end if;
  update work_orders set status='completed' where id=work;
  missing := get_golive_readiness(target)->'missing';
  if not (missing @> jsonb_build_array(jsonb_build_object('key',closeout))) then
    raise exception 'A completion label without a recorded closeout satisfied the round trip';
  end if;
  update work_orders set closed_at=now() where id=work;
  missing := get_golive_readiness(target)->'missing';
  if missing @> jsonb_build_array(jsonb_build_object('key',closeout)) then
    raise exception 'Recorded closeout of the reviewed order did not satisfy the round trip';
  end if;
  update work_orders set completed_at=closed_at,closed_at=null where id=work;
  missing := get_golive_readiness(target)->'missing';
  if missing @> jsonb_build_array(jsonb_build_object('key',closeout)) then
    raise exception 'Recovery work completion was not recognized';
  end if;
end
$test$;
rollback;
