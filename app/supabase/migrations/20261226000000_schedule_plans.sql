-- T05 • Time Schedule (PR-03, PG-06/07, DATABASE.md plans/plan_targets) dan
-- pembekuan acuan kontrak + jadwal awal saat aktivasi (PR-06).
-- Sumber kebenaran jadwal: proporsi progres item per minggu kontrak
-- numeric(14,10) (100 = item penuh). Bobot proyek dihitung saat dibaca dari
-- nilai item sebelum pajak. Satu jadwal per versi kontrak; revisi jadwal T09.

create type public.plan_status as enum ('draf', 'acuan');

alter table public.contract_versions
  add column activated_at timestamptz,
  add column activated_by uuid references public.profiles (id) on delete set null,
  add constraint version_activation_stamp check ((status = 'aktif') = (activated_at is not null));

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  contract_version_id uuid not null unique,
  label text not null default 'Jadwal awal' check (length(btrim(label)) between 1 and 80),
  status public.plan_status not null default 'draf',
  -- Naik setiap jadwal disimpan; dipakai untuk menolak penulisan usang (40001).
  revision integer not null default 0,
  -- Revisi RAB saat jadwal terakhir disimpan: RAB berubah sesudahnya = perlu ditinjau.
  rab_revision integer not null default 0,
  -- Referensi RAB saat disimpan (nilai pekerjaan, nilai item, kode, uraian) untuk sinkronisasi.
  basis jsonb check (basis is null or (jsonb_typeof(basis) = 'object' and pg_column_size(basis) < 4000000)),
  frozen_at timestamptz,
  frozen_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint plan_frozen_stamp check ((status = 'acuan') = (frozen_at is not null)),
  unique (id, project_id),
  foreign key (contract_version_id, project_id)
    references public.contract_versions (id, project_id) on delete cascade
);

-- Tanpa FK ke work_items: jadwal pekerjaan yang dihapus dari RAB tetap tersimpan
-- untuk ditinjau sampai pengguna membuangnya (BUSINESS_RULES sinkronisasi RAB).
create table public.plan_targets (
  plan_id uuid not null,
  project_id uuid not null,
  work_item_id uuid not null,
  week smallint not null check (week between 1 and 600),
  proportion numeric(14, 10) not null check (proportion > 0 and proportion <= 100),
  primary key (plan_id, work_item_id, week),
  foreign key (plan_id, project_id) references public.plans (id, project_id) on delete cascade
);

create index plans_project_idx on public.plans (project_id);
create index plan_targets_project_idx on public.plan_targets (project_id);

create trigger plans_updated_at before update on public.plans
  for each row execute function public.set_updated_at();

-- Setiap versi kontrak memiliki jadwal draf sejak dibuat.
create function public.create_version_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.plans (project_id, contract_version_id) values (new.project_id, new.id);
  return null;
end;
$$;

create trigger contract_versions_create_plan after insert on public.contract_versions
  for each row execute function public.create_version_plan();

insert into public.plans (project_id, contract_version_id)
select v.project_id, v.id from public.contract_versions v
where not exists (select 1 from public.plans p where p.contract_version_id = v.id);

create trigger plans_guard before insert or update or delete on public.plans
  for each row execute function public.guard_contract_write();
create trigger plan_targets_guard before insert or update or delete on public.plan_targets
  for each row execute function public.guard_contract_write();

-- PR-06: kontrak dan jadwal awal yang sudah menjadi acuan tidak dapat diubah,
-- juga oleh peran layanan. Hapus proyek (cascade) tetap diizinkan.
create function public.guard_frozen_baseline() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_row record;
  v_frozen boolean := false;
begin
  if tg_op = 'DELETE' then
    v_row := old;
  else
    v_row := new;
  end if;
  if tg_table_name = 'contract_versions' then
    v_frozen := tg_op <> 'INSERT' and old.status = 'aktif';
  elsif tg_table_name = 'plans' then
    v_frozen := tg_op <> 'INSERT' and old.status = 'acuan';
  elsif tg_table_name = 'item_versions' then
    select v.status = 'aktif' into v_frozen from public.contract_versions v
    where v.id = v_row.contract_version_id;
  elsif tg_table_name = 'plan_targets' then
    select p.status = 'acuan' into v_frozen from public.plans p where p.id = v_row.plan_id;
  end if;
  if coalesce(v_frozen, false)
    and exists (select 1 from public.projects p where p.id = v_row.project_id) then
    raise exception 'Kontrak dan jadwal awal sudah menjadi acuan tetap. Perubahan melalui revisi jadwal atau CCO & Addendum.'
      using errcode = '55000';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger contract_versions_frozen before update or delete on public.contract_versions
  for each row execute function public.guard_frozen_baseline();
create trigger plans_frozen before update or delete on public.plans
  for each row execute function public.guard_frozen_baseline();
create trigger item_versions_frozen before insert or update or delete on public.item_versions
  for each row execute function public.guard_frozen_baseline();
create trigger plan_targets_frozen before insert or update or delete on public.plan_targets
  for each row execute function public.guard_frozen_baseline();

-- Jumlah minggu kontrak Senin–Minggu (usulan K2) dengan minggu awal/akhir
-- parsial; sama dengan buildCalendar (calendar.ts).
create function public.contract_week_count(p_start date, p_end date) returns integer
language sql immutable set search_path = '' as $$
  select case when p_start is null or p_end is null or p_end < p_start then null
    else ((p_end - (p_start - (extract(isodow from p_start)::integer - 1))) / 7) + 1 end;
$$;

-- Kode lengkap dan nilai (volume × harga, presisi penuh) setiap baris versi kontrak.
create function public.contract_item_paths(p_version uuid)
returns table (work_item_id uuid, kind public.rab_kind, path text, value numeric)
language sql stable set search_path = '' as $$
  with recursive t as (
    select iv.work_item_id, iv.kind, iv.code::text as path, iv.volume * iv.unit_price as value
    from public.item_versions iv
    where iv.contract_version_id = p_version and iv.parent_item_id is null
    union all
    select c.work_item_id, c.kind, t.path || '.' || c.code, c.volume * c.unit_price
    from public.item_versions c
    join t on c.parent_item_id = t.work_item_id
    where c.contract_version_id = p_version
  )
  select t.work_item_id, t.kind, t.path, t.value from t;
$$;

-- PR-06: masalah yang menahan aktivasi versi kontrak draf (kosong = siap).
-- Tanpa pemeriksaan hak: dipakai pemicu aktivasi dan pembungkus di bawah.
create function public.contract_activation_issues(p_project uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  v_version public.contract_versions;
  v_plan public.plans;
  v_contract public.contracts;
  v_weeks integer;
  v_issues text[] := '{}'::text[];
  v_items integer;
  v_work numeric;
  v_n integer;
  v_list text;
begin
  select v.* into v_version from public.contract_versions v
  where v.project_id = p_project and v.status = 'draf'
  order by v.version_no limit 1;
  if not found then
    return v_issues;
  end if;
  select p.* into v_plan from public.plans p where p.contract_version_id = v_version.id;
  select c.* into v_contract from public.contracts c where c.id = v_version.contract_id;
  v_weeks := public.contract_week_count(v_version.start_date, v_version.end_date);

  -- PR-01: identitas kontrak wajib lengkap sebelum aktivasi (draf boleh belum
  -- lengkap). Label sama dengan IDENTITY_LABEL (contract-input.ts).
  select string_agg(f.label, ', ' order by f.n) into v_list
  from (values
    (1, 'Lokasi', v_contract.location is null),
    (2, 'Tahun anggaran', v_contract.fiscal_year is null),
    (3, 'Instansi', v_contract.agency is null),
    (4, 'Konsultan', v_contract.consultant is null),
    (5, 'Kontraktor', v_contract.contractor is null),
    (6, 'Nomor kontrak', v_version.document_number is null),
    (7, 'Tanggal kontrak', v_version.document_date is null),
    (8, 'Tanggal mulai', v_version.start_date is null),
    (9, 'Tanggal selesai', v_version.end_date is null),
    (10, 'Tarif PPN', v_version.tax_rate is null),
    (11, 'Nilai kontrak awal', v_version.official_value is null)
  ) as f (n, label, missing)
  where f.missing;
  if v_list is not null then
    v_issues := array_append(v_issues, format('Lengkapi identitas kontrak: %s.', v_list));
  end if;

  select count(*), coalesce(sum(t.value), 0) into v_items, v_work
  from public.contract_item_paths(v_version.id) t where t.kind = 'item';
  if v_items = 0 then
    v_issues := array_append(v_issues, 'RAB belum berisi pekerjaan.'::text);
    return v_issues;
  end if;
  if v_work = 0 then
    v_issues := array_append(v_issues, 'Nilai pekerjaan RAB masih nol.'::text);
  end if;
  if v_plan.rab_revision <> v_version.rab_revision and v_plan.revision > 0 then
    v_issues := array_append(v_issues, 'RAB berubah setelah jadwal disimpan: tinjau lalu simpan jadwal.'::text);
  end if;

  -- Pekerjaan bernilai > 0 wajib tepat 100% progres item (tanpa toleransi).
  select count(*), string_agg(s.path, ', ' order by s.path) filter (where s.rn <= 5)
  into v_n, v_list
  from (
    select t.path, row_number() over (order by t.path) as rn
    from public.contract_item_paths(v_version.id) t
    left join public.plan_targets pt on pt.plan_id = v_plan.id and pt.work_item_id = t.work_item_id
    where t.kind = 'item' and t.value > 0
    group by t.work_item_id, t.path
    having coalesce(sum(pt.proportion), 0) <> 100
  ) s;
  if v_n > 0 then
    v_issues := array_append(v_issues, format('%s pekerjaan belum dijadwalkan tepat 100%% (%s%s).',
      v_n, v_list, case when v_n > 5 then ', …' else '' end));
  end if;

  select count(*) into v_n from public.plan_targets pt
  where pt.plan_id = v_plan.id and not exists (
    select 1 from public.item_versions iv
    where iv.contract_version_id = v_version.id and iv.work_item_id = pt.work_item_id and iv.kind = 'item');
  if v_n > 0 then
    v_issues := array_append(v_issues, format('%s isian jadwal milik pekerjaan yang dihapus dari RAB.', v_n));
  end if;
  if v_weeks is not null then
    select count(*) into v_n from public.plan_targets pt
    where pt.plan_id = v_plan.id and pt.week > v_weeks;
    if v_n > 0 then
      v_issues := array_append(v_issues, format('%s isian jadwal di luar periode kontrak (%s minggu).', v_n, v_weeks));
    end if;
  end if;
  return v_issues;
end;
$$;

-- Ringkasan masalah aktivasi untuk tampilan (Administrator dan tim internal).
create function public.get_activation_issues(p_project uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_admin() or public.has_project_role(p_project,
    array['team_leader', 'inspector', 'engineer']::public.project_role[])) then
    raise exception 'Data kontrak hanya untuk Administrator dan tim internal proyek.' using errcode = '42501';
  end if;
  return public.contract_activation_issues(p_project);
end;
$$;

-- Aktivasi: tepat satu PIC aktif (T02) dan, untuk versi kontrak draf, kontrak,
-- RAB dan jadwal lengkap. Saat lulus, versi dan jadwal awalnya dibekukan
-- sebagai acuan tetap (PR-06) dalam transaksi yang sama.
create or replace function public.check_project_activation() returns trigger
language plpgsql set search_path = '' as $$
declare
  pic_count integer;
  v_issues text[];
  v_version public.contract_versions;
  v_plan public.plans;
begin
  if new.status = 'aktif' and old.status is distinct from 'aktif' then
    select count(*) into pic_count
    from public.project_members m
    where m.project_id = new.id
      and m.is_pic
      and (now() at time zone new.timezone)::date
        between m.active_from and coalesce(m.active_until, 'infinity'::date);
    if pic_count <> 1 then
      raise exception 'Proyek memerlukan tepat satu PIC aktif sebelum diaktifkan (saat ini %).', pic_count
        using errcode = 'check_violation';
    end if;

    select v.* into v_version from public.contract_versions v
    where v.project_id = new.id and v.status = 'draf'
    order by v.version_no limit 1
    for update;
    if found then
      v_issues := public.contract_activation_issues(new.id);
      if cardinality(v_issues) > 0 then
        raise exception 'Proyek belum dapat diaktifkan: %', array_to_string(v_issues, ' ')
          using errcode = 'check_violation';
      end if;
      update public.plans set status = 'acuan', frozen_at = now(), frozen_by = auth.uid()
      where contract_version_id = v_version.id
      returning * into v_plan;
      update public.contract_versions set status = 'aktif', activated_at = now(), activated_by = auth.uid()
      where id = v_version.id;
      insert into public.audit_events (operation_id, operation, project_id, actor_id, changes)
      values (
        gen_random_uuid(),
        'contract.baseline',
        new.id,
        auth.uid(),
        jsonb_build_object(
          'version_no', v_version.version_no,
          'rab_revision', v_version.rab_revision,
          'plan_revision', v_plan.revision,
          'weeks', public.contract_week_count(v_version.start_date, v_version.end_date),
          'items', (select count(*) from public.item_versions iv
                    where iv.contract_version_id = v_version.id and iv.kind = 'item'),
          'actor_name', public.profile_name(auth.uid())
        )
      );
    end if;
  end if;
  return new;
end;
$$;

-- Isian jadwal p_targets sebagai baris; minggu/proporsi tidak sah = null
-- (ditolak oleh save_schedule). Bentuk objek diperiksa lebih dulu.
create function public.schedule_input(p_targets jsonb)
returns table (work_item_id uuid, week integer, proportion numeric)
language sql immutable set search_path = '' as $$
  select t.key::uuid,
    case when w.key ~ '^[0-9]{1,4}$' then w.key::integer end,
    case when jsonb_typeof(w.value) = 'string'
      and (w.value #>> '{}') ~ '^[0-9]{1,3}(\.[0-9]{1,10})?$'
      then (w.value #>> '{}')::numeric end
  from jsonb_each(p_targets) t, jsonb_each(t.value) w;
$$;

-- PR-03: simpan seluruh jadwal draf (satu transaksi). p_targets:
-- { "<work_item_id>": { "<minggu>": "<proporsi persen item, ≤10 desimal>" } }.
-- Satu kesalahan = tidak ada yang tersimpan.
create function public.save_schedule(
  p_project uuid,
  p_expected_revision integer,
  p_operation_id uuid,
  p_targets jsonb,
  p_basis jsonb,
  p_source jsonb default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_version public.contract_versions;
  v_plan public.plans;
  v_done integer;
  v_weeks integer;
  v_bad text;
  v_cells integer;
  v_items integer;
  v_revision integer;
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_project is null or p_expected_revision is null or p_operation_id is null
    or jsonb_typeof(p_targets) is distinct from 'object' then
    raise exception 'Data jadwal belum lengkap.' using errcode = '22023';
  end if;
  if p_basis is not null and jsonb_typeof(p_basis) <> 'object' then
    raise exception 'Referensi RAB jadwal tidak sah.' using errcode = '22023';
  end if;
  if p_source is not null and jsonb_typeof(p_source) <> 'object' then
    raise exception 'Data sumber impor tidak sah.' using errcode = '22023';
  end if;
  select (e.changes ->> 'revision')::integer into v_done from public.audit_events e
  where e.operation_id = p_operation_id and e.operation in ('schedule.save', 'schedule.import');
  if found then
    return v_done;
  end if;

  v_version := public.lock_draft_contract(p_project);
  select p.* into v_plan from public.plans p where p.contract_version_id = v_version.id for update;
  if not found or v_plan.status <> 'draf' then
    raise exception 'Jadwal awal sudah menjadi acuan tetap dan hanya dapat dibaca.' using errcode = '55000';
  end if;
  if v_plan.revision <> p_expected_revision then
    raise exception 'Jadwal telah diubah pengguna lain. Muat ulang halaman lalu periksa kembali.'
      using errcode = '40001';
  end if;
  v_weeks := public.contract_week_count(v_version.start_date, v_version.end_date);
  if v_weeks is null then
    raise exception 'Lengkapi tanggal mulai dan selesai kontrak sebelum menyimpan jadwal.'
      using errcode = '22023';
  end if;

  select t.key into v_bad from jsonb_each(p_targets) t
  where t.key !~ v_uuid or jsonb_typeof(t.value) <> 'object' limit 1;
  if found then
    raise exception 'Data jadwal tidak sah.' using errcode = '22023';
  end if;

  select count(*) into v_cells from public.schedule_input(p_targets);
  if v_cells > 200000 then
    raise exception 'Jadwal maksimal 200.000 isian.' using errcode = '22023';
  end if;

  select coalesce(ip.path, 'Pekerjaan') || ' minggu ' || coalesce(s.week::text, '?') into v_bad
  from public.schedule_input(p_targets) s
  left join public.contract_item_paths(v_version.id) ip on ip.work_item_id = s.work_item_id
  where s.week is null or s.proportion is null or s.proportion <= 0 or s.proportion > 100
  limit 1;
  if found then
    raise exception '%: isian jadwal bukan angka persen 0–100 dengan maksimal 10 desimal.', v_bad
      using errcode = '22023';
  end if;
  select coalesce(ip.path, 'Pekerjaan') || ' minggu ' || s.week into v_bad
  from public.schedule_input(p_targets) s
  left join public.contract_item_paths(v_version.id) ip on ip.work_item_id = s.work_item_id
  where s.week < 1 or s.week > v_weeks limit 1;
  if found then
    raise exception '%: di luar periode kontrak (% minggu).', v_bad, v_weeks using errcode = '22023';
  end if;

  -- Hanya pekerjaan (bukan kelompok) versi ini, atau jadwal lama milik pekerjaan
  -- yang sudah dihapus dari RAB (dibawa untuk ditinjau, tidak dapat ditambah).
  select ip.path into v_bad
  from public.schedule_input(p_targets) s
  join public.contract_item_paths(v_version.id) ip on ip.work_item_id = s.work_item_id
  where ip.kind = 'kelompok' limit 1;
  if found then
    raise exception '%: kelompok tidak dijadwalkan; isi jadwal pada pekerjaannya.', v_bad
      using errcode = '22023';
  end if;
  if exists (
    select 1 from public.schedule_input(p_targets) s
    where not exists (select 1 from public.item_versions iv
                      where iv.contract_version_id = v_version.id and iv.work_item_id = s.work_item_id)
      and not exists (select 1 from public.plan_targets pt
                      where pt.plan_id = v_plan.id and pt.work_item_id = s.work_item_id
                        and pt.week = s.week and pt.proportion = s.proportion)
  ) then
    raise exception 'Jadwal memuat pekerjaan yang tidak ada di RAB. Muat ulang halaman.' using errcode = '22023';
  end if;
  select ip.path into v_bad
  from public.schedule_input(p_targets) s
  join public.contract_item_paths(v_version.id) ip on ip.work_item_id = s.work_item_id
  group by s.work_item_id, ip.path
  having sum(s.proportion) > 100 limit 1;
  if found then
    raise exception '%: total jadwal melebihi 100%% progres item.', v_bad using errcode = '22023';
  end if;

  delete from public.plan_targets where plan_id = v_plan.id;
  insert into public.plan_targets (plan_id, project_id, work_item_id, week, proportion)
  select v_plan.id, p_project, s.work_item_id, s.week, s.proportion from public.schedule_input(p_targets) s;
  select count(distinct s.work_item_id) into v_items from public.schedule_input(p_targets) s;

  update public.plans set revision = revision + 1, rab_revision = v_version.rab_revision, basis = p_basis
  where id = v_plan.id
  returning revision into v_revision;

  insert into public.audit_events (operation_id, operation, project_id, actor_id, changes)
  values (
    p_operation_id,
    case when p_source is null then 'schedule.save' else 'schedule.import' end,
    p_project,
    auth.uid(),
    jsonb_strip_nulls(jsonb_build_object(
      'revision', v_revision,
      'items', v_items,
      'cells', v_cells,
      'weeks', v_weeks,
      'file_name', left(p_source ->> 'file_name', 200),
      'file_sha256', case when (p_source ->> 'file_sha256') ~ '^[0-9a-f]{64}$'
        then p_source ->> 'file_sha256' end,
      'sheet', left(p_source ->> 'sheet', 31),
      'actor_name', public.profile_name(auth.uid())
    ))
  );
  return v_revision;
end;
$$;

alter table public.plans enable row level security;
alter table public.plan_targets enable row level security;

create policy plans_select on public.plans for select to authenticated
  using (public.is_admin() or public.has_project_role(project_id,
    array['team_leader', 'inspector', 'engineer']::public.project_role[]));
create policy plan_targets_select on public.plan_targets for select to authenticated
  using (public.is_admin() or public.has_project_role(project_id,
    array['team_leader', 'inspector', 'engineer']::public.project_role[]));

revoke all on public.plans, public.plan_targets from anon, authenticated;
grant select on public.plans, public.plan_targets to authenticated;

revoke execute on function public.create_version_plan(), public.guard_frozen_baseline(),
  public.contract_week_count(date, date), public.contract_item_paths(uuid),
  public.contract_activation_issues(uuid), public.get_activation_issues(uuid),
  public.save_schedule(uuid, integer, uuid, jsonb, jsonb, jsonb),
  public.schedule_input(jsonb)
  from public, anon;
revoke execute on function public.create_version_plan(), public.guard_frozen_baseline(),
  public.contract_item_paths(uuid), public.contract_activation_issues(uuid),
  public.schedule_input(jsonb)
  from authenticated;
grant execute on function public.contract_week_count(date, date),
  public.get_activation_issues(uuid),
  public.save_schedule(uuid, integer, uuid, jsonb, jsonb, jsonb)
  to authenticated;
