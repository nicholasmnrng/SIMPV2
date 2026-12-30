-- T08 • Hasil ukur mingguan menjadi progres resmi (PRD 07 MG-01–MG-04, PRD 08
-- PG-04–PG-08, U06, U07). Pengesahan berversi per minggu kontrak; versi lama dan
-- daftar sumbernya tidak berubah. Rekap harian tetap di laporan harian.

-- ---- Periode (PG-07) ----
create function public.contract_week_bounds(p_start date, p_end date, p_week integer)
returns table (week_start date, week_end date)
language sql immutable set search_path = '' as $$
  select greatest(p_start, m.monday), least(p_end, m.monday + 6)
  from (select p_start - (extract(isodow from p_start)::integer - 1) + (p_week - 1) * 7 as monday) m
  where p_week between 1 and public.contract_week_count(p_start, p_end);
$$;

-- Bulan ke-n dimulai pada tanggal mulai kontrak ditambah n-1 bulan. Dihitung dari
-- tanggal awal, sehingga bulan pendek tidak menggeser bulan sesudahnya.
create function public.contract_month_no(p_start date, p_date date) returns integer
language sql immutable set search_path = '' as $$
  select n + case when (p_start + make_interval(months => n))::date <= p_date then 1 else 0 end
  from (select ((extract(year from p_date) - extract(year from p_start)) * 12
    + extract(month from p_date) - extract(month from p_start))::integer as n) x;
$$;

-- ---- Tabel ----
create table public.measurement_periods (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  week_no integer not null check (week_no >= 1),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  active_approval_id uuid,
  created_at timestamptz not null default now(),
  unique (project_id, week_no),
  unique (id, project_id)
);

create table public.measurement_approvals (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null,
  project_id uuid not null,
  version_no integer not null check (version_no >= 1),
  -- Naik setiap draf disimpan; menolak penulisan usang (40001).
  draft_version integer not null default 1,
  revision_reason text check (length(btrim(revision_reason)) between 3 and 500),
  measured_by uuid references public.profiles (id) on delete set null,
  measured_name text,
  -- Terisi saat disahkan: dasar kontrak dan jadwal yang digunakan (MG-03).
  contract_version_id uuid,
  plan_id uuid,
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint measurement_revision_reason check (version_no = 1 or revision_reason is not null),
  constraint measurement_approval_stamp check (
    approved_at is null or (contract_version_id is not null and plan_id is not null)),
  unique (period_id, version_no),
  unique (id, project_id),
  unique (id, period_id),
  foreign key (period_id, project_id)
    references public.measurement_periods (id, project_id) on delete cascade,
  foreign key (contract_version_id, project_id) references public.contract_versions (id, project_id),
  foreign key (plan_id, project_id) references public.plans (id, project_id)
);
create unique index measurement_one_draft on public.measurement_approvals (period_id)
  where approved_at is null;
create index measurement_approvals_project_idx on public.measurement_approvals (project_id);

alter table public.measurement_periods
  add constraint measurement_active_fkey foreign key (active_approval_id, id)
    references public.measurement_approvals (id, period_id);

create table public.measured_items (
  approval_id uuid not null,
  project_id uuid not null,
  work_item_id uuid not null,
  -- Jumlah harian yang dilihat saat mengukur; tidak ditimpa hasil ukur (U06).
  daily_volume numeric(20, 6) not null check (daily_volume >= 0),
  -- null = belum diukur; 0 adalah hasil ukur yang sah.
  measured_volume numeric(20, 6) check (measured_volume >= 0),
  reason text not null default '' check (length(reason) <= 500),
  primary key (approval_id, work_item_id),
  foreign key (approval_id, project_id)
    references public.measurement_approvals (id, project_id) on delete cascade,
  foreign key (work_item_id, project_id) references public.work_items (id, project_id) on delete cascade
);
create index measured_items_item_idx on public.measured_items (project_id, work_item_id);

-- PG-08 • Bagian hasil ukur per bulan kontrak.
create table public.measurement_allocations (
  approval_id uuid not null,
  project_id uuid not null,
  work_item_id uuid not null,
  month_no integer not null check (month_no >= 1),
  volume numeric(20, 6) not null check (volume >= 0),
  primary key (approval_id, work_item_id, month_no),
  foreign key (approval_id, work_item_id)
    references public.measured_items (approval_id, work_item_id) on delete cascade,
  foreign key (approval_id, project_id)
    references public.measurement_approvals (id, project_id) on delete cascade
);

-- Versi harian yang menjadi sumber pengesahan.
create table public.measurement_sources (
  approval_id uuid not null,
  project_id uuid not null,
  revision_id uuid not null,
  report_date date not null,
  primary key (approval_id, revision_id),
  foreign key (approval_id, project_id)
    references public.measurement_approvals (id, project_id) on delete cascade,
  foreign key (revision_id, project_id)
    references public.daily_revisions (id, project_id) on delete cascade
);
create index measurement_sources_revision_idx on public.measurement_sources (revision_id);

-- Bukti ukur (MG-02, opsional). path = proyek/pengukuran/berkas.ext.
create table public.measurement_evidence (
  id uuid primary key,
  approval_id uuid not null,
  project_id uuid not null,
  path text not null unique,
  name text not null check (length(name) between 1 and 200),
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (approval_id, project_id)
    references public.measurement_approvals (id, project_id) on delete cascade
);
create index measurement_evidence_approval_idx on public.measurement_evidence (approval_id);

create trigger measurement_approvals_updated_at before update on public.measurement_approvals
  for each row execute function public.set_updated_at();

do $$
declare
  t text;
begin
  foreach t in array array['measurement_periods', 'measurement_approvals', 'measured_items',
    'measurement_allocations', 'measurement_sources', 'measurement_evidence'] loop
    execute format('create trigger %I before insert or update or delete on public.%I
      for each row execute function public.guard_contract_write()', t || '_guard', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (
      public.is_admin() or public.has_project_role(project_id,
        array[''team_leader'', ''inspector'', ''engineer'']::public.project_role[]))', t || '_select', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end;
$$;

-- ---- Dasar hitung ----
-- Realisasi tercatat di luar tanggal ini. Minggu yang sudah disahkan memakai hasil
-- ukurnya (hasil ukur menggantikan rekap harian, MG-02); minggu lain dan minggu
-- yang memuat tanggal ini memakai laporan harian.
create or replace function public.sent_item_totals(p_project uuid, p_date date)
returns table (work_item_id uuid, before numeric, other numeric)
language sql stable security definer set search_path = '' as $$
  with closed as (
    select m.active_approval_id, m.period_start, m.period_end
    from public.measurement_periods m
    where m.project_id = p_project and m.active_approval_id is not null
      and p_date not between m.period_start and m.period_end
  ), daily as (
    select r.report_date, coalesce(r.approved_revision_id, (
      select v.id from public.daily_revisions v
      where v.report_id = r.id and v.closed_as is null and v.status <> 'draf')) as revision_id
    from public.daily_reports r
    where r.project_id = p_project and r.report_date <> p_date
      and not exists (select 1 from closed c where r.report_date between c.period_start and c.period_end)
  ), parts as (
    select c.work_item_id, d.report_date as at, c.volume
    from daily d join public.daily_contributions c on c.revision_id = d.revision_id
    union all
    select i.work_item_id, c.period_end, i.measured_volume
    from closed c join public.measured_items i on i.approval_id = c.active_approval_id
  )
  select p.work_item_id,
    coalesce(sum(p.volume) filter (where p.at < p_date), 0),
    coalesce(sum(p.volume), 0)
  from parts p group by p.work_item_id;
$$;

-- Jumlah harian disetujui per pekerjaan dalam rentang tanggal.
create function public.approved_daily_volumes(p_project uuid, p_from date, p_to date)
returns table (work_item_id uuid, volume numeric)
language sql stable security definer set search_path = '' as $$
  select c.work_item_id, sum(c.volume)
  from public.daily_reports r
  join public.daily_contributions c on c.revision_id = r.approved_revision_id
  where r.project_id = p_project and r.report_date between p_from and p_to
  group by c.work_item_id
  having sum(c.volume) > 0;
$$;

-- Syarat pengesahan MG-03. Kosong = dapat disahkan.
create function public.measurement_issues(p_approval uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  v_period public.measurement_periods;
  v_version public.contract_versions;
  v_today date;
  v_issues text[] := '{}'::text[];
  v_list text;
begin
  select m.* into v_period from public.measurement_periods m
  join public.measurement_approvals a on a.period_id = m.id where a.id = p_approval;
  select v.* into v_version from public.contract_versions v
  where v.project_id = v_period.project_id and v.status = 'aktif' order by v.version_no desc limit 1;
  select (now() at time zone p.timezone)::date into v_today
  from public.projects p where p.id = v_period.project_id;

  if v_today < v_period.period_end then
    v_issues := array_append(v_issues, format('Minggu ini baru berakhir %s.',
      to_char(v_period.period_end, 'DD-MM-YYYY')));
  end if;
  -- K2: Senin–Sabtu wajib. Hari Minggu opsional, tetapi laporan yang sudah dibuat
  -- harus diputuskan agar volumenya tidak tertinggal.
  select string_agg(to_char(d.day, 'DD-MM-YYYY'), ', ' order by d.day) into v_list
  from generate_series(v_period.period_start, v_period.period_end, interval '1 day') d (day)
  left join public.daily_reports r on r.project_id = v_period.project_id and r.report_date = d.day::date
  where r.approved_revision_id is null and (extract(isodow from d.day) < 7 or r.id is not null);
  if v_list is not null then
    v_issues := array_append(v_issues, format('Laporan harian belum disetujui: %s.', v_list));
  end if;
  if v_period.week_no > 1 and not exists (
    select 1 from public.measurement_periods m where m.project_id = v_period.project_id
      and m.week_no = v_period.week_no - 1 and m.active_approval_id is not null) then
    v_issues := array_append(v_issues, format('Minggu %s belum disahkan.', v_period.week_no - 1));
  end if;

  select string_agg(ip.path, ', ' order by ip.path) into v_list
  from public.contract_item_paths(v_version.id) ip
  left join public.measured_items i on i.approval_id = p_approval and i.work_item_id = ip.work_item_id
  left join public.approved_daily_volumes(v_period.project_id, v_period.period_start, v_period.period_end) d
    on d.work_item_id = ip.work_item_id
  where ip.kind = 'item' and i.measured_volume is null
    and (i.work_item_id is not null or d.volume is not null);
  if v_list is not null then
    v_issues := array_append(v_issues, format('%s: belum diukur.', v_list));
  end if;
  select string_agg(ip.path, ', ' order by ip.path) into v_list
  from public.contract_item_paths(v_version.id) ip
  join public.measured_items i on i.approval_id = p_approval and i.work_item_id = ip.work_item_id
  where i.measured_volume <> i.daily_volume and length(btrim(i.reason)) < 3;
  if v_list is not null then
    v_issues := array_append(v_issues, format('%s: tulis alasan selisih.', v_list));
  end if;
  -- PG-08: bagian per bulan harus tepat sama dengan hasil ukur dan hanya untuk
  -- bulan yang memuat minggu ini.
  select string_agg(ip.path, ', ' order by ip.path) into v_list
  from public.contract_item_paths(v_version.id) ip
  join public.measured_items i on i.approval_id = p_approval and i.work_item_id = ip.work_item_id
  where i.measured_volume is not null and (
    i.measured_volume <> (select coalesce(sum(l.volume), 0) from public.measurement_allocations l
      where l.approval_id = p_approval and l.work_item_id = i.work_item_id)
    or exists (select 1 from public.measurement_allocations l
      where l.approval_id = p_approval and l.work_item_id = i.work_item_id
        and l.month_no not in (public.contract_month_no(v_version.start_date, v_period.period_start),
          public.contract_month_no(v_version.start_date, v_period.period_end))));
  if v_list is not null then
    v_issues := array_append(v_issues, format('%s: jumlah pembagian bulan harus sama dengan hasil ukur.', v_list));
  end if;
  select string_agg(ip.path, ', ' order by ip.path) into v_list
  from public.contract_item_paths(v_version.id) ip
  join public.item_versions iv on iv.contract_version_id = v_version.id and iv.work_item_id = ip.work_item_id
  join public.measured_items i on i.approval_id = p_approval and i.work_item_id = ip.work_item_id
  where i.measured_volume > 0 and i.measured_volume + (
    select coalesce(sum(x.measured_volume), 0)
    from public.measurement_periods m
    join public.measured_items x on x.approval_id = m.active_approval_id
    where m.project_id = v_period.project_id and m.id <> v_period.id
      and x.work_item_id = i.work_item_id) > iv.volume;
  if v_list is not null then
    v_issues := array_append(v_issues, format(
      '%s: volume kumulatif melebihi kontrak. Periksa angka atau siapkan addendum.', v_list));
  end if;
  return v_issues;
end;
$$;

-- ---- Tulis ----
-- Simpan draf hasil ukur. p_expected_version 0 = belum ada draf; pada minggu yang
-- sudah disahkan, draf baru adalah revisi dan wajib beralasan (MG-04).
-- p_items: [{ work_item_id, daily, measured|null, reason, allocations: [{month, volume}] }]
create function public.save_measurement(
  p_project uuid,
  p_week integer,
  p_expected_version integer,
  p_revision_reason text,
  p_items jsonb
) returns table (approval_id uuid, draft_version integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_version public.contract_versions;
  v_period public.measurement_periods;
  v_draft public.measurement_approvals;
  v_start date;
  v_end date;
  v_months integer[];
begin
  perform public.begin_report_decision(p_project);
  if jsonb_typeof(p_items) is distinct from 'array' or p_expected_version is null then
    raise exception 'Data hasil ukur belum lengkap.' using errcode = '22023';
  end if;
  select v.* into v_version from public.contract_versions v
  where v.project_id = p_project and v.status = 'aktif' order by v.version_no desc limit 1;
  select b.week_start, b.week_end into v_start, v_end
  from public.contract_week_bounds(v_version.start_date, v_version.end_date, p_week) b;
  if v_start is null then
    raise exception 'Minggu ini di luar masa pelaksanaan.' using errcode = '22023';
  end if;
  v_months := array[public.contract_month_no(v_version.start_date, v_start),
    public.contract_month_no(v_version.start_date, v_end)];

  insert into public.measurement_periods (project_id, week_no, period_start, period_end)
  values (p_project, p_week, v_start, v_end) on conflict (project_id, week_no) do nothing;
  select m.* into v_period from public.measurement_periods m
  where m.project_id = p_project and m.week_no = p_week for update;
  select a.* into v_draft from public.measurement_approvals a
  where a.period_id = v_period.id and a.approved_at is null;
  if coalesce(v_draft.draft_version, 0) <> p_expected_version then
    raise exception 'Hasil ukur minggu ini telah diubah. Muat ulang halaman untuk melihat versi terbaru.'
      using errcode = '40001';
  end if;

  if v_draft.id is null then
    insert into public.measurement_approvals (period_id, project_id, version_no, revision_reason,
      measured_by, measured_name)
    values (v_period.id, p_project,
      (select coalesce(max(a.version_no), 0) + 1 from public.measurement_approvals a where a.period_id = v_period.id),
      case when v_period.active_approval_id is not null then public.require_reason(p_revision_reason) end,
      auth.uid(), public.profile_name(auth.uid()))
    returning * into v_draft;
    if v_period.active_approval_id is not null then
      insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
      values (gen_random_uuid(), 'measurement.revise', p_project, auth.uid(), v_draft.revision_reason,
        jsonb_build_object('week_no', p_week, 'approval_id', v_draft.id, 'version_no', v_draft.version_no,
          'actor_name', public.profile_name(auth.uid())));
    end if;
  else
    update public.measurement_approvals a set draft_version = a.draft_version + 1,
      measured_by = auth.uid(), measured_name = public.profile_name(auth.uid())
    where a.id = v_draft.id returning * into v_draft;
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where not exists (select 1 from public.item_versions iv
      where iv.contract_version_id = v_version.id and iv.kind = 'item'
        and iv.work_item_id::text = i ->> 'work_item_id')) then
    raise exception 'Pekerjaan tidak ada di RAB kontrak yang berlaku.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    cross join lateral (
      select i ->> 'daily' as v union all select coalesce(i ->> 'measured', '0')
      union all select l ->> 'volume' from jsonb_array_elements(i -> 'allocations') l) n
    where n.v is null or n.v !~ '^[0-9]{1,14}(\.[0-9]{1,6})?$') then
    raise exception 'Volume harus angka tidak negatif dengan maksimal 6 desimal.' using errcode = '22023';
  end if;
  delete from public.measured_items i where i.approval_id = v_draft.id;
  insert into public.measured_items (approval_id, project_id, work_item_id, daily_volume, measured_volume, reason)
  select v_draft.id, p_project, (i ->> 'work_item_id')::uuid, (i ->> 'daily')::numeric,
    (i ->> 'measured')::numeric, coalesce(btrim(i ->> 'reason'), '')
  from jsonb_array_elements(p_items) i;
  if v_months[1] = v_months[2] then
    -- Minggu dalam satu bulan: seluruh hasil ukur masuk bulan itu.
    insert into public.measurement_allocations (approval_id, project_id, work_item_id, month_no, volume)
    select v_draft.id, p_project, i.work_item_id, v_months[1], i.measured_volume
    from public.measured_items i where i.approval_id = v_draft.id and i.measured_volume is not null;
  else
    insert into public.measurement_allocations (approval_id, project_id, work_item_id, month_no, volume)
    select v_draft.id, p_project, (i ->> 'work_item_id')::uuid, (l ->> 'month')::integer, (l ->> 'volume')::numeric
    from jsonb_array_elements(p_items) i cross join lateral jsonb_array_elements(i -> 'allocations') l;
  end if;
  return query select v_draft.id, v_draft.draft_version;
end;
$$;

-- MG-03 • Sahkan Minggu dalam satu transaksi: versi, sumber, kontrak, jadwal,
-- pengguna dan waktu. Diulang dengan ID operasi sama = satu pengesahan.
create function public.approve_measurement(p_approval uuid, p_expected_version integer, p_operation_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_draft public.measurement_approvals;
  v_period public.measurement_periods;
  v_version uuid;
  v_plan uuid;
  v_issues text[];
begin
  perform public.begin_report_decision(
    (select a.project_id from public.measurement_approvals a where a.id = p_approval));
  if public.report_operation_done(p_operation_id, 'measurement.approve', 'approval_id', p_approval) then
    return;
  end if;
  select a.* into v_draft from public.measurement_approvals a where a.id = p_approval for update;
  if v_draft.approved_at is not null or v_draft.draft_version is distinct from p_expected_version then
    raise exception 'Hasil ukur minggu ini telah diubah atau disahkan. Muat ulang halaman.' using errcode = '40001';
  end if;
  select m.* into v_period from public.measurement_periods m where m.id = v_draft.period_id for update;
  -- Rekap harian yang dilihat Team Leader harus masih sama.
  if exists (
    select 1 from public.approved_daily_volumes(v_period.project_id, v_period.period_start, v_period.period_end) d
    full join (select i.work_item_id, i.daily_volume from public.measured_items i where i.approval_id = p_approval) i
      on i.work_item_id = d.work_item_id
    where coalesce(d.volume, 0) <> coalesce(i.daily_volume, 0)
      and (i.work_item_id is not null)) then
    raise exception 'Rekap harian berubah sejak hasil ukur diisi. Muat ulang halaman lalu periksa lagi.'
      using errcode = '40001';
  end if;
  v_issues := public.measurement_issues(p_approval);
  if cardinality(v_issues) > 0 then
    raise exception 'Minggu belum dapat disahkan: %', array_to_string(v_issues, ' ') using errcode = '22023';
  end if;
  select v.id, p.id into v_version, v_plan from public.contract_versions v
  join public.plans p on p.contract_version_id = v.id
  where v.project_id = v_period.project_id and v.status = 'aktif' order by v.version_no desc limit 1;

  insert into public.measurement_sources (approval_id, project_id, revision_id, report_date)
  select p_approval, r.project_id, r.approved_revision_id, r.report_date
  from public.daily_reports r
  where r.project_id = v_period.project_id and r.approved_revision_id is not null
    and r.report_date between v_period.period_start and v_period.period_end;
  update public.measurement_approvals set approved_at = clock_timestamp(), approved_by = auth.uid(),
    approved_name = public.profile_name(auth.uid()), contract_version_id = v_version, plan_id = v_plan
  where id = p_approval;
  update public.measurement_periods set active_approval_id = p_approval where id = v_period.id;
  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (p_operation_id, 'measurement.approve', v_period.project_id, auth.uid(), v_draft.revision_reason,
    jsonb_build_object('week_no', v_period.week_no, 'approval_id', p_approval, 'version_no', v_draft.version_no,
      'before', (select jsonb_object_agg(i.work_item_id, i.measured_volume::text)
        from public.measured_items i where i.approval_id = v_period.active_approval_id),
      'after', (select jsonb_object_agg(i.work_item_id, i.measured_volume::text)
        from public.measured_items i where i.approval_id = p_approval),
      'actor_name', public.profile_name(auth.uid())));
end;
$$;

-- ---- Baca ----
-- Ringkasan seluruh minggu dalam satu nilai (tanpa batas baris PostgREST).
-- source_changed = laporan harian dikoreksi sesudah disahkan; changed_by = minggu
-- sebelumnya yang disahkan ulang sesudah minggu ini (MG-04).
create function public.get_measurement_summary(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_admin() or public.has_project_role(p_project,
    array['team_leader', 'inspector', 'engineer']::public.project_role[])) then
    raise exception 'Hasil ukur hanya untuk tim internal proyek.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'weeks', (select coalesce(jsonb_agg(jsonb_build_object(
        'week', m.week_no,
        'has_draft', exists (select 1 from public.measurement_approvals d
          where d.period_id = m.id and d.approved_at is null),
        'approved_at', a.approved_at, 'approved_name', a.approved_name, 'version_no', a.version_no,
        'source_changed', a.id is not null and exists (
          (select r.approved_revision_id from public.daily_reports r
           where r.project_id = p_project and r.approved_revision_id is not null
             and r.report_date between m.period_start and m.period_end
           except select s.revision_id from public.measurement_sources s where s.approval_id = a.id)
          union all
          (select s.revision_id from public.measurement_sources s where s.approval_id = a.id
           except select r.approved_revision_id from public.daily_reports r where r.project_id = p_project)),
        'changed_by', (select min(e.week_no) from public.measurement_periods e
          join public.measurement_approvals ea on ea.id = e.active_approval_id
          where e.project_id = p_project and e.week_no < m.week_no and ea.approved_at > a.approved_at),
        'volumes', (select coalesce(jsonb_object_agg(i.work_item_id, i.measured_volume::text), '{}'::jsonb)
          from public.measured_items i where i.approval_id = a.id)
      ) order by m.week_no), '[]'::jsonb)
      from public.measurement_periods m
      left join public.measurement_approvals a on a.id = m.active_approval_id
      where m.project_id = p_project),
    -- PG-05: harian disetujui setelah tanggal tutup resmi terakhir.
    'daily_after', (select coalesce(jsonb_object_agg(d.work_item_id, d.volume::text), '{}'::jsonb)
      from public.approved_daily_volumes(p_project,
        coalesce((select max(m.period_end) + 1 from public.measurement_periods m
          where m.project_id = p_project and m.active_approval_id is not null), '-infinity'::date),
        'infinity'::date) d));
end;
$$;

-- ---- Bukti ukur ----
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bukti-ukur', 'bukti-ukur', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']);

create function public.can_use_measurement_file(p_path text, p_action text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_part text[];
begin
  v_part := regexp_match(p_path,
    '^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:pdf|jpg|png)$');
  if v_part is null then
    return false;
  end if;
  if p_action = 'read' then
    return public.is_admin() or public.has_project_role(v_part[1]::uuid,
      array['team_leader', 'inspector', 'engineer']::public.project_role[]);
  end if;
  return public.has_project_role(v_part[1]::uuid, array['team_leader']::public.project_role[])
    and exists (select 1 from public.projects p where p.id = v_part[1]::uuid and p.status = 'aktif')
    and case p_action
      when 'add' then exists (select 1 from public.measurement_approvals a
        where a.id = v_part[2]::uuid and a.project_id = v_part[1]::uuid and a.approved_at is null)
      when 'delete' then not exists (select 1 from public.measurement_evidence e where e.path = p_path)
      else false end;
end;
$$;
create policy bukti_ukur_select on storage.objects for select to authenticated
  using (bucket_id = 'bukti-ukur' and public.can_use_measurement_file(name, 'read'));
create policy bukti_ukur_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'bukti-ukur' and public.can_use_measurement_file(name, 'add'));
create policy bukti_ukur_delete on storage.objects for delete to authenticated
  using (bucket_id = 'bukti-ukur' and public.can_use_measurement_file(name, 'delete'));

-- Catat bukti yang berkasnya sudah tersimpan (p_name terisi) atau hapus dari draf
-- (p_name null). Mengembalikan path berkas.
create function public.set_measurement_evidence(p_id uuid, p_approval uuid, p_path text, p_name text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_project uuid;
begin
  select a.project_id into v_project from public.measurement_approvals a where a.id = p_approval;
  perform public.begin_report_decision(v_project);
  if (select a.approved_at from public.measurement_approvals a where a.id = p_approval) is not null then
    raise exception 'Hasil ukur ini sudah disahkan. Buka revisi untuk mengubah buktinya.' using errcode = '55000';
  end if;
  if p_name is null then
    delete from public.measurement_evidence e where e.id = p_id and e.approval_id = p_approval;
    return p_path;
  end if;
  if p_path !~ ('^' || v_project || '/' || p_approval || '/' || p_id || '\.(pdf|jpg|png)$')
    or not exists (select 1 from storage.objects o where o.bucket_id = 'bukti-ukur' and o.name = p_path) then
    raise exception 'Berkas bukti belum tersimpan. Coba lagi.' using errcode = '22023';
  end if;
  insert into public.measurement_evidence (id, approval_id, project_id, path, name, uploaded_by)
  values (p_id, p_approval, v_project, p_path, coalesce(nullif(left(btrim(p_name), 200), ''), 'bukti'), auth.uid())
  on conflict (id) do nothing;
  return p_path;
end;
$$;

revoke execute on function
  public.approved_daily_volumes(uuid, date, date), public.measurement_issues(uuid),
  public.save_measurement(uuid, integer, integer, text, jsonb),
  public.approve_measurement(uuid, integer, uuid), public.get_measurement_summary(uuid),
  public.can_use_measurement_file(text, text), public.set_measurement_evidence(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function
  public.save_measurement(uuid, integer, integer, text, jsonb),
  public.approve_measurement(uuid, integer, uuid), public.get_measurement_summary(uuid),
  public.can_use_measurement_file(text, text), public.set_measurement_evidence(uuid, uuid, text, text)
  to authenticated;
