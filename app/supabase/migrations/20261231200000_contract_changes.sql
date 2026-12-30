-- T09 • CCO, addendum dan revisi jadwal (PRD 09 CC-01–CC-07, U08, K4 usulan).
-- Dokumen perubahan disusun sebagai draf di atas satu versi kontrak. Aktivasi
-- membuat versi kontrak dan jadwal baru dengan tanggal berlaku; versi lama,
-- laporan harian dan pengesahan mingguan tidak disentuh.

-- ---- Rentang berlaku versi ----
-- effective_date null = kontrak awal (berlaku sejak tanggal mulai). Versi berlaku
-- sampai sehari sebelum versi berikutnya, sehingga rentang tidak tumpang tindih.
alter table public.contract_versions
  add column effective_date date,
  add column change_id uuid,
  add constraint version_effective_required check ((version_no = 1) = (effective_date is null));
create unique index contract_versions_effective_idx
  on public.contract_versions (project_id, (coalesce(effective_date, '-infinity'::date)))
  where status = 'aktif';

-- Versi kontrak yang berlaku pada satu tanggal.
create function public.contract_version_at(p_project uuid, p_date date)
returns setof public.contract_versions
language sql stable set search_path = '' as $$
  select v.* from public.contract_versions v
  where v.project_id = p_project and v.status = 'aktif'
    and coalesce(v.effective_date, '-infinity'::date) <= p_date
  order by v.effective_date desc nulls last limit 1;
$$;

-- ---- Tabel ----
create table public.contract_changes (
  id uuid primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  base_version_id uuid not null,
  source_id uuid,
  kind text not null check (kind in ('cco', 'addendum', 'jadwal')),
  status text not null default 'draf' check (status in ('draf', 'usulan', 'disahkan')),
  -- Nomor urut per jenis: "Addendum 1", "Revisi jadwal 2".
  seq integer not null check (seq >= 1),
  -- Naik setiap draf disimpan; menolak penulisan usang (40001).
  draft_version integer not null default 1,
  number text not null default '' check (length(number) <= 120),
  doc_date date,
  effective_date date,
  reason text not null default '' check (length(reason) <= 500),
  duration_days integer check (duration_days between 1 and 4000),
  official_value numeric(20, 2) check (official_value >= 0),
  -- { "<work_item_id>": { "add", "reduce", "price", "removed" } } terhadap versi dasar.
  edits jsonb not null default '{}' check (jsonb_typeof(edits) = 'object'),
  -- Pekerjaan baru: [{ id, parentId, code, description, unit, volume, unitPrice }].
  added jsonb not null default '[]' check (jsonb_typeof(added) = 'array'),
  -- Jadwal versi baru (bentuk save_schedule); null = salinan jadwal dasar.
  targets jsonb check (jsonb_typeof(targets) = 'object'),
  created_by uuid references public.profiles (id) on delete set null,
  created_name text not null,
  recorded_at timestamptz,
  activated_at timestamptz,
  activated_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint change_status_by_kind check (
    status = 'draf' or (status = 'usulan') = (kind = 'cco')),
  constraint change_recorded_stamp check ((status = 'draf') = (recorded_at is null)),
  constraint change_activated_only_approved check (activated_at is null or status = 'disahkan'),
  unique (id, project_id),
  unique (project_id, kind, seq),
  -- Ditunda sampai akhir transaksi agar penghapusan proyek (cascade) tidak bergantung urutan.
  foreign key (base_version_id, project_id) references public.contract_versions (id, project_id)
    deferrable initially deferred,
  foreign key (source_id, project_id) references public.contract_changes (id, project_id)
    deferrable initially deferred
);
alter table public.contract_versions
  add constraint contract_versions_change_fkey foreign key (change_id, project_id)
    references public.contract_changes (id, project_id) deferrable initially deferred;
create index contract_changes_base_idx on public.contract_changes (base_version_id);

-- Berkas pendukung dan pengesahan. path = proyek/perubahan/berkas.ext.
create table public.contract_change_files (
  id uuid primary key,
  change_id uuid not null,
  project_id uuid not null,
  kind text not null check (kind in ('pendukung', 'pengesahan')),
  path text not null unique,
  name text not null check (length(name) between 1 and 200),
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (change_id, project_id)
    references public.contract_changes (id, project_id) on delete cascade
);
create index contract_change_files_change_idx on public.contract_change_files (change_id);

create trigger contract_changes_updated_at before update on public.contract_changes
  for each row execute function public.set_updated_at();

-- Dokumen yang sudah dicatat tidak berubah; hanya penanda aktivasi yang ditambahkan.
create function public.guard_recorded_change() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_row public.contract_changes;
begin
  v_row := old;
  if old.status = 'draf' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' and old.activated_at is null then
    v_row.activated_at := new.activated_at;
    v_row.activated_name := new.activated_name;
    v_row.updated_at := new.updated_at;
    if v_row is not distinct from new then
      return new;
    end if;
  end if;
  -- Akun penyusun dihapus (on delete set null).
  if tg_op = 'UPDATE' then
    v_row := old;
    v_row.created_by := new.created_by;
    v_row.updated_at := new.updated_at;
    if new.created_by is null and v_row is not distinct from new then
      return new;
    end if;
  end if;
  if exists (select 1 from public.projects p where p.id = old.project_id) then
    raise exception 'Dokumen perubahan sudah tercatat dan hanya dapat dibaca.' using errcode = '55000';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger contract_changes_recorded before update or delete on public.contract_changes
  for each row execute function public.guard_recorded_change();

do $$
declare
  t text;
begin
  foreach t in array array['contract_changes', 'contract_change_files'] loop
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

-- ---- Hasil hitung draf ----
-- Baris versi baru: volume akhir = lama + tambah − kurang; pekerjaan baru
-- ditempatkan sesudah isi kelompoknya. Baris yang dihapus tetap disertakan.
create function public.contract_change_rows(p_change uuid)
returns table (work_item_id uuid, parent_item_id uuid, kind public.rab_kind, pos integer, code text,
  description text, unit text, volume numeric, unit_price numeric, is_new boolean, removed boolean)
language sql stable set search_path = '' as $$
  with recursive c as materialized (
    select x.base_version_id, x.edits, x.added from public.contract_changes x where x.id = p_change
  ), base as materialized (
    select iv.* from c join public.item_versions iv on iv.contract_version_id = c.base_version_id
  ), edit as materialized (
    select e.key::uuid as id, e.value as v from c, jsonb_each(c.edits) e
  ), up as (
    select b.parent_item_id as ancestor, b.position from base b where b.parent_item_id is not null
    union all
    select b.parent_item_id, u.position from up u join base b on b.work_item_id = u.ancestor
    where b.parent_item_id is not null
  ), depth as (
    select b.work_item_id, 0 as d from base b where b.parent_item_id is null
    union all
    select b.work_item_id, p.d + 1 from depth p join base b on b.parent_item_id = p.work_item_id
  ), merged as (
    select b.work_item_id, b.parent_item_id, b.kind, b.position as at, 0 as d, 0::bigint as n,
      b.code, b.description, b.unit,
      b.volume + coalesce((e.v ->> 'add')::numeric, 0) - coalesce((e.v ->> 'reduce')::numeric, 0) as volume,
      coalesce((e.v ->> 'price')::numeric, b.unit_price) as unit_price,
      false as is_new, coalesce((e.v ->> 'removed')::boolean, false) as removed
    from base b left join edit e on e.id = b.work_item_id
    union all
    select (a.v ->> 'id')::uuid, (a.v ->> 'parentId')::uuid, 'item',
      coalesce((select max(u.position) from up u where u.ancestor = (a.v ->> 'parentId')::uuid),
        (select b.position from base b where b.work_item_id = (a.v ->> 'parentId')::uuid),
        (select max(b.position) from base b)),
      -- Kelompok terdalam ditutup lebih dahulu bila berakhir di baris yang sama.
      1000 - coalesce((select p.d from depth p where p.work_item_id = (a.v ->> 'parentId')::uuid), -1),
      a.n, a.v ->> 'code', a.v ->> 'description', a.v ->> 'unit',
      (a.v ->> 'volume')::numeric, (a.v ->> 'unitPrice')::numeric, true, false
    from c, jsonb_array_elements(c.added) with ordinality a (v, n)
  )
  select m.work_item_id, m.parent_item_id, m.kind,
    (row_number() over (order by m.at, m.d, m.n) - 1)::integer,
    m.code, m.description, m.unit, m.volume, m.unit_price, m.is_new, m.removed
  from merged m;
$$;

-- Jadwal versi baru: isian draf, atau salinan jadwal dasar bila belum diubah.
create function public.contract_change_targets(p_change uuid)
returns table (work_item_id uuid, week integer, proportion numeric)
language sql stable set search_path = '' as $$
  with t as (
    select s.work_item_id, s.week, s.proportion
    from public.contract_changes c cross join lateral public.schedule_input(c.targets) s
    where c.id = p_change and c.targets is not null
    union all
    select pt.work_item_id, pt.week, pt.proportion
    from public.contract_changes c
    join public.plans p on p.contract_version_id = c.base_version_id
    join public.plan_targets pt on pt.plan_id = p.id
    where c.id = p_change and c.targets is null
  )
  select t.* from t
  join public.contract_change_rows(p_change) r on r.work_item_id = t.work_item_id
  where r.kind = 'item' and not r.removed;
$$;

-- Kelengkapan dokumen dan isian (CC-02, CC-04). Kosong = dapat dicatat.
create function public.contract_change_data_issues(p_change uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.contract_changes;
  v_base public.contract_versions;
  v_issues text[] := '{}'::text[];
  v_list text;
begin
  select x.* into c from public.contract_changes x where x.id = p_change;
  select v.* into v_base from public.contract_versions v where v.id = c.base_version_id;
  select string_agg(f.label, ', ' order by f.n) into v_list
  from (values
    (1, 'nomor dokumen', c.number = ''),
    (2, 'tanggal dokumen', c.doc_date is null),
    (3, 'tanggal berlaku', c.effective_date is null),
    (4, 'alasan perubahan', length(c.reason) < 3),
    (5, 'berkas pendukung', c.kind = 'cco' and not exists (
      select 1 from public.contract_change_files f where f.change_id = c.id)),
    (6, 'dokumen pengesahan', c.kind <> 'cco' and not exists (
      select 1 from public.contract_change_files f where f.change_id = c.id and f.kind = 'pengesahan'))
  ) f (n, label, missing) where f.missing;
  if v_list is not null then
    v_issues := array_append(v_issues, format('Lengkapi %s.', v_list));
  end if;
  select string_agg(r.code || ' ' || r.description, ', ' order by r.pos) into v_list
  from public.contract_change_rows(c.id) r where not r.removed and r.volume < 0;
  if v_list is not null then
    v_issues := array_append(v_issues, format('Pengurangan melebihi volume: %s.', v_list));
  end if;
  select string_agg(d.code, ', ') into v_list from (
    select min(r.code) as code from public.contract_change_rows(c.id) r where not r.removed
    group by r.parent_item_id, upper(r.code) having count(*) > 1) d;
  if v_list is not null then
    v_issues := array_append(v_issues, format('Kode ganda dalam satu kelompok: %s.', v_list));
  end if;
  if (select coalesce(sum(r.volume * r.unit_price), 0) from public.contract_change_rows(c.id) r
      where r.kind = 'item' and not r.removed) <= 0 then
    v_issues := array_append(v_issues, 'Nilai pekerjaan versi baru masih nol.'::text);
  end if;
  if c.effective_date <= v_base.start_date then
    v_issues := array_append(v_issues, 'Tanggal berlaku harus sesudah tanggal mulai kontrak.'::text);
  end if;
  if c.effective_date > v_base.start_date + coalesce(c.duration_days, v_base.end_date - v_base.start_date + 1) - 1 then
    v_issues := array_append(v_issues, 'Tanggal berlaku melewati akhir masa pelaksanaan versi baru.'::text);
  end if;
  return v_issues;
end;
$$;

-- Syarat aktivasi (CC-05–CC-07). Kosong = dapat diaktifkan.
create function public.contract_change_issues(p_change uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.contract_changes;
  v_base public.contract_versions;
  v_end date;
  v_closed date;
  v_weeks integer;
  v_issues text[];
  v_list text;
begin
  select x.* into c from public.contract_changes x where x.id = p_change;
  select v.* into v_base from public.contract_versions v where v.id = c.base_version_id;
  if c.kind = 'cco' then
    return array['Usulan CCO tidak diaktifkan langsung. Catat addendum yang sudah disahkan dari usulan ini.'];
  end if;
  v_issues := public.contract_change_data_issues(p_change);
  if c.status <> 'disahkan' then
    v_issues := array_append(v_issues, 'Pengesahan dokumen belum dicatat.'::text);
  end if;
  v_end := v_base.start_date + coalesce(c.duration_days, v_base.end_date - v_base.start_date + 1) - 1;
  v_weeks := public.contract_week_count(v_base.start_date, v_end);

  -- CC-07: volume resmi tidak pernah dipotong. Pekerjaan yang dihapus juga tidak
  -- boleh memiliki volume harian yang belum masuk hasil ukur.
  with paths as (select p.work_item_id, p.path from public.contract_item_paths(c.base_version_id) p),
  official as (
    select i.work_item_id, sum(i.measured_volume) as volume
    from public.measurement_periods m
    join public.measured_items i on i.approval_id = m.active_approval_id
    where m.project_id = c.project_id group by i.work_item_id)
  select string_agg(format('%s akhir %s %s, terealisasi %s %s', p.path,
      trim_scale(case when r.removed then 0 else r.volume end), r.unit,
      trim_scale(greatest(coalesce(o.volume, 0), case when r.removed then coalesce(s.other, 0) else 0 end)), r.unit),
    '; ' order by r.pos) into v_list
  from public.contract_change_rows(p_change) r
  join paths p on p.work_item_id = r.work_item_id
  left join official o on o.work_item_id = r.work_item_id
  left join public.sent_item_totals(c.project_id, 'infinity'::date) s on s.work_item_id = r.work_item_id
  where r.kind = 'item' and case when r.removed
    then greatest(coalesce(o.volume, 0), coalesce(s.other, 0)) > 0
    else r.volume < coalesce(o.volume, 0) end;
  if v_list is not null then
    v_issues := array_append(v_issues,
      format('Volume di bawah realisasi (%s). Perlu keputusan terdokumentasi.', v_list));
  end if;

  -- CC-05: setiap pekerjaan bernilai tepat 100% dan di dalam masa pelaksanaan.
  select string_agg(q.label, ', ' order by q.pos) into v_list from (
    select r.pos, r.code || ' ' || r.description as label
    from public.contract_change_rows(p_change) r
    left join public.contract_change_targets(p_change) t on t.work_item_id = r.work_item_id
    where r.kind = 'item' and not r.removed and r.volume * r.unit_price > 0
    group by r.work_item_id, r.pos, r.code, r.description
    having coalesce(sum(t.proportion), 0) <> 100
    order by r.pos limit 5) q;
  if v_list is not null then
    v_issues := array_append(v_issues, format('Jadwal belum tepat 100%%: %s.', v_list));
  end if;
  if exists (select 1 from public.contract_change_targets(p_change) t where t.week > v_weeks) then
    v_issues := array_append(v_issues, format('Jadwal melewati masa pelaksanaan versi baru (%s minggu).', v_weeks));
  end if;

  -- CC-06: satu versi per tanggal, disusun berurutan dari versi yang berlaku.
  select string_agg(format('%s (v%s) berlaku %s', v.label, v.version_no,
    to_char(coalesce(v.effective_date, v.start_date), 'DD-MM-YYYY')), ', ') into v_list
  from public.contract_versions v
  where v.project_id = c.project_id and v.status = 'aktif' and v.effective_date >= c.effective_date;
  if v_list is not null then
    v_issues := array_append(v_issues, format('Tanggal berlaku harus sesudah versi lain: %s.', v_list));
  elsif c.base_version_id is distinct from
    (select v.id from public.contract_version_at(c.project_id, c.effective_date) v) then
    v_issues := array_append(v_issues,
      'Dasar draf bukan versi yang berlaku pada tanggal berlaku. Buat draf baru dari versi tersebut.'::text);
  end if;

  -- K4 (usulan): berlaku surut ke minggu yang sudah disahkan ditahan.
  select max(m.period_end) into v_closed from public.measurement_periods m
  where m.project_id = c.project_id and m.active_approval_id is not null;
  if c.effective_date <= v_closed then
    v_issues := array_append(v_issues, format(
      'Hasil ukur sudah disahkan sampai %s. Tanggal berlaku surut menunggu keputusan K4.',
      to_char(v_closed, 'DD-MM-YYYY')));
  elsif v_closed = v_base.end_date and v_end > v_closed and extract(isodow from v_closed) < 7 then
    v_issues := array_append(v_issues,
      'Minggu terakhir kontrak sudah disahkan dan akan bertambah harinya. Perubahan periodenya menunggu keputusan K4.'::text);
  end if;
  if exists (select 1 from public.daily_reports r where r.project_id = c.project_id and r.report_date > v_end) then
    v_issues := array_append(v_issues, 'Sudah ada laporan harian sesudah akhir masa pelaksanaan versi baru.'::text);
  end if;
  return v_issues;
end;
$$;

-- ---- Tulis ----
-- Hak perubahan kontrak: Team Leader (tabel peran PRD; K4 masih usulan). Kunci sama
-- dengan pengesahan laporan, sehingga minggu tidak disahkan bersamaan dengan aktivasi.
create function public.begin_contract_change(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_project is null or not public.has_project_role(p_project,
    array['team_leader']::public.project_role[]) then
    raise exception 'Perubahan kontrak hanya oleh Team Leader proyek ini.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('simp.report.' || p_project::text, 0));
  if (select p.status from public.projects p where p.id = p_project) <> 'aktif' then
    raise exception 'Perubahan kontrak hanya dibuat pada proyek aktif.' using errcode = '55000';
  end if;
end;
$$;

-- Kunci draf; menolak penulisan usang dan dokumen yang sudah dicatat.
create function public.lock_contract_change(p_change uuid, p_expected_version integer)
returns public.contract_changes
language plpgsql security definer set search_path = '' as $$
declare
  c public.contract_changes;
begin
  perform public.begin_contract_change(
    (select x.project_id from public.contract_changes x where x.id = p_change));
  select x.* into c from public.contract_changes x where x.id = p_change for update;
  if c.draft_version is distinct from p_expected_version then
    raise exception 'Dokumen perubahan telah diubah. Muat ulang halaman untuk melihat versi terbaru.'
      using errcode = '40001';
  end if;
  return c;
end;
$$;

-- CC-01–CC-05 • Buat (p_expected_version 0) atau simpan draf secara utuh. p_data:
-- { kind, source_id, number, doc_date, effective_date, reason, duration_days,
--   official_value, edits, added, targets }; angka berupa teks desimal bertitik.
create function public.save_contract_change(
  p_project uuid, p_id uuid, p_expected_version integer, p_data jsonb
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  c public.contract_changes;
  v_kind text;
  v_base uuid;
  v_edits jsonb := coalesce(p_data -> 'edits', '{}'::jsonb);
  v_added jsonb := coalesce(p_data -> 'added', '[]'::jsonb);
  v_targets jsonb := nullif(p_data -> 'targets', 'null'::jsonb);
  v_effective date;
  v_today date;
  v_volume constant text := '^[0-9]{1,14}(\.[0-9]{1,6})?$';
  v_price constant text := '^[0-9]{1,18}(\.[0-9]{1,2})?$';
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  perform public.begin_contract_change(p_project);
  if p_id is null or p_expected_version is null or jsonb_typeof(p_data) is distinct from 'object'
    or jsonb_typeof(v_edits) <> 'object' or jsonb_typeof(v_added) <> 'array'
    or (v_targets is not null and jsonb_typeof(v_targets) <> 'object') then
    raise exception 'Data perubahan belum lengkap.' using errcode = '22023';
  end if;
  v_effective := nullif(p_data ->> 'effective_date', '')::date;
  select x.* into c from public.contract_changes x where x.id = p_id for update;
  if (found and (c.project_id <> p_project or c.draft_version <> p_expected_version))
    or (not found and p_expected_version <> 0) then
    raise exception 'Dokumen perubahan telah diubah. Muat ulang halaman untuk melihat versi terbaru.'
      using errcode = '40001';
  end if;
  if c.status <> 'draf' then
    raise exception 'Dokumen perubahan sudah tercatat dan hanya dapat dibaca.' using errcode = '55000';
  end if;
  if c.id is null then
    v_kind := p_data ->> 'kind';
    select (now() at time zone p.timezone)::date into v_today from public.projects p where p.id = p_project;
    -- CC-01: salinan versi yang berlaku pada tanggal berlaku, atau hari ini.
    select v.id into v_base from public.contract_version_at(p_project, coalesce(v_effective, v_today)) v;
    if nullif(p_data ->> 'source_id', '') is not null and not exists (
      select 1 from public.contract_changes s where s.id = (p_data ->> 'source_id')::uuid
        and s.project_id = p_project and s.kind = 'cco' and s.status = 'usulan' and v_kind = 'addendum') then
      raise exception 'Addendum dicatat dari usulan CCO yang sudah tercatat.' using errcode = '22023';
    end if;
  else
    v_kind := c.kind;
    v_base := c.base_version_id;
  end if;
  if v_kind is null or v_kind not in ('cco', 'addendum', 'jadwal') then
    raise exception 'Pilih jenis perubahan.' using errcode = '22023';
  end if;

  if v_kind = 'jadwal' and (v_edits <> '{}'::jsonb or v_added <> '[]'::jsonb) then
    raise exception 'Revisi jadwal tidak mengubah volume, harga atau pekerjaan.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(v_edits) e
    where jsonb_typeof(e.value) <> 'object' or not exists (
      select 1 from public.item_versions iv
      where iv.contract_version_id = v_base and iv.kind = 'item' and iv.work_item_id::text = e.key)) then
    raise exception 'Perubahan memuat pekerjaan yang tidak ada di kontrak dasar.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(v_edits) e
    where coalesce(e.value ->> 'add', '0') !~ v_volume or coalesce(e.value ->> 'reduce', '0') !~ v_volume
      or coalesce(e.value ->> 'price', '0') !~ v_price
      or coalesce(e.value ->> 'removed', 'false') not in ('true', 'false')) then
    raise exception 'Isi volume tidak negatif (maksimal 6 desimal) dan harga tidak negatif (maksimal 2 desimal).'
      using errcode = '22023';
  end if;
  if jsonb_array_length(v_added) > 1000 or exists (
    select 1 from jsonb_array_elements(v_added) a
    where jsonb_typeof(a) <> 'object' or coalesce(a ->> 'id', '') !~ v_uuid
      or btrim(coalesce(a ->> 'code', '')) !~ '^[^.]{1,20}$'
      or length(btrim(coalesce(a ->> 'description', ''))) not between 1 and 500
      or length(btrim(coalesce(a ->> 'unit', ''))) not between 1 and 30
      or coalesce(a ->> 'volume', '') !~ v_volume or coalesce(a ->> 'unitPrice', '') !~ v_price) then
    raise exception 'Pekerjaan baru belum lengkap: isi kode, uraian, satuan, volume dan harga.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_added) a
    where a ->> 'parentId' is not null and not exists (
      select 1 from public.item_versions iv where iv.contract_version_id = v_base
        and iv.kind = 'kelompok' and iv.work_item_id::text = a ->> 'parentId')) then
    raise exception 'Kelompok pekerjaan baru tidak ada di kontrak dasar.' using errcode = '22023';
  end if;
  -- CC-04: pekerjaan baru beridentitas baru; identitas lama tidak dipakai ulang.
  if exists (select 1 from jsonb_array_elements(v_added) a
      join public.work_items w on w.id = (a ->> 'id')::uuid)
    or (select count(distinct a ->> 'id') from jsonb_array_elements(v_added) a) <> jsonb_array_length(v_added) then
    raise exception 'Identitas pekerjaan baru sudah dipakai pekerjaan lain.' using errcode = '22023';
  end if;
  if v_targets is not null then
    if exists (select 1 from jsonb_each(v_targets) t
      where t.key !~ v_uuid or jsonb_typeof(t.value) <> 'object') then
      raise exception 'Data jadwal tidak sah.' using errcode = '22023';
    end if;
    if exists (select 1 from public.schedule_input(v_targets) s
      where s.week is null or s.week not between 1 and 600
        or s.proportion is null or s.proportion <= 0 or s.proportion > 100) then
      raise exception 'Isian jadwal bukan angka persen 0–100 dengan maksimal 10 desimal.' using errcode = '22023';
    end if;
  end if;

  if c.id is null then
    insert into public.contract_changes (id, project_id, base_version_id, source_id, kind, seq,
      created_by, created_name)
    values (p_id, p_project, v_base, nullif(p_data ->> 'source_id', '')::uuid, v_kind,
      (select coalesce(max(x.seq), 0) + 1 from public.contract_changes x
        where x.project_id = p_project and x.kind = v_kind),
      auth.uid(), public.profile_name(auth.uid()));
    insert into public.audit_events (operation_id, operation, project_id, actor_id, changes)
    values (gen_random_uuid(), 'contract.change_create', p_project, auth.uid(), jsonb_build_object(
      'change_id', p_id, 'kind', v_kind, 'actor_name', public.profile_name(auth.uid())));
  end if;
  update public.contract_changes x set
    draft_version = case when c.id is null then 1 else x.draft_version + 1 end,
    number = btrim(coalesce(p_data ->> 'number', '')),
    doc_date = nullif(p_data ->> 'doc_date', '')::date,
    effective_date = v_effective,
    reason = btrim(coalesce(p_data ->> 'reason', '')),
    duration_days = nullif(p_data ->> 'duration_days', '')::integer,
    official_value = case when v_kind = 'jadwal' then null
      else nullif(p_data ->> 'official_value', '')::numeric end,
    edits = v_edits, added = v_added, targets = v_targets
  where x.id = p_id
  returning x.draft_version into c.draft_version;
  return c.draft_version;
end;
$$;

-- CC-02 • Catat dokumen: usulan CCO, atau addendum/revisi jadwal yang sudah
-- disahkan. Konflik realisasi tidak menahan pencatatan, hanya aktivasinya.
create function public.record_contract_change(p_change uuid, p_expected_version integer, p_operation_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.contract_changes;
  v_issues text[];
begin
  c := public.lock_contract_change(p_change, p_expected_version);
  if public.report_operation_done(p_operation_id, 'contract.change_record', 'change_id', p_change) then
    return;
  end if;
  if c.status <> 'draf' then
    raise exception 'Dokumen perubahan sudah tercatat. Muat ulang halaman.' using errcode = '40001';
  end if;
  v_issues := public.contract_change_data_issues(p_change);
  if cardinality(v_issues) > 0 then
    raise exception 'Dokumen belum dapat dicatat: %', array_to_string(v_issues, ' ') using errcode = '22023';
  end if;
  update public.contract_changes set recorded_at = clock_timestamp(),
    status = case when kind = 'cco' then 'usulan' else 'disahkan' end
  where id = p_change;
  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (p_operation_id, 'contract.change_record', c.project_id, auth.uid(), c.reason, jsonb_build_object(
    'change_id', p_change, 'kind', c.kind, 'number', c.number, 'actor_name', public.profile_name(auth.uid())));
end;
$$;

-- CC-06 • Aktivasi dalam satu transaksi: versi kontrak, pekerjaan dan jadwal baru
-- dibekukan. Diulang dengan ID operasi sama = satu versi.
create function public.activate_contract_change(p_change uuid, p_expected_version integer, p_operation_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.contract_changes;
  v_base public.contract_versions;
  v_version uuid;
  v_plan uuid;
  v_no integer;
  v_end date;
  v_issues text[];
begin
  c := public.lock_contract_change(p_change, p_expected_version);
  if public.report_operation_done(p_operation_id, 'contract.activate', 'change_id', p_change) then
    return (select v.id from public.contract_versions v where v.change_id = p_change);
  end if;
  if c.activated_at is not null then
    raise exception 'Perubahan ini sudah diaktifkan. Muat ulang halaman.' using errcode = '40001';
  end if;
  v_issues := public.contract_change_issues(p_change);
  if cardinality(v_issues) > 0 then
    raise exception 'Aktivasi ditahan: %', array_to_string(v_issues, ' ') using errcode = '22023';
  end if;
  select v.* into v_base from public.contract_versions v where v.id = c.base_version_id;
  v_end := v_base.start_date + coalesce(c.duration_days, v_base.end_date - v_base.start_date + 1) - 1;
  select max(v.version_no) + 1 into v_no from public.contract_versions v where v.contract_id = v_base.contract_id;

  insert into public.contract_versions (contract_id, project_id, version_no, label, document_number,
    document_date, start_date, end_date, tax_label, tax_rate, official_value, effective_date, change_id)
  values (v_base.contract_id, c.project_id, v_no,
    case c.kind when 'addendum' then 'Addendum ' else 'Revisi jadwal ' end || c.seq,
    v_base.document_number, v_base.document_date, v_base.start_date, v_end, v_base.tax_label, v_base.tax_rate,
    case when c.kind = 'jadwal' then v_base.official_value else c.official_value end, c.effective_date, p_change)
  returning id into v_version;
  insert into public.work_items (id, project_id)
  select r.work_item_id, c.project_id from public.contract_change_rows(p_change) r where r.is_new;
  insert into public.item_versions (contract_version_id, work_item_id, project_id, parent_item_id, kind,
    position, code, description, unit, volume, unit_price)
  select v_version, r.work_item_id, c.project_id, r.parent_item_id, r.kind, r.pos, btrim(r.code),
    btrim(r.description), r.unit, r.volume, r.unit_price
  from public.contract_change_rows(p_change) r where not r.removed;

  select p.id into v_plan from public.plans p where p.contract_version_id = v_version;
  insert into public.plan_targets (plan_id, project_id, work_item_id, week, proportion)
  select v_plan, c.project_id, t.work_item_id, t.week, t.proportion
  from public.contract_change_targets(p_change) t;
  update public.plans set label = case c.kind when 'addendum' then 'Jadwal Addendum ' else 'Revisi jadwal ' end || c.seq,
    revision = 1, status = 'acuan', frozen_at = now(), frozen_by = auth.uid()
  where id = v_plan;
  update public.contract_versions set status = 'aktif', activated_at = now(), activated_by = auth.uid()
  where id = v_version;

  -- Masa pelaksanaan berubah: minggu terakhir yang belum disahkan mengikuti akhir baru.
  update public.measurement_periods m set
    period_end = least(v_end, m.period_start - extract(isodow from m.period_start)::integer + 7)
  where m.project_id = c.project_id and m.active_approval_id is null and m.period_start <= v_end;
  -- Laporan yang belum berisi pekerjaan dan belum pernah dikirim mengikuti versi baru.
  update public.daily_reports r set contract_version_id = v_version
  where r.project_id = c.project_id and r.report_date >= c.effective_date
    and not exists (select 1 from public.daily_revisions d where d.report_id = r.id
      and (d.status <> 'draf' or d.revision_no > 0
        or exists (select 1 from public.daily_contributions x where x.revision_id = d.id)));
  update public.contract_changes set activated_at = clock_timestamp(),
    activated_name = public.profile_name(auth.uid())
  where id = p_change;
  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (p_operation_id, 'contract.activate', c.project_id, auth.uid(), c.reason, jsonb_build_object(
    'change_id', p_change, 'kind', c.kind, 'number', c.number, 'version_no', v_no,
    'version_id', v_version, 'base_version_id', c.base_version_id, 'effective_date', c.effective_date,
    'actor_name', public.profile_name(auth.uid())));
  return v_version;
end;
$$;

-- Batalkan draf. Mengembalikan path berkas untuk dibersihkan dari penyimpanan.
create function public.discard_contract_change(p_change uuid, p_expected_version integer) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  c public.contract_changes;
  v_paths text[];
begin
  c := public.lock_contract_change(p_change, p_expected_version);
  if c.status <> 'draf' then
    raise exception 'Dokumen perubahan sudah tercatat dan hanya dapat dibaca.' using errcode = '55000';
  end if;
  select coalesce(array_agg(f.path), '{}') into v_paths
  from public.contract_change_files f where f.change_id = p_change;
  delete from public.contract_changes where id = p_change;
  insert into public.audit_events (operation_id, operation, project_id, actor_id, changes)
  values (gen_random_uuid(), 'contract.change_discard', c.project_id, auth.uid(), jsonb_build_object(
    'change_id', p_change, 'kind', c.kind, 'number', c.number, 'actor_name', public.profile_name(auth.uid())));
  return v_paths;
end;
$$;

-- ---- Berkas ----
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dokumen-kontrak', 'dokumen-kontrak', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']);

create function public.can_use_contract_file(p_path text, p_action text) returns boolean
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
      when 'add' then exists (select 1 from public.contract_changes c
        where c.id = v_part[2]::uuid and c.project_id = v_part[1]::uuid and c.status = 'draf')
      when 'delete' then not exists (select 1 from public.contract_change_files f where f.path = p_path)
      else false end;
end;
$$;
create policy dokumen_kontrak_select on storage.objects for select to authenticated
  using (bucket_id = 'dokumen-kontrak' and public.can_use_contract_file(name, 'read'));
create policy dokumen_kontrak_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'dokumen-kontrak' and public.can_use_contract_file(name, 'add'));
create policy dokumen_kontrak_delete on storage.objects for delete to authenticated
  using (bucket_id = 'dokumen-kontrak' and public.can_use_contract_file(name, 'delete'));

-- Catat berkas yang sudah tersimpan (p_name terisi) atau hapus dari draf (p_name null).
create function public.set_contract_change_file(
  p_id uuid, p_change uuid, p_path text, p_kind text default 'pendukung', p_name text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.contract_changes;
begin
  select x.* into c from public.contract_changes x where x.id = p_change;
  perform public.begin_contract_change(c.project_id);
  if (select x.status from public.contract_changes x where x.id = p_change) <> 'draf' then
    raise exception 'Dokumen perubahan sudah tercatat dan berkasnya tidak dapat diubah.' using errcode = '55000';
  end if;
  if p_name is null then
    delete from public.contract_change_files f where f.id = p_id and f.change_id = p_change;
    return;
  end if;
  if p_path !~ ('^' || c.project_id || '/' || p_change || '/' || p_id || '\.(pdf|jpg|png)$')
    or not exists (select 1 from storage.objects o where o.bucket_id = 'dokumen-kontrak' and o.name = p_path) then
    raise exception 'Berkas belum tersimpan. Coba lagi.' using errcode = '22023';
  end if;
  insert into public.contract_change_files (id, change_id, project_id, kind, path, name, uploaded_by)
  values (p_id, p_change, c.project_id, p_kind, p_path,
    coalesce(nullif(left(btrim(p_name), 200), ''), 'dokumen'), auth.uid())
  on conflict (id) do nothing;
end;
$$;

revoke execute on function
  public.contract_version_at(uuid, date), public.guard_recorded_change(),
  public.contract_change_rows(uuid), public.contract_change_targets(uuid),
  public.contract_change_data_issues(uuid), public.contract_change_issues(uuid),
  public.begin_contract_change(uuid), public.lock_contract_change(uuid, integer),
  public.save_contract_change(uuid, uuid, integer, jsonb),
  public.record_contract_change(uuid, integer, uuid),
  public.activate_contract_change(uuid, integer, uuid),
  public.discard_contract_change(uuid, integer),
  public.can_use_contract_file(text, text),
  public.set_contract_change_file(uuid, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function
  public.save_contract_change(uuid, uuid, integer, jsonb),
  public.record_contract_change(uuid, integer, uuid),
  public.activate_contract_change(uuid, integer, uuid),
  public.discard_contract_change(uuid, integer),
  public.can_use_contract_file(text, text),
  public.set_contract_change_file(uuid, uuid, text, text, text)
  to authenticated;
