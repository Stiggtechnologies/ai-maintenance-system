-- A retry of the same form submission returns the original receipt.
-- Older clients omit the key and retain their original insert behavior.
alter table public.pilot_intake_requests
  add column if not exists submission_key uuid,
  add column if not exists submission_fingerprint bytea;

create unique index if not exists pilot_intake_submission_key
  on public.pilot_intake_requests (submission_key) where submission_key is not null;

create or replace function public.submit_pilot_intake_request(request jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  request_id uuid;
  retry_key uuid := (request->>'submission_key')::uuid;
  fingerprint bytea := sha256(convert_to((request - 'submission_key')::text, 'UTF8'));
  clean_email text := lower(trim(request->>'email'));
begin
  if length(trim(coalesce(request->>'name', ''))) < 2 then
    raise exception 'Name is required';
  end if;

  if clean_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' then
    raise exception 'Valid work email is required';
  end if;

  if length(trim(coalesce(request->>'company', ''))) < 2 then
    raise exception 'Company is required';
  end if;

  if length(trim(coalesce(request->>'asset_scope', ''))) < 2 then
    raise exception 'Asset or system scope is required';
  end if;

  if length(trim(coalesce(request->>'primary_pain', ''))) < 2 then
    raise exception 'Primary reliability pain is required';
  end if;

  insert into public.pilot_intake_requests (
    submission_key, submission_fingerprint,
    name,
    email,
    company,
    role,
    industry,
    asset_scope,
    system_of_record,
    history_available,
    primary_pain,
    data_readiness,
    security_need,
    commercial_model,
    notes,
    notification_status,
    source_path
  )
  values (
    retry_key, case when retry_key is not null then fingerprint end,
    left(trim(request->>'name'), 160),
    left(clean_email, 254),
    left(trim(request->>'company'), 180),
    left(trim(coalesce(request->>'role', '')), 120),
    left(trim(coalesce(request->>'industry', '')), 120),
    left(trim(request->>'asset_scope'), 240),
    left(trim(coalesce(request->>'system_of_record', '')), 140),
    left(trim(coalesce(request->>'history_available', '')), 180),
    left(trim(request->>'primary_pain'), 240),
    left(trim(coalesce(request->>'data_readiness', 'To be confirmed during assessment scoping')), 160),
    left(trim(coalesce(request->>'security_need', 'Governed data-transfer method to be agreed after scope confirmation')), 160),
    left(trim(coalesce(request->>'commercial_model', 'Reliability Intelligence Assessment - Standard - US$35,000')), 160),
    left(trim(coalesce(request->>'notes', '')), 3000),
    'queued',
    left(trim(coalesce(request->>'source_path', '/pilot/reliability')), 240)
  )
  on conflict (submission_key) where submission_key is not null do nothing
  returning id into request_id;

  if request_id is null then
    select id into strict request_id from public.pilot_intake_requests
     where submission_key = retry_key and submission_fingerprint = fingerprint;
  end if;

  return request_id;
end;
$$;
