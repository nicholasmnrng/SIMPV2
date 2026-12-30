-- T09 • Laporan memakai kontrak yang berlaku pada tanggalnya (CC-06, CC-08, K4 usulan).
-- Laporan harian dan pengesahan yang sudah ada tetap menunjuk versi kontraknya.

-- Versi kontrak yang berlaku dalam satu rentang tanggal, terlama lebih dulu.
create function public.contract_versions_in(p_project uuid, p_from date, p_to date)
returns setof public.contract_versions
language sql stable set search_path = '' as $$
  select v.* from public.contract_versions v
  where v.project_id = p_project and v.status = 'aktif'
    and (v.id = (select a.id from public.contract_version_at(p_project, p_from) a)
      or (v.effective_date > p_from and v.effective_date <= p_to))
  order by v.version_no;
$$;

-- Kode pekerjaan seluruh versi yang berlaku dalam rentang; kode terbaru dipakai.
create function public.week_item_paths(p_project uuid, p_from date, p_to date)
returns table (work_item_id uuid, kind public.rab_kind, path text)
language sql stable set search_path = '' as $$
  select distinct on (ip.work_item_id) ip.work_item_id, ip.kind, ip.path
  from public.contract_versions_in(p_project, p_from, p_to) v
  cross join lateral public.contract_item_paths(v.id) ip
  order by ip.work_item_id, v.version_no desc;
$$;

-- CC-08 • Bagian hasil ukur per versi kontrak pada minggu peralihan.
create table public.measurement_version_parts (
  approval_id uuid not null,
  project_id uuid not null,
  work_item_id uuid not null,
  contract_version_id uuid not null,
  volume numeric(20, 6) not null check (volume >= 0),
  primary key (approval_id, work_item_id, contract_version_id),
  foreign key (approval_id, work_item_id)
    references public.measured_items (approval_id, work_item_id) on delete cascade,
  foreign key (approval_id, project_id)
    references public.measurement_approvals (id, project_id) on delete cascade,
  foreign key (contract_version_id, project_id) references public.contract_versions (id, project_id)
    deferrable initially deferred
);
create trigger measurement_version_parts_guard before insert or update or delete on public.measurement_version_parts
  for each row execute function public.guard_contract_write();
alter table public.measurement_version_parts enable row level security;
create policy measurement_version_parts_select on public.measurement_version_parts for select to authenticated
  using (public.is_admin() or public.has_project_role(project_id,
    array['team_leader', 'inspector', 'engineer']::public.project_role[]));
revoke all on public.measurement_version_parts from anon, authenticated;
grant select on public.measurement_version_parts to authenticated;

-- LH-01 • Laporan baru memakai versi yang berlaku pada tanggal laporannya.
create or replace function public.open_daily_report(p_project uuid, p_date date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_project public.projects;
  v_version public.contract_versions;
  v_report uuid;
begin
  if not public.has_project_role(p_project,
    array['team_leader', 'inspector']::public.project_role[]) then
    raise exception 'Hanya Inspector atau Team Leader proyek ini yang membuat laporan.' using errcode = '42501';
  end if;
  select r.id into v_report from public.daily_reports r
  where r.project_id = p_project and r.report_date = p_date;
  if found then
    return v_report;
  end if;

  select p.* into v_project from public.projects p where p.id = p_project;
  if v_project.status <> 'aktif' then
    raise exception 'Laporan hanya dapat dibuat pada proyek aktif.' using errcode = '55000';
  end if;
  select v.* into v_version from public.contract_version_at(p_project, p_date) v;
  if not found or p_date is null or p_date < v_version.start_date or p_date > v_version.end_date then
    raise exception 'Tanggal ini di luar masa pelaksanaan.' using errcode = '22023';
  end if;
  if p_date > (now() at time zone v_project.timezone)::date then
    raise exception 'Laporan tanggal mendatang belum dapat dibuat.' using errcode = '22023';
  end if;

  insert into public.daily_reports (project_id, contract_version_id, report_date, report_no, created_by)
  values (p_project, v_version.id, p_date, p_date - v_version.start_date + 1, auth.uid())
  on conflict (project_id, report_date) do nothing
  returning id into v_report;
  if v_report is null then
    -- Petugas lain membuatnya pada saat yang sama: pakai laporan itu.
    select r.id into v_report from public.daily_reports r
    where r.project_id = p_project and r.report_date = p_date;
    return v_report;
  end if;
  insert into public.daily_revisions (report_id, project_id) values (v_report, p_project);
  insert into public.audit_events (operation_id, operation, project_id, actor_id, changes)
  values (gen_random_uuid(), 'report.create', p_project, auth.uid(), jsonb_build_object(
    'report_id', v_report, 'date', p_date, 'actor_name', public.profile_name(auth.uid())));
  return v_report;
end;
$$;

-- MG-03, CC-08 • Syarat pengesahan terhadap kontrak yang berlaku.
create or replace function public.measurement_issues(p_approval uuid) returns text[]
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
  -- CC-08: ringkasan minggu dipetakan ke kontrak penutup (berlaku di akhir minggu).
  select v.* into v_version from public.contract_version_at(v_period.project_id, v_period.period_end) v;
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
  from public.week_item_paths(v_period.project_id, v_period.period_start, v_period.period_end) ip
  left join public.measured_items i on i.approval_id = p_approval and i.work_item_id = ip.work_item_id
  left join public.approved_daily_volumes(v_period.project_id, v_period.period_start, v_period.period_end) d
    on d.work_item_id = ip.work_item_id
  where ip.kind = 'item' and i.measured_volume is null
    and (i.work_item_id is not null or d.volume is not null);
  if v_list is not null then
    v_issues := array_append(v_issues, format('%s: belum diukur.', v_list));
  end if;
  select string_agg(ip.path, ', ' order by ip.path) into v_list
  from public.week_item_paths(v_period.project_id, v_period.period_start, v_period.period_end) ip
  join public.measured_items i on i.approval_id = p_approval and i.work_item_id = ip.work_item_id
  where i.measured_volume <> i.daily_volume and length(btrim(i.reason)) < 3;
  if v_list is not null then
    v_issues := array_append(v_issues, format('%s: tulis alasan selisih.', v_list));
  end if;
  -- PG-08: bagian per bulan harus tepat sama dengan hasil ukur, hanya untuk bulan
  -- yang memuat minggu ini, dan kedua bagian diisi eksplisit (0 boleh).
  select string_agg(ip.path, ', ' order by ip.path) into v_list
  from public.week_item_paths(v_period.project_id, v_period.period_start, v_period.period_end) ip
  join public.measured_items i on i.approval_id = p_approval and i.work_item_id = ip.work_item_id
  where i.measured_volume is not null and (
    i.measured_volume <> (select coalesce(sum(l.volume), 0) from public.measurement_allocations l
      where l.approval_id = p_approval and l.work_item_id = i.work_item_id)
    or (i.measured_volume > 0
      and public.contract_month_no(v_version.start_date, v_period.period_start)
        <> public.contract_month_no(v_version.start_date, v_period.period_end)
      and (select count(*) from public.measurement_allocations l
        where l.approval_id = p_approval and l.work_item_id = i.work_item_id) < 2)
    or exists (select 1 from public.measurement_allocations l
      where l.approval_id = p_approval and l.work_item_id = i.work_item_id
        and l.month_no not in (public.contract_month_no(v_version.start_date, v_period.period_start),
          public.contract_month_no(v_version.start_date, v_period.period_end))));
  if v_list is not null then
    v_issues := array_append(v_issues, format('%s: jumlah pembagian bulan harus sama dengan hasil ukur.', v_list));
  end if;
  -- Kumulatif minggu ini dan minggu sesudahnya yang sudah disahkan dibandingkan
  -- dengan volume kontrak yang berlaku pada masing-masing minggu.
  select string_agg(ip.path, ', ' order by ip.path) into v_list
  from public.week_item_paths(v_period.project_id, v_period.period_start, v_period.period_end) ip
  join public.measured_items i on i.approval_id = p_approval and i.work_item_id = ip.work_item_id
  where i.measured_volume > 0 and exists (
    select 1 from public.measurement_periods k
    left join public.measurement_approvals ka on ka.id = k.active_approval_id
    left join public.item_versions kv on kv.work_item_id = i.work_item_id
      and kv.contract_version_id = case when k.id = v_period.id then v_version.id else ka.contract_version_id end
    where k.project_id = v_period.project_id and k.week_no >= v_period.week_no
      and (k.id = v_period.id or ka.id is not null)
      and i.measured_volume + (
        select coalesce(sum(x.measured_volume), 0)
        from public.measurement_periods m
        join public.measured_items x on x.approval_id = m.active_approval_id
        where m.project_id = v_period.project_id and m.id <> v_period.id and m.week_no <= k.week_no
          and x.work_item_id = i.work_item_id) > coalesce(kv.volume, 0));
  if v_list is not null then
    v_issues := array_append(v_issues, format(
      '%s: volume kumulatif melebihi kontrak. Periksa angka atau siapkan addendum.', v_list));
  end if;

  -- CC-08: peralihan di tengah minggu. Setiap versi yang memuat pekerjaan harus
  -- mendapat bagian eksplisit (0 boleh) dan jumlahnya tepat hasil ukur.
  if (select count(*) from public.contract_versions_in(v_period.project_id, v_period.period_start, v_period.period_end)) > 1 then
    select string_agg(ip.path, ', ' order by ip.path) into v_list
    from public.week_item_paths(v_period.project_id, v_period.period_start, v_period.period_end) ip
    join public.measured_items i on i.approval_id = p_approval and i.work_item_id = ip.work_item_id
    where i.measured_volume > 0 and (
      i.measured_volume <> (select coalesce(sum(s.volume), 0) from public.measurement_version_parts s
        where s.approval_id = p_approval and s.work_item_id = i.work_item_id)
      or exists (
        select 1 from public.contract_versions_in(v_period.project_id, v_period.period_start, v_period.period_end) v
        left join public.item_versions iv on iv.contract_version_id = v.id and iv.work_item_id = i.work_item_id
        left join public.measurement_version_parts s on s.approval_id = p_approval
          and s.work_item_id = i.work_item_id and s.contract_version_id = v.id
        where (iv.work_item_id is not null and s.volume is null)
          or (iv.work_item_id is null and s.volume > 0)));
    if v_list is not null then
      v_issues := array_append(v_issues, format(
        '%s: bagi hasil ukur ke kontrak sebelum dan sesudah tanggal berlaku.', v_list));
    end if;
    -- Bagian versi lama juga dibatasi volume kontrak lamanya.
    select string_agg(distinct ip.path || ' (' || v.label || ')', ', ') into v_list
    from public.contract_versions_in(v_period.project_id, v_period.period_start, v_period.period_end) v
    join public.item_versions iv on iv.contract_version_id = v.id
    join public.week_item_paths(v_period.project_id, v_period.period_start, v_period.period_end) ip
      on ip.work_item_id = iv.work_item_id
    where v.id <> v_version.id
      and (select sum(s.volume) from public.measurement_version_parts s
        where s.approval_id = p_approval and s.work_item_id = iv.work_item_id and s.contract_version_id = v.id) > 0
      and (select sum(s.volume) from public.measurement_version_parts s
          join public.contract_versions sv on sv.id = s.contract_version_id
        where s.approval_id = p_approval and s.work_item_id = iv.work_item_id and sv.version_no <= v.version_no)
        + (select coalesce(sum(x.measured_volume), 0)
          from public.measurement_periods m
          join public.measured_items x on x.approval_id = m.active_approval_id
          where m.project_id = v_period.project_id and m.week_no < v_period.week_no
            and x.work_item_id = iv.work_item_id) > iv.volume;
    if v_list is not null then
      v_issues := array_append(v_issues, format('%s: bagian sebelum peralihan melebihi volume kontraknya.', v_list));
    end if;
  end if;
  -- Volume pada pekerjaan yang tidak ada di kontrak penutup belum terpetakan.
  select string_agg(ip.path, ', ' order by ip.path) into v_list
  from public.week_item_paths(v_period.project_id, v_period.period_start, v_period.period_end) ip
  join public.measured_items i on i.approval_id = p_approval and i.work_item_id = ip.work_item_id
  where i.measured_volume > 0 and not exists (select 1 from public.item_versions iv
    where iv.contract_version_id = v_version.id and iv.work_item_id = ip.work_item_id);
  if v_list is not null then
    v_issues := array_append(v_issues, format('%s: belum terpetakan ke %s.', v_list, v_version.label));
  end if;
  return v_issues;
end;
$$;

-- p_items kini juga memuat parts: [{ version, volume }] untuk minggu peralihan.
create or replace function public.save_measurement(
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
  -- Kontrak penutup = versi yang berlaku pada hari Minggu di akhir minggu ini.
  select w.* into v_version
  from (select v.start_date as d from public.contract_versions v
    where v.project_id = p_project and v.version_no = 1) s
  cross join lateral public.contract_version_at(p_project,
    s.d - extract(isodow from s.d)::integer + 7 * p_week) w;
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
      join public.contract_versions_in(p_project, v_start, v_end) v on v.id = iv.contract_version_id
      where iv.kind = 'item'
        and iv.work_item_id::text = i ->> 'work_item_id')) then
    raise exception 'Pekerjaan tidak ada di RAB kontrak yang berlaku.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    cross join lateral (
      select i ->> 'daily' as v union all select coalesce(i ->> 'measured', '0')
      union all select l ->> 'volume' from jsonb_array_elements(i -> 'allocations') l
      union all select s ->> 'volume' from jsonb_array_elements(coalesce(i -> 'parts', '[]'::jsonb)) s) n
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
  -- CC-08: bagian per versi hanya untuk minggu yang memuat tanggal berlaku.
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    cross join lateral jsonb_array_elements(coalesce(i -> 'parts', '[]'::jsonb)) s
    where not exists (select 1 from public.contract_versions_in(p_project, v_start, v_end) v
      where v.id::text = s ->> 'version')) then
    raise exception 'Kontrak minggu ini telah berubah. Muat ulang halaman lalu bagi hasil ukurnya.'
      using errcode = '40001';
  end if;
  insert into public.measurement_version_parts (approval_id, project_id, work_item_id, contract_version_id, volume)
  select v_draft.id, p_project, (i ->> 'work_item_id')::uuid, (s ->> 'version')::uuid, (s ->> 'volume')::numeric
  from jsonb_array_elements(p_items) i
  cross join lateral jsonb_array_elements(coalesce(i -> 'parts', '[]'::jsonb)) s;
  return query select v_draft.id, v_draft.draft_version;
end;
$$;

create or replace function public.approve_measurement(p_approval uuid, p_expected_version integer, p_operation_id uuid)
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
  select v.id, p.id into v_version, v_plan
  from public.contract_version_at(v_period.project_id, v_period.period_end) v
  join public.plans p on p.contract_version_id = v.id;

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

create or replace function public.get_measurement_summary(p_project uuid) returns jsonb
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
        'contract_version_id', a.contract_version_id,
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

revoke execute on function public.contract_versions_in(uuid, date, date),
  public.week_item_paths(uuid, date, date) from public, anon, authenticated;
