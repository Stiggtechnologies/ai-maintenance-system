#!/usr/bin/env bash
# Isolated database. No connections to a configured Supabase service.
set -euo pipefail
export LC_ALL=C
cd "$(dirname "$0")/.."
temp=$(mktemp -d /tmp/syncai-draft.XXXXXXXX)
trap 'pg_ctl -D "$temp/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$temp"' EXIT
initdb -A trust -U postgres -D "$temp/db" >/dev/null
pg_ctl -D "$temp/db" -o "-k $temp -h ''" -l "$temp/log" -w start >/dev/null
steward=supabase/migrations/20270101200000_data_steward_agent.sql
{
cat <<'SQL'
create role authenticated;
create role anon;
create schema auth;
create table auth.users(id uuid primary key);
create table organizations(id uuid primary key);
create table data_domains(id bigint primary key,organization_id uuid,version int);
create table agent_runs(id uuid primary key);
create table user_profiles(id uuid primary key, organization_id uuid,role text);
create table audit_events(organization_id uuid,entity_type text,actor text,event_data jsonb);
create function auth.uid() returns uuid language sql as $$ select current_setting('test.user_id')::uuid $$;
create function app_current_org() returns uuid language sql security definer as $$ select organization_id from user_profiles where id=auth.uid() $$;
create function app_current_role() returns text language sql security definer as $$ select role from user_profiles where id=auth.uid() $$;
SQL
sed -n '/^create or replace function public.data_governance_human_role_allowed()/,/^grant execute on function public.data_governance_human_role_allowed()/p' "$steward"
sed -n '/^create table if not exists public.data_steward_assessments (/,/^-- Preserve every existing retained-run writer/p' "$steward"
cat supabase/migrations/*_master_draft_review.sql
cat <<'SQL'
insert into organizations values (md5('org')::uuid),(md5('other')::uuid);
insert into auth.users select md5(i::text)::uuid from generate_series(1,6) i;
insert into user_profiles select md5(i::text)::uuid, md5(case when i=4 then 'other' else 'org' end)::uuid,
case when i=3 then 'technician' else 'maintenance_manager' end from generate_series(1,6) i;
insert into data_domains values (1,md5('org')::uuid,1);
insert into agent_runs select md5(i::text)::uuid from generate_series(1,5) i;
select set_config('app.data_steward_record_write','granted',false);
insert into data_steward_assessments(organization_id,id,agent_run_id,data_domain_id,source_snapshot,facts,findings,limitations,created_by)
select md5('org')::uuid,id,id,1,'{}','{}','[]','[]',md5('1')::uuid from agent_runs;
insert into data_steward_review_assignments(organization_id,assessment_id,assigned_to,assigned_by,due_date,assignment_note,draft_sha256,draft_domain_version)
values(md5('org')::uuid,md5('4')::uuid,md5('2')::uuid,md5('1')::uuid,current_date-1,'Expired assignment fixture',repeat('e',64),1);
select set_config('app.data_steward_record_write','',false);
set role authenticated;
do $test$
declare r jsonb; t record;
begin
 for t in select * from (values
 (2,4,'accept',2,'e','assignment expired'),
 (1,1,'assign',2,'x','invalid request'),
 (1,1,'assign',1,'a','invalid reviewer'),
 (1,1,'assign',4,'a','invalid reviewer'),
 (1,1,'assign',3,'a','invalid reviewer'),
 (3,1,'assign',2,'a','authority required'),
 (4,1,'assign',2,'a','assessment unavailable'),
 (2,1,'assign',5,'a','author required'),
 (1,1,'assign',2,'a','pending'),
 (1,1,'assign',5,'a','already assigned'),
 (1,1,'accept',2,'a','assigned reviewer required'),
 (5,1,'accept',2,'a','assigned reviewer required'),
 (2,1,'check',2,'b','draft mismatch'),
 (2,1,'check',2,'a','pending'),
 (2,1,'accept',2,'b','draft mismatch'),
 (2,1,'accept',2,'a','accepted'),
 (1,1,'check',2,'a','accepted'),
 (2,1,'reject',2,'a','already reviewed'),
 (1,2,'assign',2,'b','pending'),
 (2,2,'reject',2,'b','rejected'),
 (1,3,'assign',2,'c','pending')
 ) q(actor,assessment,action,reviewer,digest,want) loop
 perform set_config('test.user_id',md5(t.actor::text),true);
 r:=public.review_master_draft(md5(t.assessment::text)::uuid,t.action,repeat(t.digest,64),md5(t.reviewer::text)::uuid,'Test review of mapped data package');
 if coalesce(r->>'error',r->>'status','')<>t.want then raise exception 'expected % got %',t,r;end if;
 end loop;
 perform set_config('test.user_id',md5('4'),true);
 if exists(select 1 from data_steward_review_assignments) then raise exception 'tenant leak';end if;
 begin
 update data_steward_review_assignments set draft_sha256=repeat('b',64);
 raise exception 'unexpected update permission';
 exception when insufficient_privilege then null;end;
end $test$;
reset role;
update data_domains set version=2;
set role authenticated;
do $test$
begin
 perform set_config('test.user_id',md5('2'),true);
 if (public.review_master_draft(md5('3')::uuid,'accept',repeat('c',64),null,'Test domain change invalidation')->>'error') is distinct from 'domain changed'
 then raise exception 'accepted stale domain';end if;
end $test$;
reset role;
do $$ begin
 if (select count(*) from audit_events)<>5 or (select count(*) from data_steward_dispositions)<>2 then raise exception 'incorrect receipts';end if;
end $$;
SQL
} | psql -X -q -v ON_ERROR_STOP=1 -h "$temp" -U postgres -d postgres
echo 'Master draft review checks passed'
if [[ "${1:-}" = --browser ]]; then
  node scripts/master-draft-browser.mjs "$temp"
fi
