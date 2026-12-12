-- Stage the prerequisites of final signoff on two disposable synthetic assets.
-- The second asset gives a browser retry a fresh checklist.
begin;
do $fixture$
declare
  demo_org constant uuid := '11111111-1111-1111-1111-111111111111';
  target uuid;
begin
  if current_setting('app.ci_asset_signoff_fixture', true) is distinct from 'disposable_local_only'
    or not exists (select 1 from organizations where id = demo_org and name = 'Fort McMurray Oil Sands Demo') then
    raise exception 'Final signoff fixture requires the isolated CI demo database';
  end if;
  for attempt in 0..1 loop
    insert into assets(organization_id, name, tag)
      values(demo_org, 'Synthetic final signoff ' || attempt, 'CI-SIGNOFF-' || attempt)
      returning id into target;
    update asset_onboarding_items i
      set status = 'human_provided', value = '{"summary":"Synthetic prerequisite for final signoff test"}'
      from onboarding_requirements r
      where i.asset_id = target and i.requirement_key = r.key and r.required_for_golive;
    update asset_onboarding_items set status = 'human_required', value = null
      where asset_id = target and requirement_key = 's19_asset_owner';
    if not found then raise exception 'Asset owner requirement was not seeded'; end if;
  end loop;
end
$fixture$;
commit;

\ir asset-commissioning-evidence.sql
