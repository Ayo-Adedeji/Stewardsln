-- ============================================================================
-- Light Nation Church Attendance Management System
-- Migration: Custom Forms Module & Multi-Department Access Control
-- ============================================================================
-- Standalone extension for flexible, department-aware custom data collection
-- forms. Completely isolated from attendance_sessions and attendance_records.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Multi-Department Administrator Assignments
-- ----------------------------------------------------------------------------
-- Allows Super Admins to assign administrators/coordinators to one or more
-- church departments without altering existing admin_profiles security triggers.

create table if not exists public.admin_department_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  admin_id uuid not null references public.admin_profiles(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  assigned_by uuid references public.admin_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (admin_id, department_id)
);

create index if not exists idx_admin_dept_assignments_org
  on public.admin_department_assignments(organization_id);
create index if not exists idx_admin_dept_assignments_admin
  on public.admin_department_assignments(admin_id);
create index if not exists idx_admin_dept_assignments_dept
  on public.admin_department_assignments(department_id);

alter table public.admin_department_assignments enable row level security;

drop policy if exists "Staff can view department assignments in their org" on public.admin_department_assignments;
create policy "Staff can view department assignments in their org"
  on public.admin_department_assignments for select
  to authenticated
  using (
    organization_id = public.current_user_org_id()
    and public.current_user_is_staff()
  );

drop policy if exists "Super admins can insert department assignments" on public.admin_department_assignments;
create policy "Super admins can insert department assignments"
  on public.admin_department_assignments for insert
  to authenticated
  with check (
    organization_id = public.current_user_org_id()
    and public.current_user_role() = 'super_admin'
  );

drop policy if exists "Super admins can delete department assignments" on public.admin_department_assignments;
create policy "Super admins can delete department assignments"
  on public.admin_department_assignments for delete
  to authenticated
  using (
    organization_id = public.current_user_org_id()
    and public.current_user_role() = 'super_admin'
  );

-- Atomic RPC for Super Admins to update an administrator's assigned departments
create or replace function public.set_admin_departments(
  p_admin_id uuid,
  p_department_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.current_user_org_id();
  v_role text := public.current_user_role();
  v_target public.admin_profiles%rowtype;
  v_dept_id uuid;
  v_clean_ids uuid[] := '{}';
begin
  if v_org_id is null or v_role <> 'super_admin' then
    raise exception 'Only an active Super Administrator can assign departments to team members.';
  end if;

  select * into v_target
  from public.admin_profiles
  where id = p_admin_id
    and organization_id = v_org_id;

  if not found then
    raise exception 'Administrator not found in your organization.';
  end if;

  if p_department_ids is not null then
    for v_dept_id in select distinct unnest(p_department_ids) loop
      if exists (
        select 1 from public.departments
        where id = v_dept_id
          and organization_id = v_org_id
      ) then
        v_clean_ids := array_append(v_clean_ids, v_dept_id);
      end if;
    end loop;
  end if;

  delete from public.admin_department_assignments
  where admin_id = p_admin_id
    and organization_id = v_org_id;

  if coalesce(array_length(v_clean_ids, 1), 0) > 0 then
    insert into public.admin_department_assignments (
      organization_id,
      admin_id,
      department_id,
      assigned_by
    )
    select v_org_id, p_admin_id, d_id, auth.uid()
    from unnest(v_clean_ids) as d_id
    on conflict (admin_id, department_id) do nothing;
  end if;

  return jsonb_build_object(
    'status', 'updated',
    'adminId', p_admin_id,
    'departmentIds', to_jsonb(v_clean_ids)
  );
end;
$$;

revoke all on function public.set_admin_departments(uuid, uuid[]) from public, anon;
grant execute on function public.set_admin_departments(uuid, uuid[]) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Custom Forms Tables
-- ----------------------------------------------------------------------------

create table if not exists public.custom_forms (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  description text not null default '',
  instructions text not null default '',
  intro_text text not null default '',
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) between 1 and 120),
  status text not null default 'draft' check (status in ('draft', 'published', 'closed', 'archived')),
  visibility text not null default 'all_admins' check (visibility in ('all_admins', 'owning_department', 'selected_departments')),
  owning_department_id uuid references public.departments(id) on delete set null,
  settings jsonb not null default jsonb_build_object(
    'allowMultipleSubmissions', true,
    'opensAt', null,
    'closesAt', null,
    'confirmationMessage', 'Thank you! Your response has been recorded.',
    'isEnabled', true,
    'allowResponseEditing', false
  ),
  submission_count integer not null default 0 check (submission_count >= 0),
  created_by uuid references public.admin_profiles(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  closed_at timestamptz,
  archived_at timestamptz
);

create table if not exists public.custom_form_department_access (
  form_id uuid not null references public.custom_forms(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (form_id, department_id)
);

create table if not exists public.custom_form_fields (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.custom_forms(id) on delete cascade,
  field_key text not null check (field_key ~ '^[a-z][a-z0-9_]{0,63}$'),
  label text not null check (char_length(trim(label)) between 1 and 160),
  field_type text not null check (field_type in (
    'short_text',
    'long_text',
    'email',
    'phone',
    'number',
    'dropdown',
    'radio',
    'checkboxes',
    'date',
    'time',
    'datetime',
    'yes_no',
    'single_choice'
  )),
  description text not null default '',
  placeholder text not null default '',
  is_required boolean not null default false,
  options jsonb not null default '[]'::jsonb,
  validation_rules jsonb not null default '{}'::jsonb,
  display_order integer not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (form_id, field_key)
);

create table if not exists public.custom_form_submissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  form_id uuid not null references public.custom_forms(id) on delete cascade,
  responses jsonb not null default '{}'::jsonb,
  field_snapshot jsonb not null default '[]'::jsonb,
  respondent_fingerprint text,
  edit_token_hash text,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.custom_form_rate_limits (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.custom_forms(id) on delete cascade,
  bucket_key text not null,
  request_count integer not null default 1,
  window_start timestamptz not null default now(),
  unique (form_id, bucket_key)
);

-- Indexes
create index if not exists idx_custom_forms_org_status
  on public.custom_forms(organization_id, status, created_at desc);
create index if not exists idx_custom_forms_org_dept
  on public.custom_forms(organization_id, owning_department_id);
create index if not exists idx_custom_forms_created_by
  on public.custom_forms(created_by);
create index if not exists idx_custom_form_fields_form_order
  on public.custom_form_fields(form_id, is_archived, display_order);
create index if not exists idx_custom_form_submissions_form_submitted
  on public.custom_form_submissions(form_id, submitted_at desc);
create index if not exists idx_custom_form_submissions_org_submitted
  on public.custom_form_submissions(organization_id, submitted_at desc);
create index if not exists idx_custom_form_submissions_fingerprint
  on public.custom_form_submissions(form_id, respondent_fingerprint)
  where respondent_fingerprint is not null;
create index if not exists idx_custom_form_rate_limits_window
  on public.custom_form_rate_limits(window_start);

-- ----------------------------------------------------------------------------
-- 3. Slug Helpers & Triggers
-- ----------------------------------------------------------------------------

create or replace function public.ln_slugify_form_title(p_title text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_slug text;
begin
  v_slug := lower(trim(coalesce(p_title, '')));
  v_slug := regexp_replace(v_slug, '[^a-z0-9]+', '-', 'g');
  v_slug := regexp_replace(v_slug, '^-+|-+$', '', 'g');
  if v_slug = '' then
    v_slug := 'custom-form';
  end if;
  return left(v_slug, 90);
end;
$$;

create or replace function public.ln_generate_unique_custom_form_slug(
  p_title text,
  p_exclude_id uuid default null
)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_base text := public.ln_slugify_form_title(p_title);
  v_candidate text := v_base;
  v_suffix integer := 2;
begin
  loop
    exit when not exists (
      select 1
      from public.custom_forms f
      where f.slug = v_candidate
        and (p_exclude_id is null or f.id <> p_exclude_id)
    );
    v_candidate := left(v_base, 80) || '-' || v_suffix::text;
    v_suffix := v_suffix + 1;
    if v_suffix > 500 then
      v_candidate := left(v_base, 72) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
      exit;
    end if;
  end loop;
  return v_candidate;
end;
$$;

drop trigger if exists trg_custom_forms_updated_at on public.custom_forms;
create trigger trg_custom_forms_updated_at
  before update on public.custom_forms
  for each row execute function public.set_updated_at();

drop trigger if exists trg_custom_form_fields_updated_at on public.custom_form_fields;
create trigger trg_custom_form_fields_updated_at
  before update on public.custom_form_fields
  for each row execute function public.set_updated_at();

drop trigger if exists trg_custom_form_submissions_updated_at on public.custom_form_submissions;
create trigger trg_custom_form_submissions_updated_at
  before update on public.custom_form_submissions
  for each row execute function public.set_updated_at();

create or replace function public.ln_prepare_custom_form()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_creator_name text;
begin
  new.title := trim(regexp_replace(coalesce(new.title, ''), '\s+', ' ', 'g'));
  new.description := coalesce(new.description, '');
  new.instructions := coalesce(new.instructions, '');
  new.intro_text := coalesce(new.intro_text, '');

  if tg_op = 'INSERT' then
    if new.created_by is null and auth.uid() is not null then
      new.created_by := auth.uid();
    end if;

    if coalesce(trim(new.created_by_name), '') = '' and new.created_by is not null then
      select full_name into v_creator_name
      from public.admin_profiles
      where id = new.created_by;
      new.created_by_name := coalesce(v_creator_name, '');
    end if;

    if coalesce(trim(new.slug), '') = '' then
      new.slug := public.ln_generate_unique_custom_form_slug(new.title, null);
    else
      new.slug := public.ln_generate_unique_custom_form_slug(new.slug, null);
    end if;

    if new.status = 'published' and new.published_at is null then
      new.published_at := now();
    end if;
  else
    if new.slug is distinct from old.slug then
      if coalesce(trim(new.slug), '') = '' then
        new.slug := old.slug;
      else
        new.slug := public.ln_generate_unique_custom_form_slug(new.slug, old.id);
      end if;
    end if;

    if new.status = 'published' and old.status <> 'published' then
      new.published_at := coalesce(old.published_at, now());
      new.closed_at := null;
    elsif new.status = 'closed' and old.status <> 'closed' then
      new.closed_at := now();
    elsif new.status = 'archived' and old.status <> 'archived' then
      new.archived_at := now();
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prepare_custom_form on public.custom_forms;
create trigger trg_prepare_custom_form
  before insert or update on public.custom_forms
  for each row execute function public.ln_prepare_custom_form();

create or replace function public.ln_sync_custom_form_submission_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.custom_forms
    set submission_count = (
      select count(*)::integer
      from public.custom_form_submissions
      where form_id = new.form_id
    )
    where id = new.form_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.custom_forms
    set submission_count = (
      select count(*)::integer
      from public.custom_form_submissions
      where form_id = old.form_id
    )
    where id = old.form_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_sync_custom_form_submission_count on public.custom_form_submissions;
create trigger trg_sync_custom_form_submission_count
  after insert or delete on public.custom_form_submissions
  for each row execute function public.ln_sync_custom_form_submission_count();

-- ----------------------------------------------------------------------------
-- 4. Multi-Department Access Control & RLS Policies
-- ----------------------------------------------------------------------------

create or replace function public.ln_can_access_custom_form(p_form_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.current_user_org_id();
  v_role text := public.current_user_role();
  v_uid uuid := auth.uid();
  v_form public.custom_forms%rowtype;
begin
  if v_uid is null or v_org_id is null or not public.current_user_is_staff() then
    return false;
  end if;

  select * into v_form
  from public.custom_forms
  where id = p_form_id;

  if not found or v_form.organization_id <> v_org_id then
    return false;
  end if;

  -- Super Admins have full access across all departments
  if v_role = 'super_admin' then
    return true;
  end if;

  -- Form creator always retains access to forms they created
  if v_form.created_by = v_uid then
    return true;
  end if;

  if v_form.visibility = 'all_admins' then
    return true;
  end if;

  if v_form.visibility = 'owning_department' then
    return v_form.owning_department_id is not null and exists (
      select 1
      from public.admin_department_assignments ada
      where ada.admin_id = v_uid
        and ada.organization_id = v_org_id
        and ada.department_id = v_form.owning_department_id
    );
  end if;

  if v_form.visibility = 'selected_departments' then
    return exists (
      select 1
      from public.admin_department_assignments ada
      where ada.admin_id = v_uid
        and ada.organization_id = v_org_id
        and (
          ada.department_id = v_form.owning_department_id
          or exists (
            select 1
            from public.custom_form_department_access cfda
            where cfda.form_id = v_form.id
              and cfda.department_id = ada.department_id
          )
        )
    );
  end if;

  return false;
end;
$$;

create or replace function public.ln_can_create_custom_form(
  p_organization_id uuid,
  p_visibility text,
  p_owning_department_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.current_user_org_id();
  v_role text := public.current_user_role();
  v_uid uuid := auth.uid();
begin
  if v_uid is null or v_org_id is null or not public.current_user_is_staff() then
    return false;
  end if;

  if p_organization_id <> v_org_id then
    return false;
  end if;

  if v_role = 'super_admin' then
    return true;
  end if;

  if p_owning_department_id is not null then
    -- Non-super-admins may only set an owning department they are assigned to
    if not exists (
      select 1
      from public.admin_department_assignments ada
      where ada.admin_id = v_uid
        and ada.organization_id = v_org_id
        and ada.department_id = p_owning_department_id
    ) then
      return false;
    end if;
  elsif p_visibility = 'owning_department' then
    -- Owning-department visibility requires an owning department
    return false;
  end if;

  return true;
end;
$$;

grant execute on function public.ln_can_access_custom_form(uuid) to authenticated;
grant execute on function public.ln_can_create_custom_form(uuid, text, uuid) to authenticated;

alter table public.custom_forms enable row level security;
alter table public.custom_form_department_access enable row level security;
alter table public.custom_form_fields enable row level security;
alter table public.custom_form_submissions enable row level security;
alter table public.custom_form_rate_limits enable row level security;

-- custom_forms policies
drop policy if exists "Authorized staff can view custom forms" on public.custom_forms;
create policy "Authorized staff can view custom forms"
  on public.custom_forms for select
  to authenticated
  using (public.ln_can_access_custom_form(id));

drop policy if exists "Authorized staff can create custom forms" on public.custom_forms;
create policy "Authorized staff can create custom forms"
  on public.custom_forms for insert
  to authenticated
  with check (
    public.ln_can_create_custom_form(organization_id, visibility, owning_department_id)
  );

drop policy if exists "Authorized staff can update custom forms" on public.custom_forms;
create policy "Authorized staff can update custom forms"
  on public.custom_forms for update
  to authenticated
  using (public.ln_can_access_custom_form(id))
  with check (
    organization_id = public.current_user_org_id()
    and public.current_user_is_staff()
  );

drop policy if exists "Authorized staff can delete custom forms" on public.custom_forms;
create policy "Authorized staff can delete custom forms"
  on public.custom_forms for delete
  to authenticated
  using (public.ln_can_access_custom_form(id));

-- custom_form_department_access policies
drop policy if exists "Authorized staff can view form department access" on public.custom_form_department_access;
create policy "Authorized staff can view form department access"
  on public.custom_form_department_access for select
  to authenticated
  using (public.ln_can_access_custom_form(form_id));

drop policy if exists "Authorized staff can manage form department access" on public.custom_form_department_access;
create policy "Authorized staff can manage form department access"
  on public.custom_form_department_access for all
  to authenticated
  using (public.ln_can_access_custom_form(form_id))
  with check (public.ln_can_access_custom_form(form_id));

-- custom_form_fields policies
drop policy if exists "Authorized staff can view custom form fields" on public.custom_form_fields;
create policy "Authorized staff can view custom form fields"
  on public.custom_form_fields for select
  to authenticated
  using (public.ln_can_access_custom_form(form_id));

drop policy if exists "Authorized staff can manage custom form fields" on public.custom_form_fields;
create policy "Authorized staff can manage custom form fields"
  on public.custom_form_fields for all
  to authenticated
  using (public.ln_can_access_custom_form(form_id))
  with check (public.ln_can_access_custom_form(form_id));

-- custom_form_submissions policies (NO public SELECT/INSERT/UPDATE; public goes through validated RPCs)
drop policy if exists "Authorized staff can view custom form submissions" on public.custom_form_submissions;
create policy "Authorized staff can view custom form submissions"
  on public.custom_form_submissions for select
  to authenticated
  using (public.ln_can_access_custom_form(form_id));

drop policy if exists "Authorized staff can delete custom form submissions" on public.custom_form_submissions;
create policy "Authorized staff can delete custom form submissions"
  on public.custom_form_submissions for delete
  to authenticated
  using (public.ln_can_access_custom_form(form_id));

-- custom_form_rate_limits: no direct client policies (accessed only via SECURITY DEFINER RPCs)

-- ----------------------------------------------------------------------------
-- 5. Atomic Form + Fields Save RPC
-- ----------------------------------------------------------------------------

create or replace function public.save_custom_form_with_fields(
  p_form_id uuid default null,
  p_title text default '',
  p_description text default '',
  p_instructions text default '',
  p_intro_text text default '',
  p_slug text default null,
  p_status text default 'draft',
  p_visibility text default 'all_admins',
  p_owning_department_id uuid default null,
  p_selected_department_ids uuid[] default '{}',
  p_settings jsonb default '{}'::jsonb,
  p_fields jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.current_user_org_id();
  v_role text := public.current_user_role();
  v_uid uuid := auth.uid();
  v_form public.custom_forms%rowtype;
  v_clean_title text := trim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_settings jsonb;
  v_opens_at timestamptz;
  v_closes_at timestamptz;
  v_field jsonb;
  v_field_key text;
  v_field_type text;
  v_field_label text;
  v_incoming_keys text[] := '{}';
  v_has_submissions boolean := false;
  v_order integer := 0;
  v_opts jsonb;
  v_rules jsonb;
  v_dept_id uuid;
  v_creator_name text := '';
begin
  if v_uid is null or v_org_id is null or not public.current_user_is_staff() then
    raise exception 'Only authorized Light Nation administrators can manage custom forms.';
  end if;

  if char_length(v_clean_title) < 1 or char_length(v_clean_title) > 160 then
    raise exception 'Form title must be between 1 and 160 characters.';
  end if;

  if p_status not in ('draft', 'published', 'closed', 'archived') then
    raise exception 'Invalid form status.';
  end if;

  if p_visibility not in ('all_admins', 'owning_department', 'selected_departments') then
    raise exception 'Invalid form visibility setting.';
  end if;

  if p_owning_department_id is not null and not exists (
    select 1 from public.departments
    where id = p_owning_department_id and organization_id = v_org_id
  ) then
    raise exception 'Selected owning department does not exist in your organization.';
  end if;

  if p_visibility = 'owning_department' and p_owning_department_id is null then
    raise exception 'Please select an owning department when visibility is restricted to the owning department.';
  end if;

  if p_visibility = 'selected_departments'
    and coalesce(array_length(p_selected_department_ids, 1), 0) = 0
    and p_owning_department_id is null then
    raise exception 'Please select at least one department for department-restricted visibility.';
  end if;

  if jsonb_typeof(coalesce(p_fields, '[]'::jsonb)) <> 'array' then
    raise exception 'Form fields must be provided as an array.';
  end if;

  if jsonb_array_length(coalesce(p_fields, '[]'::jsonb)) > 60 then
    raise exception 'A custom form can contain at most 60 questions.';
  end if;

  if p_status = 'published' and jsonb_array_length(coalesce(p_fields, '[]'::jsonb)) < 1 then
    raise exception 'Add at least one question before publishing a custom form.';
  end if;

  -- Validate settings & date range
  v_settings := jsonb_build_object(
    'allowMultipleSubmissions', coalesce((p_settings ->> 'allowMultipleSubmissions')::boolean, true),
    'opensAt', case when nullif(trim(coalesce(p_settings ->> 'opensAt', '')), '') is not null then (p_settings ->> 'opensAt')::timestamptz else null end,
    'closesAt', case when nullif(trim(coalesce(p_settings ->> 'closesAt', '')), '') is not null then (p_settings ->> 'closesAt')::timestamptz else null end,
    'confirmationMessage', coalesce(nullif(trim(coalesce(p_settings ->> 'confirmationMessage', '')), ''), 'Thank you! Your response has been recorded.'),
    'isEnabled', coalesce((p_settings ->> 'isEnabled')::boolean, true),
    'allowResponseEditing', coalesce((p_settings ->> 'allowResponseEditing')::boolean, false)
  );

  v_opens_at := (v_settings ->> 'opensAt')::timestamptz;
  v_closes_at := (v_settings ->> 'closesAt')::timestamptz;

  if v_opens_at is not null and v_closes_at is not null and v_closes_at <= v_opens_at then
    raise exception 'Form closing date and time must be after the opening date and time.';
  end if;

  if p_form_id is null then
    if not public.ln_can_create_custom_form(v_org_id, p_visibility, p_owning_department_id) then
      raise exception 'You can only assign an owning department that you belong to.';
    end if;

    select full_name into v_creator_name
    from public.admin_profiles
    where id = v_uid;

    insert into public.custom_forms (
      organization_id,
      title,
      description,
      instructions,
      intro_text,
      slug,
      status,
      visibility,
      owning_department_id,
      settings,
      created_by,
      created_by_name
    ) values (
      v_org_id,
      v_clean_title,
      coalesce(p_description, ''),
      coalesce(p_instructions, ''),
      coalesce(p_intro_text, ''),
      coalesce(nullif(trim(coalesce(p_slug, '')), ''), public.ln_generate_unique_custom_form_slug(v_clean_title, null)),
      p_status,
      p_visibility,
      p_owning_department_id,
      v_settings,
      v_uid,
      coalesce(v_creator_name, '')
    )
    returning * into v_form;
  else
    if not public.ln_can_access_custom_form(p_form_id) then
      raise exception 'You do not have permission to edit this custom form.';
    end if;

    select * into v_form from public.custom_forms where id = p_form_id;
    if not found then
      raise exception 'Custom form not found.';
    end if;

    if v_role <> 'super_admin'
      and p_owning_department_id is distinct from v_form.owning_department_id
      and p_owning_department_id is not null
      and not exists (
        select 1 from public.admin_department_assignments ada
        where ada.admin_id = v_uid
          and ada.organization_id = v_org_id
          and ada.department_id = p_owning_department_id
      ) then
      raise exception 'You can only transfer form ownership to a department you are assigned to.';
    end if;

    update public.custom_forms
    set
      title = v_clean_title,
      description = coalesce(p_description, ''),
      instructions = coalesce(p_instructions, ''),
      intro_text = coalesce(p_intro_text, ''),
      slug = case
        when v_form.status = 'draft' and nullif(trim(coalesce(p_slug, '')), '') is not null
          then trim(p_slug)
        else v_form.slug
      end,
      status = p_status,
      visibility = p_visibility,
      owning_department_id = p_owning_department_id,
      settings = v_settings
    where id = p_form_id
    returning * into v_form;
  end if;

  -- Sync selected departments access
  delete from public.custom_form_department_access where form_id = v_form.id;
  if p_visibility = 'selected_departments' and p_selected_department_ids is not null then
    for v_dept_id in select distinct unnest(p_selected_department_ids) loop
      if exists (
        select 1 from public.departments
        where id = v_dept_id and organization_id = v_org_id
      ) then
        insert into public.custom_form_department_access (form_id, department_id)
        values (v_form.id, v_dept_id)
        on conflict do nothing;
      end if;
    end loop;
  end if;

  -- Validate and upsert fields
  v_order := 0;
  for v_field in select value from jsonb_array_elements(coalesce(p_fields, '[]'::jsonb)) loop
    v_field_key := trim(coalesce(v_field ->> 'fieldKey', ''));
    if v_field_key = '' then
      v_field_key := 'field_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    end if;

    if v_field_key !~ '^[a-z][a-z0-9_]{0,63}$' then
      raise exception 'Invalid field key "%". Keys must start with a lowercase letter and contain only lowercase letters, numbers, and underscores.', v_field_key;
    end if;

    if v_field_key = any(v_incoming_keys) then
      raise exception 'Duplicate field key "%".', v_field_key;
    end if;
    v_incoming_keys := array_append(v_incoming_keys, v_field_key);

    v_field_type := trim(coalesce(v_field ->> 'fieldType', 'short_text'));
    if v_field_type not in (
      'short_text', 'long_text', 'email', 'phone', 'number',
      'dropdown', 'radio', 'checkboxes', 'date', 'time', 'datetime',
      'yes_no', 'single_choice'
    ) then
      raise exception 'Unsupported field type "%".', v_field_type;
    end if;

    v_field_label := trim(coalesce(v_field ->> 'label', ''));
    if char_length(v_field_label) < 1 or char_length(v_field_label) > 160 then
      raise exception 'Every question must have a label between 1 and 160 characters.';
    end if;

    v_opts := coalesce(v_field -> 'options', '[]'::jsonb);
    if v_field_type in ('dropdown', 'radio', 'checkboxes', 'single_choice') then
      if jsonb_typeof(v_opts) <> 'array' or jsonb_array_length(v_opts) < 1 then
        raise exception 'Question "%" requires at least one option.', v_field_label;
      end if;
    else
      v_opts := '[]'::jsonb;
    end if;

    v_rules := coalesce(v_field -> 'validationRules', '{}'::jsonb);
    if jsonb_typeof(v_rules) <> 'object' then
      v_rules := '{}'::jsonb;
    end if;

    insert into public.custom_form_fields (
      form_id,
      field_key,
      label,
      field_type,
      description,
      placeholder,
      is_required,
      options,
      validation_rules,
      display_order,
      is_archived
    ) values (
      v_form.id,
      v_field_key,
      v_field_label,
      v_field_type,
      coalesce(v_field ->> 'description', ''),
      coalesce(v_field ->> 'placeholder', ''),
      coalesce((v_field ->> 'isRequired')::boolean, false),
      v_opts,
      v_rules,
      v_order,
      false
    )
    on conflict (form_id, field_key) do update set
      label = excluded.label,
      field_type = excluded.field_type,
      description = excluded.description,
      placeholder = excluded.placeholder,
      is_required = excluded.is_required,
      options = excluded.options,
      validation_rules = excluded.validation_rules,
      display_order = excluded.display_order,
      is_archived = false;

    v_order := v_order + 1;
  end loop;

  -- Preserve historical field definitions if submissions already exist
  select exists(
    select 1 from public.custom_form_submissions where form_id = v_form.id
  ) into v_has_submissions;

  if v_has_submissions then
    update public.custom_form_fields
    set is_archived = true
    where form_id = v_form.id
      and not (field_key = any(v_incoming_keys));
  else
    delete from public.custom_form_fields
    where form_id = v_form.id
      and not (field_key = any(v_incoming_keys));
  end if;

  return jsonb_build_object(
    'id', v_form.id,
    'slug', v_form.slug,
    'status', v_form.status,
    'publishedAt', v_form.published_at
  );
end;
$$;

revoke all on function public.save_custom_form_with_fields(uuid, text, text, text, text, text, text, text, uuid, uuid[], jsonb, jsonb) from public, anon;
grant execute on function public.save_custom_form_with_fields(uuid, text, text, text, text, text, text, text, uuid, uuid[], jsonb, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- 6. Availability & Server-Side Field Validation Helpers
-- ----------------------------------------------------------------------------

create or replace function public.ln_custom_form_availability(p_form public.custom_forms)
returns text
language plpgsql
stable
set search_path = public
as $$
declare
  v_enabled boolean := coalesce((p_form.settings ->> 'isEnabled')::boolean, true);
  v_opens_at timestamptz := nullif(trim(coalesce(p_form.settings ->> 'opensAt', '')), '')::timestamptz;
  v_closes_at timestamptz := nullif(trim(coalesce(p_form.settings ->> 'closesAt', '')), '')::timestamptz;
begin
  if p_form.status = 'draft' or p_form.status = 'archived' then
    return 'unavailable';
  end if;

  if p_form.status = 'closed' or not v_enabled then
    return 'closed';
  end if;

  if v_opens_at is not null and now() < v_opens_at then
    return 'not-open';
  end if;

  if v_closes_at is not null and now() >= v_closes_at then
    return 'closed';
  end if;

  return 'open';
end;
$$;

create or replace function public.ln_validate_custom_form_responses(
  p_form_id uuid,
  p_responses jsonb
)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_responses jsonb := coalesce(p_responses, '{}'::jsonb);
  v_field public.custom_form_fields%rowtype;
  v_raw jsonb;
  v_text text;
  v_num numeric;
  v_arr jsonb;
  v_item jsonb;
  v_clean jsonb;
  v_result jsonb := '{}'::jsonb;
  v_snapshot jsonb := '[]'::jsonb;
  v_min numeric;
  v_max numeric;
  v_min_len integer;
  v_max_len integer;
  v_min_date text;
  v_max_date text;
  v_active_keys text[] := '{}';
  v_key text;
begin
  if jsonb_typeof(v_responses) <> 'object' then
    raise exception 'Form responses must be submitted as an object.';
  end if;

  v_active_keys := coalesce(
    array(
      select field_key
      from public.custom_form_fields
      where form_id = p_form_id
        and is_archived = false
    ),
    '{}'::text[]
  );

  for v_key in select jsonb_object_keys(v_responses) loop
    if not (v_key = any(v_active_keys)) then
      raise exception 'Unknown form field "%".', v_key;
    end if;
  end loop;

  for v_field in
    select *
    from public.custom_form_fields
    where form_id = p_form_id
      and is_archived = false
    order by display_order asc, created_at asc
  loop
    v_snapshot := v_snapshot || jsonb_build_array(
      jsonb_build_object(
        'fieldKey', v_field.field_key,
        'label', v_field.label,
        'fieldType', v_field.field_type,
        'isRequired', v_field.is_required
      )
    );

    v_raw := v_responses -> v_field.field_key;
    v_clean := null;

    if v_raw is null or jsonb_typeof(v_raw) = 'null' then
      v_clean := null;

    elsif v_field.field_type = 'checkboxes' then
      if jsonb_typeof(v_raw) <> 'array' then
        raise exception '"%" must be a list of selected options.', v_field.label;
      end if;
      v_arr := '[]'::jsonb;
      for v_item in select value from jsonb_array_elements(v_raw) loop
        if jsonb_typeof(v_item) <> 'string'
          or not (v_field.options @> jsonb_build_array(v_item #>> '{}')) then
          raise exception 'Please select valid options for "%".', v_field.label;
        end if;
        if not (v_arr @> jsonb_build_array(v_item)) then
          v_arr := v_arr || jsonb_build_array(v_item);
        end if;
      end loop;
      if jsonb_array_length(v_arr) > 0 then
        v_clean := v_arr;
      end if;

    elsif v_field.field_type = 'yes_no' then
      if jsonb_typeof(v_raw) = 'boolean' then
        v_clean := to_jsonb(case when v_raw = 'true'::jsonb then 'yes' else 'no' end);
      elsif jsonb_typeof(v_raw) = 'string' and trim(v_raw #>> '{}') = '' then
        v_clean := null;
      elsif jsonb_typeof(v_raw) = 'string' and lower(trim(v_raw #>> '{}')) in ('yes', 'no') then
        v_clean := to_jsonb(lower(trim(v_raw #>> '{}')));
      else
        raise exception 'Please choose Yes or No for "%".', v_field.label;
      end if;

    elsif v_field.field_type = 'number' then
      v_num := null;
      if jsonb_typeof(v_raw) = 'number' then
        v_num := (v_raw #>> '{}')::numeric;
      elsif jsonb_typeof(v_raw) = 'string' then
        v_text := trim(v_raw #>> '{}');
        if v_text <> '' then
          if v_text ~ '^-?[0-9]{1,15}(\.[0-9]{1,6})?$' then
            v_num := v_text::numeric;
          else
            raise exception '"%" must be a valid number.', v_field.label;
          end if;
        end if;
      else
        raise exception '"%" must be a valid number.', v_field.label;
      end if;

      if v_num is not null then
        v_min := nullif(trim(coalesce(v_field.validation_rules ->> 'min', '')), '')::numeric;
        v_max := nullif(trim(coalesce(v_field.validation_rules ->> 'max', '')), '')::numeric;
        if v_min is not null and v_num < v_min then
          raise exception '"%" must be at least %.', v_field.label, v_min;
        end if;
        if v_max is not null and v_num > v_max then
          raise exception '"%" must be at most %.', v_field.label, v_max;
        end if;
        v_clean := to_jsonb(v_num);
      end if;

    else
      if jsonb_typeof(v_raw) <> 'string' then
        raise exception 'Invalid value submitted for "%".', v_field.label;
      end if;

      v_text := trim(v_raw #>> '{}');
      if v_text <> '' then
        if v_field.field_type = 'short_text' then
          v_text := regexp_replace(v_text, '\s+', ' ', 'g');
          v_min_len := coalesce(nullif(trim(coalesce(v_field.validation_rules ->> 'minLength', '')), '')::integer, 0);
          v_max_len := coalesce(nullif(trim(coalesce(v_field.validation_rules ->> 'maxLength', '')), '')::integer, 500);
          if char_length(v_text) < v_min_len then
            raise exception '"%" must be at least % characters.', v_field.label, v_min_len;
          end if;
          if char_length(v_text) > least(v_max_len, 1000) then
            raise exception '"%" must be at most % characters.', v_field.label, least(v_max_len, 1000);
          end if;

        elsif v_field.field_type = 'long_text' then
          v_min_len := coalesce(nullif(trim(coalesce(v_field.validation_rules ->> 'minLength', '')), '')::integer, 0);
          v_max_len := coalesce(nullif(trim(coalesce(v_field.validation_rules ->> 'maxLength', '')), '')::integer, 5000);
          if char_length(v_text) < v_min_len then
            raise exception '"%" must be at least % characters.', v_field.label, v_min_len;
          end if;
          if char_length(v_text) > least(v_max_len, 10000) then
            raise exception '"%" must be at most % characters.', v_field.label, least(v_max_len, 10000);
          end if;

        elsif v_field.field_type = 'email' then
          v_text := lower(v_text);
          if char_length(v_text) > 254 or v_text !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
            raise exception 'Please enter a valid email address for "%".', v_field.label;
          end if;

        elsif v_field.field_type = 'phone' then
          if v_text !~ '^\+?[0-9][0-9 ()-]{5,22}$'
            or char_length(regexp_replace(v_text, '[^0-9]', '', 'g')) not between 7 and 15 then
            raise exception 'Please enter a valid phone number for "%".', v_field.label;
          end if;

        elsif v_field.field_type in ('dropdown', 'radio', 'single_choice') then
          if not (v_field.options @> jsonb_build_array(v_text)) then
            raise exception 'Please choose a valid option for "%".', v_field.label;
          end if;

        elsif v_field.field_type = 'date' then
          if v_text !~ '^\d{4}-\d{2}-\d{2}$' then
            raise exception 'Please enter a valid date for "%".', v_field.label;
          end if;
          v_min_date := nullif(trim(coalesce(v_field.validation_rules ->> 'minDate', '')), '');
          v_max_date := nullif(trim(coalesce(v_field.validation_rules ->> 'maxDate', '')), '');
          if v_min_date is not null and v_text < v_min_date then
            raise exception '"%" cannot be earlier than %.', v_field.label, v_min_date;
          end if;
          if v_max_date is not null and v_text > v_max_date then
            raise exception '"%" cannot be later than %.', v_field.label, v_max_date;
          end if;

        elsif v_field.field_type = 'time' then
          if v_text !~ '^\d{2}:\d{2}(:\d{2})?$' then
            raise exception 'Please enter a valid time for "%".', v_field.label;
          end if;

        elsif v_field.field_type = 'datetime' then
          if v_text !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}' then
            raise exception 'Please enter a valid date and time for "%".', v_field.label;
          end if;
          v_min_date := nullif(trim(coalesce(v_field.validation_rules ->> 'minDate', '')), '');
          v_max_date := nullif(trim(coalesce(v_field.validation_rules ->> 'maxDate', '')), '');
          if v_min_date is not null and left(v_text, 10) < left(v_min_date, 10) then
            raise exception '"%" cannot be earlier than %.', v_field.label, left(v_min_date, 10);
          end if;
          if v_max_date is not null and left(v_text, 10) > left(v_max_date, 10) then
            raise exception '"%" cannot be later than %.', v_field.label, left(v_max_date, 10);
          end if;
        end if;

        v_clean := to_jsonb(v_text);
      end if;
    end if;

    if v_clean is null then
      if v_field.is_required then
        raise exception '"%" is required.', v_field.label;
      end if;
    else
      v_result := v_result || jsonb_build_object(
        v_field.field_key,
        jsonb_build_object(
          'fieldId', v_field.id,
          'fieldKey', v_field.field_key,
          'label', v_field.label,
          'fieldType', v_field.field_type,
          'value', v_clean
        )
      );
    end if;
  end loop;

  return jsonb_build_object(
    'responses', v_result,
    'fieldSnapshot', v_snapshot
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. Public Custom Form RPCs (Anon-Safe, Server-Validated)
-- ----------------------------------------------------------------------------

create or replace function public.get_public_custom_form_by_slug(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_form public.custom_forms%rowtype;
  v_org public.organizations%rowtype;
  v_state text;
  v_fields jsonb;
begin
  if p_slug is null or trim(p_slug) = '' then
    return jsonb_build_object('outcome', 'not-found');
  end if;

  select * into v_form
  from public.custom_forms
  where lower(slug) = lower(trim(p_slug))
  limit 1;

  if not found then
    return jsonb_build_object('outcome', 'not-found');
  end if;

  v_state := public.ln_custom_form_availability(v_form);

  if v_state = 'unavailable' then
    return jsonb_build_object('outcome', 'not-found');
  end if;

  select * into v_org from public.organizations where id = v_form.organization_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', f.id,
        'fieldKey', f.field_key,
        'label', f.label,
        'fieldType', f.field_type,
        'description', f.description,
        'placeholder', f.placeholder,
        'isRequired', f.is_required,
        'options', f.options,
        'validationRules', f.validation_rules,
        'displayOrder', f.display_order
      )
      order by f.display_order asc, f.created_at asc
    ),
    '[]'::jsonb
  )
  into v_fields
  from public.custom_form_fields f
  where f.form_id = v_form.id
    and f.is_archived = false;

  return jsonb_build_object(
    'outcome', v_state,
    'serverNow', now(),
    'churchName', coalesce(v_org.name, 'Light Nation'),
    'branchName', coalesce(v_org.branch, 'Ibadan'),
    'timezone', coalesce(v_org.timezone, 'Africa/Lagos'),
    'form', jsonb_build_object(
      'id', v_form.id,
      'slug', v_form.slug,
      'title', v_form.title,
      'description', v_form.description,
      'instructions', v_form.instructions,
      'introText', v_form.intro_text,
      'status', v_form.status,
      'settings', jsonb_build_object(
        'allowMultipleSubmissions', coalesce((v_form.settings ->> 'allowMultipleSubmissions')::boolean, true),
        'opensAt', v_form.settings -> 'opensAt',
        'closesAt', v_form.settings -> 'closesAt',
        'confirmationMessage', coalesce(v_form.settings ->> 'confirmationMessage', 'Thank you! Your response has been recorded.'),
        'isEnabled', coalesce((v_form.settings ->> 'isEnabled')::boolean, true),
        'allowResponseEditing', coalesce((v_form.settings ->> 'allowResponseEditing')::boolean, false)
      ),
      'fields', v_fields
    )
  );
end;
$$;

create or replace function public.submit_public_custom_form(
  p_slug text,
  p_responses jsonb default '{}'::jsonb,
  p_fingerprint text default null,
  p_rate_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_form public.custom_forms%rowtype;
  v_state text;
  v_validated jsonb;
  v_allow_multiple boolean;
  v_allow_editing boolean;
  v_clean_fp text;
  v_bucket text;
  v_rate_row public.custom_form_rate_limits%rowtype;
  v_edit_token text;
  v_edit_hash text;
  v_inserted public.custom_form_submissions%rowtype;
begin
  if p_slug is null or trim(p_slug) = '' then
    return jsonb_build_object('outcome', 'not-found');
  end if;

  select * into v_form
  from public.custom_forms
  where lower(slug) = lower(trim(p_slug))
  limit 1;

  if not found then
    return jsonb_build_object('outcome', 'not-found');
  end if;

  v_state := public.ln_custom_form_availability(v_form);
  if v_state = 'unavailable' then
    return jsonb_build_object('outcome', 'not-found');
  elsif v_state <> 'open' then
    return jsonb_build_object('outcome', v_state);
  end if;

  -- Basic DB-level rate limiting per bucket key (max 15 requests / minute)
  v_bucket := coalesce(nullif(trim(coalesce(p_rate_key, '')), ''), 'anon') || ':' || to_char(date_trunc('minute', now()), 'YYYYMMDDHH24MI');
  insert into public.custom_form_rate_limits (form_id, bucket_key, request_count, window_start)
  values (v_form.id, v_bucket, 1, date_trunc('minute', now()))
  on conflict (form_id, bucket_key) do update
    set request_count = public.custom_form_rate_limits.request_count + 1
  returning * into v_rate_row;

  -- Periodic cleanup of stale rate-limit windows older than 10 minutes
  delete from public.custom_form_rate_limits
  where window_start < now() - interval '10 minutes';

  if v_rate_row.request_count > 15 then
    return jsonb_build_object(
      'outcome', 'rate-limited',
      'message', 'Too many submission attempts. Please wait a minute and try again.'
    );
  end if;

  -- Validate form responses against active fields
  begin
    v_validated := public.ln_validate_custom_form_responses(v_form.id, p_responses);
  exception when others then
    return jsonb_build_object(
      'outcome', 'validation-error',
      'message', sqlerrm
    );
  end;

  v_allow_multiple := coalesce((v_form.settings ->> 'allowMultipleSubmissions')::boolean, true);
  v_allow_editing := coalesce((v_form.settings ->> 'allowResponseEditing')::boolean, false);
  v_clean_fp := nullif(trim(coalesce(p_fingerprint, '')), '');

  if not v_allow_multiple and v_clean_fp is not null then
    if exists (
      select 1
      from public.custom_form_submissions s
      where s.form_id = v_form.id
        and s.respondent_fingerprint = v_clean_fp
    ) then
      return jsonb_build_object(
        'outcome', 'duplicate',
        'message', 'You have already submitted a response for this form.'
      );
    end if;
  end if;

  if v_allow_editing then
    v_edit_token := replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
    v_edit_hash := encode(digest(v_edit_token, 'sha256'), 'hex');
  end if;

  insert into public.custom_form_submissions (
    organization_id,
    form_id,
    responses,
    field_snapshot,
    respondent_fingerprint,
    edit_token_hash
  ) values (
    v_form.organization_id,
    v_form.id,
    v_validated -> 'responses',
    v_validated -> 'fieldSnapshot',
    v_clean_fp,
    v_edit_hash
  )
  returning * into v_inserted;

  return jsonb_build_object(
    'outcome', 'success',
    'confirmationMessage', coalesce(v_form.settings ->> 'confirmationMessage', 'Thank you! Your response has been recorded.'),
    'allowResponseEditing', v_allow_editing,
    'submission', jsonb_build_object(
      'id', v_inserted.id,
      'submittedAt', v_inserted.submitted_at,
      'editToken', v_edit_token
    )
  );
end;
$$;

create or replace function public.update_public_custom_form_submission(
  p_slug text,
  p_submission_id uuid,
  p_edit_token text,
  p_responses jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_form public.custom_forms%rowtype;
  v_sub public.custom_form_submissions%rowtype;
  v_state text;
  v_validated jsonb;
  v_token_hash text;
begin
  if p_slug is null or p_submission_id is null or nullif(trim(coalesce(p_edit_token, '')), '') is null then
    return jsonb_build_object('outcome', 'unauthorized', 'message', 'Missing edit credentials.');
  end if;

  select * into v_form
  from public.custom_forms
  where lower(slug) = lower(trim(p_slug))
  limit 1;

  if not found then
    return jsonb_build_object('outcome', 'not-found');
  end if;

  if not coalesce((v_form.settings ->> 'allowResponseEditing')::boolean, false) then
    return jsonb_build_object('outcome', 'unauthorized', 'message', 'Response editing is not enabled for this form.');
  end if;

  v_state := public.ln_custom_form_availability(v_form);
  if v_state <> 'open' then
    return jsonb_build_object('outcome', v_state);
  end if;

  v_token_hash := encode(digest(trim(p_edit_token), 'sha256'), 'hex');

  select * into v_sub
  from public.custom_form_submissions
  where id = p_submission_id
    and form_id = v_form.id
    and edit_token_hash = v_token_hash;

  if not found then
    return jsonb_build_object('outcome', 'unauthorized', 'message', 'Invalid or expired response edit link.');
  end if;

  begin
    v_validated := public.ln_validate_custom_form_responses(v_form.id, p_responses);
  exception when others then
    return jsonb_build_object('outcome', 'validation-error', 'message', sqlerrm);
  end;

  update public.custom_form_submissions
  set
    responses = v_validated -> 'responses',
    field_snapshot = v_validated -> 'fieldSnapshot'
  where id = v_sub.id
  returning * into v_sub;

  return jsonb_build_object(
    'outcome', 'success',
    'confirmationMessage', coalesce(v_form.settings ->> 'confirmationMessage', 'Your response has been updated.'),
    'submission', jsonb_build_object(
      'id', v_sub.id,
      'submittedAt', v_sub.submitted_at,
      'updatedAt', v_sub.updated_at
    )
  );
end;
$$;

-- Restrict internal helpers; grant public RPCs cleanly
revoke all on function public.ln_slugify_form_title(text) from public, anon, authenticated;
revoke all on function public.ln_generate_unique_custom_form_slug(text, uuid) from public, anon, authenticated;
revoke all on function public.ln_prepare_custom_form() from public, anon, authenticated;
revoke all on function public.ln_sync_custom_form_submission_count() from public, anon, authenticated;
revoke all on function public.ln_custom_form_availability(public.custom_forms) from public, anon, authenticated;
revoke all on function public.ln_validate_custom_form_responses(uuid, jsonb) from public, anon, authenticated;

grant execute on function public.get_public_custom_form_by_slug(text) to anon, authenticated;
grant execute on function public.submit_public_custom_form(text, jsonb, text, text) to anon, authenticated;
grant execute on function public.update_public_custom_form_submission(text, uuid, text, jsonb) to anon, authenticated;
