-- Extend the existing append-only Data Steward records. A review covers only
-- an offline package fingerprint. It is never authority to execute an SAP write.
alter table public.data_steward_review_assignments
  add column if not exists draft_sha256 text check (draft_sha256 ~ '^[0-9a-f]{64}$'),
  add column if not exists draft_domain_version integer;
create unique index if not exists one_master_draft_per_assessment
  on public.data_steward_review_assignments(assessment_id) where draft_sha256 is not null;

create or replace function public.review_master_draft(
 p_assessment_id uuid,p_action text,p_sha256 text,p_reviewer uuid,p_note text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
 v_org uuid:=public.app_current_org();
 v_uid uuid:=auth.uid();
 a public.data_steward_assessments%rowtype;
 r public.data_steward_review_assignments%rowtype;
 d public.data_steward_dispositions%rowtype;
 v_version int;
 v_key constant text:='master_draft_v1';
 v_status text;
begin
 if v_org is null or v_uid is null or not coalesce(public.data_governance_human_role_allowed(),false)
 then return jsonb_build_object('error','authority required'); end if;
 if p_action is null or p_action not in ('assign','accept','reject','check') or
    p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$'
 then return jsonb_build_object('error','invalid request'); end if;
 if p_action<>'check' and coalesce(length(btrim(p_note)),0) not between 20 and 1000
 then return jsonb_build_object('error','review note must contain 20 to 1000 characters'); end if;
 select * into a from public.data_steward_assessments
  where organization_id=v_org and id=p_assessment_id for update;
 if not found then return jsonb_build_object('error','assessment unavailable');end if;
 select version into v_version from public.data_domains
  where organization_id=v_org and id=a.data_domain_id for share;
 if not found then return jsonb_build_object('error','domain unavailable');end if;
 select * into r from public.data_steward_review_assignments
  where organization_id=v_org and assessment_id=a.id and draft_sha256 is not null;
 if p_action='assign' then
   if a.created_by<>v_uid then return jsonb_build_object('error','author required');end if;
   if r.id is not null then return jsonb_build_object('error','already assigned');end if;
   if p_reviewer=v_uid or not exists(select 1 from public.user_profiles u where
     u.organization_id=v_org and u.id=p_reviewer and u.role in ('reliability_engineer','maintenance_manager','admin'))
   then return jsonb_build_object('error','invalid reviewer');end if;
   perform set_config('app.data_steward_record_write','granted',true);
   insert into public.data_steward_review_assignments
    (organization_id,assessment_id,assigned_to,assigned_by,due_date,assignment_note,draft_sha256,draft_domain_version)
    values(v_org,a.id,p_reviewer,v_uid,current_date+7,btrim(p_note),p_sha256,v_version) returning * into r;
   v_status:='pending';
 else
   if r.id is null or r.draft_sha256<>p_sha256 then return jsonb_build_object('error','draft mismatch');end if;
   if v_uid not in (r.assigned_to,r.assigned_by) or
      (p_action<>'check' and (r.assigned_to<>v_uid or v_uid=a.created_by or v_uid=r.assigned_by))
   then return jsonb_build_object('error','assigned reviewer required');end if;
   if r.draft_domain_version is distinct from v_version then return jsonb_build_object('error','domain changed');end if;
   select * into d from public.data_steward_dispositions where organization_id=v_org and assessment_id=a.id and finding_key=v_key;
   if d.id is null and current_date>r.due_date then return jsonb_build_object('error','assignment expired');end if;
   if p_action='check' then
     return jsonb_build_object('status',coalesce(d.disposition,'pending'),'dueDate',r.due_date,
       'reviewer',r.assigned_to,'note',d.note,'assignmentNote',r.assignment_note,'sha256',r.draft_sha256);
   end if;
   if d.id is not null then return jsonb_build_object('error','already reviewed');end if;
   v_status:=case p_action when 'accept' then 'accepted' else 'rejected' end;
   perform set_config('app.data_steward_record_write','granted',true);
   insert into public.data_steward_dispositions
     (organization_id,assessment_id,finding_key,disposition,note,evidence_reference,reviewed_by)
     values(v_org,a.id,v_key,v_status,btrim(p_note),'sha256:'||p_sha256,v_uid) returning * into d;
 end if;
 perform set_config('app.data_steward_record_write','',true);
 insert into public.audit_events(organization_id,entity_type,actor,event_data)
 values(v_org,'data_steward_review',public.app_current_role(),jsonb_build_object(
  'action','master_draft_'||v_status,'actor_id',v_uid,'assessment_id',a.id,'assignment_id',r.id,
  'disposition_id',d.id,'sha256',p_sha256,'domain_version',v_version,'reviewer_id',r.assigned_to));
 return jsonb_build_object('status',v_status,'sha256',p_sha256,'reviewer',r.assigned_to,'dueDate',r.due_date);
exception when unique_violation then
 return jsonb_build_object('error','use a fresh Data Steward assessment for this review');
end $$;
revoke all on function public.review_master_draft(uuid,text,text,uuid,text) from public,anon;
grant execute on function public.review_master_draft(uuid,text,text,uuid,text) to authenticated;
notify pgrst,'reload schema';
