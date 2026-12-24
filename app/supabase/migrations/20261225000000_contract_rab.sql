-- T04 • Identitas kontrak (PR-01) dan RAB (PR-02, IM-01/IM-02, DATABASE.md baris 2).
-- RAB disimpan sebagai satu transaksi utuh (ganti seluruh isi versi draf) dengan
-- pemeriksaan revisi, ID operasi anti-ganda dan catatan audit. Gagal = tidak ada
-- data parsial. Jadwal (plans) dibuat pada T05; CCO/addendum pada T09.

create type public.contract_version_status as enum ('draf', 'aktif');
create type public.rab_kind as enum ('kelompok', 'item');

-- Satu kontrak per proyek: pihak dan identitas yang tidak berubah antarversi.
create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects (id) on delete cascade,
  location text check (location is null or length(btrim(location)) between 1 and 200),
  fiscal_year smallint check (fiscal_year is null or fiscal_year between 2000 and 2100),
  agency text check (agency is null or length(btrim(agency)) between 1 and 200),
  consultant text check (consultant is null or length(btrim(consultant)) between 1 and 200),
  contractor text check (contractor is null or length(btrim(contractor)) between 1 and 200),
  -- Naik setiap identitas disimpan; dipakai untuk menolak penulisan usang.
  revision integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id)
);

-- Versi kontrak: dokumen, periode, pajak dan nilai resmi milik versi masing-masing.
-- T04 hanya membuat versi 1 (kontrak awal). Rentang berlaku antarversi diatur T09.
create table public.contract_versions (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null,
  project_id uuid not null,
  version_no integer not null check (version_no >= 1),
  label text not null default 'Kontrak awal' check (length(btrim(label)) between 1 and 80),
  status public.contract_version_status not null default 'draf',
  document_number text check (document_number is null or length(btrim(document_number)) between 1 and 120),
  document_date date,
  start_date date,
  end_date date,
  tax_label text not null default 'PPN' check (length(btrim(tax_label)) between 1 and 40),
  -- Tarif persen dari dokumen kontrak; null = belum ditetapkan (tidak di-hardcode).
  tax_rate numeric(7, 4) check (tax_rate is null or tax_rate between 0 and 100),
  -- Nilai kontrak resmi sesuai dokumen; null = belum ditetapkan. Terpisah dari hasil hitung.
  official_value numeric(20, 2) check (official_value is null or official_value >= 0),
  rab_revision integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint version_period_valid check (start_date is null or end_date is null or end_date >= start_date),
  unique (contract_id, version_no),
  unique (id, project_id),
  foreign key (contract_id, project_id) references public.contracts (id, project_id) on delete cascade
);

-- Identitas pekerjaan stabil lintas versi kontrak (dipakai jadwal, laporan, CCO).
create table public.work_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (id, project_id)
);

-- Isi RAB per versi. Urutan position = pre-order (induk sebelum anaknya).
-- Kode adalah segmen lokal ("IV", "A", "1"); kode lengkap = gabungan induk.
create table public.item_versions (
  contract_version_id uuid not null,
  work_item_id uuid not null,
  project_id uuid not null,
  parent_item_id uuid,
  kind public.rab_kind not null,
  position integer not null check (position >= 0),
  code text not null check (code = btrim(code) and length(code) between 1 and 20 and strpos(code, '.') = 0),
  code_key text generated always as (upper(code)) stored,
  description text not null check (length(btrim(description)) between 1 and 500),
  unit text,
  volume numeric(20, 6),
  unit_price numeric(20, 2),
  primary key (contract_version_id, work_item_id),
  unique (contract_version_id, position),
  -- Kode ganda dalam kelompok yang sama ditolak (IM-02).
  constraint item_sibling_code_unique unique nulls not distinct (contract_version_id, parent_item_id, code_key),
  -- Kelompok hanya menjumlahkan anak: tanpa satuan, volume dan harga.
  constraint item_fields_by_kind check (
    (kind = 'kelompok' and unit is null and volume is null and unit_price is null)
    or (
      kind = 'item'
      and unit is not null and length(btrim(unit)) between 1 and 30
      and volume is not null and volume >= 0
      and unit_price is not null and unit_price >= 0
    )
  ),
  foreign key (contract_version_id, project_id)
    references public.contract_versions (id, project_id) on delete cascade,
  foreign key (work_item_id, project_id) references public.work_items (id, project_id) on delete cascade,
  foreign key (contract_version_id, parent_item_id)
    references public.item_versions (contract_version_id, work_item_id)
    on delete cascade deferrable initially deferred
);

create index item_versions_project_idx on public.item_versions (project_id);
create index item_versions_work_item_idx on public.item_versions (work_item_id);
create index contract_versions_project_idx on public.contract_versions (project_id, version_no);

create trigger contracts_updated_at before update on public.contracts
  for each row execute function public.set_updated_at();
create trigger contract_versions_updated_at before update on public.contract_versions
  for each row execute function public.set_updated_at();

-- Proyek baru langsung memiliki kontrak dan versi awal berstatus draf.
create function public.create_project_contract() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_contract uuid;
begin
  insert into public.contracts (project_id) values (new.id) returning id into v_contract;
  insert into public.contract_versions (contract_id, project_id, version_no)
  values (v_contract, new.id, 1);
  return null;
end;
$$;

create trigger projects_create_contract after insert on public.projects
  for each row execute function public.create_project_contract();

-- Proyek yang sudah ada sebelum migrasi ini (database kosong: biasanya tidak ada).
with created as (
  insert into public.contracts (project_id)
  select p.id from public.projects p
  where not exists (select 1 from public.contracts c where c.project_id = p.id)
  returning id, project_id
)
insert into public.contract_versions (contract_id, project_id, version_no)
select id, project_id, 1 from created;

-- Proyek arsip hanya dapat dibaca, juga untuk peran layanan (AK-02).
create function public.guard_contract_write() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_project uuid;
  v_status public.project_status;
begin
  if tg_op = 'DELETE' then
    v_project := old.project_id;
  else
    v_project := new.project_id;
  end if;
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'Data kontrak tidak dapat dipindah ke proyek lain.' using errcode = '22023';
  end if;
  select p.status into v_status from public.projects p where p.id = v_project;
  -- Proyek sedang dihapus (cascade): tidak ada aturan yang perlu dijaga.
  if found and v_status = 'arsip' then
    raise exception 'Proyek diarsipkan hanya dapat dibaca.' using errcode = '55000';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger contracts_guard before insert or update or delete on public.contracts
  for each row execute function public.guard_contract_write();
create trigger contract_versions_guard before insert or update or delete on public.contract_versions
  for each row execute function public.guard_contract_write();
create trigger work_items_guard before insert or update or delete on public.work_items
  for each row execute function public.guard_contract_write();
create trigger item_versions_guard before insert or update or delete on public.item_versions
  for each row execute function public.guard_contract_write();

-- Hak ubah kontrak/RAB: Administrator atau Team Leader aktif, proyek masih draf.
-- Mengunci versi draf dan mengembalikannya.
create function public.lock_draft_contract(p_project uuid)
returns public.contract_versions
language plpgsql security definer set search_path = '' as $$
declare
  v_project public.projects;
  v_version public.contract_versions;
begin
  select * into v_project from public.projects where id = p_project;
  if not found or not (public.is_admin()
    or public.has_project_role(p_project, array['team_leader']::public.project_role[])) then
    raise exception 'Hanya Administrator atau Team Leader proyek ini yang dapat mengubah kontrak dan RAB.'
      using errcode = '42501';
  end if;
  if v_project.status = 'arsip' then
    raise exception 'Proyek diarsipkan hanya dapat dibaca.' using errcode = '55000';
  end if;
  if v_project.status <> 'draf' then
    raise exception 'Kontrak proyek aktif hanya dapat diubah melalui CCO atau addendum.'
      using errcode = '55000';
  end if;
  select v.* into v_version from public.contract_versions v
  where v.project_id = p_project and v.status = 'draf'
  order by v.version_no
  limit 1
  for update;
  if not found then
    raise exception 'Kontrak draf proyek ini tidak ditemukan.' using errcode = '55000';
  end if;
  return v_version;
end;
$$;

-- PR-01: simpan identitas kontrak (boleh belum lengkap selama draf).
-- p_identity: location, fiscal_year, agency, consultant, contractor, document_number,
-- document_date, start_date, end_date, tax_rate, official_value (teks; kosong = null).
create function public.save_contract_identity(
  p_project uuid,
  p_expected_revision integer,
  p_operation_id uuid,
  p_identity jsonb
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_version public.contract_versions;
  v_contract public.contracts;
  v_done integer;
  v_revision integer;
begin
  if p_project is null or p_expected_revision is null or p_operation_id is null
    or jsonb_typeof(p_identity) is distinct from 'object' then
    raise exception 'Data identitas kontrak belum lengkap.' using errcode = '22023';
  end if;
  select (e.changes ->> 'revision')::integer into v_done from public.audit_events e
  where e.operation_id = p_operation_id and e.operation = 'contract.identity';
  if found then
    return v_done;
  end if;

  v_version := public.lock_draft_contract(p_project);
  select * into v_contract from public.contracts where id = v_version.contract_id for update;
  if v_contract.revision <> p_expected_revision then
    raise exception 'Identitas kontrak telah diubah pengguna lain. Muat ulang halaman lalu periksa kembali.'
      using errcode = '40001';
  end if;

  update public.contracts set
    location = nullif(btrim(p_identity ->> 'location'), ''),
    fiscal_year = nullif(btrim(p_identity ->> 'fiscal_year'), '')::smallint,
    agency = nullif(btrim(p_identity ->> 'agency'), ''),
    consultant = nullif(btrim(p_identity ->> 'consultant'), ''),
    contractor = nullif(btrim(p_identity ->> 'contractor'), ''),
    revision = revision + 1
  where id = v_contract.id
  returning revision into v_revision;

  update public.contract_versions set
    document_number = nullif(btrim(p_identity ->> 'document_number'), ''),
    document_date = nullif(btrim(p_identity ->> 'document_date'), '')::date,
    start_date = nullif(btrim(p_identity ->> 'start_date'), '')::date,
    end_date = nullif(btrim(p_identity ->> 'end_date'), '')::date,
    tax_rate = nullif(btrim(p_identity ->> 'tax_rate'), '')::numeric,
    official_value = nullif(btrim(p_identity ->> 'official_value'), '')::numeric
  where id = v_version.id;

  insert into public.audit_events (operation_id, operation, project_id, actor_id, changes)
  values (
    p_operation_id,
    'contract.identity',
    p_project,
    auth.uid(),
    jsonb_build_object('revision', v_revision, 'actor_name', public.profile_name(auth.uid()))
  );
  return v_revision;
end;
$$;

-- PR-02 / IM-02: ganti seluruh RAB versi draf dalam satu transaksi.
-- p_rows: larik pre-order {id, parentId, kind, code, description, unit, volume, unitPrice};
-- angka berupa teks desimal bertitik ("1250.5"). id berupa UUID pekerjaan yang ada
-- dipertahankan (identitas stabil); selain itu dibuat pekerjaan baru.
-- p_source (impor): {file_name, file_sha256, sheet}. Satu kesalahan = seluruhnya batal.
create function public.save_rab(
  p_project uuid,
  p_expected_revision integer,
  p_operation_id uuid,
  p_rows jsonb,
  p_source jsonb default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_version public.contract_versions;
  v_done integer;
  v_revision integer;
  v_row jsonb;
  v_id text;
  v_parent_ref text;
  v_kind text;
  v_code text;
  v_unit text;
  v_wid uuid;
  v_parent uuid;
  v_path text;
  v_volume numeric;
  v_price numeric;
  v_ids jsonb := '{}'::jsonb;
  v_kinds jsonb := '{}'::jsonb;
  v_paths jsonb := '{}'::jsonb;
  v_used jsonb := '{}'::jsonb;
  v_items integer := 0;
  v_groups integer := 0;
  v_number constant text := '^[0-9]{1,14}(\.[0-9]+)?$';
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_project is null or p_expected_revision is null or p_operation_id is null
    or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Data RAB belum lengkap.' using errcode = '22023';
  end if;
  if p_source is not null and jsonb_typeof(p_source) <> 'object' then
    raise exception 'Data sumber impor tidak sah.' using errcode = '22023';
  end if;
  -- Permintaan ulang dengan ID operasi yang sama: kembalikan hasil sebelumnya.
  select (e.changes ->> 'revision')::integer into v_done from public.audit_events e
  where e.operation_id = p_operation_id and e.operation in ('rab.save', 'rab.import');
  if found then
    return v_done;
  end if;

  v_version := public.lock_draft_contract(p_project);
  if v_version.rab_revision <> p_expected_revision then
    raise exception 'RAB telah diubah pengguna lain. Muat ulang halaman lalu periksa kembali.'
      using errcode = '40001';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'RAB maksimal 5.000 baris.' using errcode = '22023';
  end if;

  delete from public.item_versions where contract_version_id = v_version.id;

  for v_n in 0 .. jsonb_array_length(p_rows) - 1 loop
    v_row := p_rows -> v_n;
    if jsonb_typeof(v_row) is distinct from 'object' then
      raise exception 'Baris % tidak sah.', v_n + 1 using errcode = '22023';
    end if;
    v_id := v_row ->> 'id';
    v_parent_ref := v_row ->> 'parentId';
    v_kind := v_row ->> 'kind';
    v_code := btrim(coalesce(v_row ->> 'code', ''));
    if v_id is null or v_ids ? v_id then
      raise exception 'Baris %: identitas baris kosong atau ganda.', v_n + 1 using errcode = '22023';
    end if;
    if v_kind is null or v_kind not in ('kelompok', 'item') then
      raise exception 'Baris %: jenis baris tidak sah.', v_n + 1 using errcode = '22023';
    end if;
    if v_code = '' or length(v_code) > 20 or strpos(v_code, '.') > 0 then
      raise exception 'Baris %: kode kosong, terlalu panjang atau memuat titik.', v_n + 1
        using errcode = '22023';
    end if;

    if v_parent_ref is null then
      v_parent := null;
      v_path := v_code;
    else
      if not v_ids ? v_parent_ref then
        raise exception 'Baris % (%): induk tidak ditemukan.', v_n + 1, v_code using errcode = '22023';
      end if;
      if v_kinds ->> v_parent_ref <> 'kelompok' then
        raise exception 'Baris % (%): pekerjaan tidak dapat memiliki anak.', v_n + 1, v_code
          using errcode = '22023';
      end if;
      v_parent := (v_ids ->> v_parent_ref)::uuid;
      v_path := (v_paths ->> v_parent_ref) || '.' || v_code;
    end if;

    if exists (
      select 1 from public.item_versions iv
      where iv.contract_version_id = v_version.id
        and iv.parent_item_id is not distinct from v_parent
        and iv.code_key = upper(v_code)
    ) then
      raise exception 'Kode ganda %: kode sudah dipakai pada kelompok yang sama.', v_path
        using errcode = '22023';
    end if;
    if length(btrim(coalesce(v_row ->> 'description', ''))) not between 1 and 500 then
      raise exception '%: isi uraian pekerjaan (maksimal 500 karakter).', v_path using errcode = '22023';
    end if;

    v_volume := null;
    v_price := null;
    v_unit := null;
    if v_kind = 'item' then
      v_unit := btrim(coalesce(v_row ->> 'unit', ''));
      if length(v_unit) not between 1 and 30 then
        raise exception '%: satuan kosong atau lebih dari 30 karakter.', v_path using errcode = '22023';
      end if;
      if coalesce(v_row ->> 'volume', '') !~ v_number then
        raise exception '%: volume kosong, negatif atau bukan angka.', v_path using errcode = '22023';
      end if;
      if coalesce(v_row ->> 'unitPrice', '') !~ v_number then
        raise exception '%: harga satuan kosong, negatif atau bukan angka.', v_path using errcode = '22023';
      end if;
      v_volume := (v_row ->> 'volume')::numeric;
      v_price := (v_row ->> 'unitPrice')::numeric;
      if round(v_volume, 6) <> v_volume then
        raise exception '%: volume maksimal 6 desimal.', v_path using errcode = '22023';
      end if;
      if round(v_price, 2) <> v_price then
        raise exception '%: harga satuan maksimal 2 desimal.', v_path using errcode = '22023';
      end if;
      v_items := v_items + 1;
    else
      v_groups := v_groups + 1;
    end if;

    -- Identitas stabil: UUID pekerjaan proyek ini dipakai ulang, selain itu baru.
    v_wid := null;
    if v_id ~ v_uuid then
      select w.id into v_wid from public.work_items w
      where w.id = v_id::uuid and w.project_id = p_project;
    end if;
    if v_wid is null or v_used ? v_wid::text then
      insert into public.work_items (project_id) values (p_project) returning id into v_wid;
    end if;

    insert into public.item_versions (
      contract_version_id, work_item_id, project_id, parent_item_id, kind, position,
      code, description, unit, volume, unit_price
    ) values (
      v_version.id, v_wid, p_project, v_parent, v_kind::public.rab_kind, v_n,
      v_code, btrim(v_row ->> 'description'), v_unit, v_volume, v_price
    );
    v_ids := v_ids || jsonb_build_object(v_id, v_wid);
    v_kinds := v_kinds || jsonb_build_object(v_id, v_kind);
    v_paths := v_paths || jsonb_build_object(v_id, v_path);
    v_used := v_used || jsonb_build_object(v_wid::text, true);
  end loop;

  -- Pekerjaan yang tidak lagi dipakai versi mana pun dibuang (hanya ada versi draf).
  delete from public.work_items w
  where w.project_id = p_project
    and not exists (select 1 from public.item_versions iv where iv.work_item_id = w.id);

  update public.contract_versions set rab_revision = rab_revision + 1
  where id = v_version.id
  returning rab_revision into v_revision;

  insert into public.audit_events (operation_id, operation, project_id, actor_id, changes)
  values (
    p_operation_id,
    case when p_source is null then 'rab.save' else 'rab.import' end,
    p_project,
    auth.uid(),
    jsonb_strip_nulls(jsonb_build_object(
      'revision', v_revision,
      'items', v_items,
      'groups', v_groups,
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

-- Hak baca: Administrator dan tim internal proyek (bukan Owner). Penulisan hanya lewat fungsi.
alter table public.contracts enable row level security;
alter table public.contract_versions enable row level security;
alter table public.work_items enable row level security;
alter table public.item_versions enable row level security;

create policy contracts_select on public.contracts for select to authenticated
  using (public.is_admin() or public.has_project_role(project_id,
    array['team_leader', 'inspector', 'engineer']::public.project_role[]));
create policy contract_versions_select on public.contract_versions for select to authenticated
  using (public.is_admin() or public.has_project_role(project_id,
    array['team_leader', 'inspector', 'engineer']::public.project_role[]));
create policy work_items_select on public.work_items for select to authenticated
  using (public.is_admin() or public.has_project_role(project_id,
    array['team_leader', 'inspector', 'engineer']::public.project_role[]));
create policy item_versions_select on public.item_versions for select to authenticated
  using (public.is_admin() or public.has_project_role(project_id,
    array['team_leader', 'inspector', 'engineer']::public.project_role[]));

revoke all on public.contracts, public.contract_versions, public.work_items, public.item_versions
  from anon, authenticated;
grant select on public.contracts, public.contract_versions, public.work_items, public.item_versions
  to authenticated;

revoke execute on function public.create_project_contract(), public.guard_contract_write(),
  public.lock_draft_contract(uuid),
  public.save_contract_identity(uuid, integer, uuid, jsonb),
  public.save_rab(uuid, integer, uuid, jsonb, jsonb)
  from public, anon;
revoke execute on function public.create_project_contract(), public.guard_contract_write(),
  public.lock_draft_contract(uuid)
  from authenticated;
grant execute on function public.save_contract_identity(uuid, integer, uuid, jsonb),
  public.save_rab(uuid, integer, uuid, jsonb, jsonb)
  to authenticated;
