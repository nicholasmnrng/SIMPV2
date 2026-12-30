-- T06 • Laporan harian dan foto (PRD 05 LH-01–LH-09, PRD 06 LH-10, U02–U04,
-- DATABASE.md daily_reports … photos). Identitas laporan terpisah dari revisi.
-- Semua penulisan lewat fungsi transaksi: revisi dikunci, hak, status dan versi
-- diperiksa di sini. Persetujuan, permintaan revisi dan versi disetujui: T07.

create type public.daily_status as enum
  ('draf', 'menunggu-persetujuan', 'perlu-revisi', 'disetujui');

-- Satu identitas per proyek dan tanggal; nomor = hari ke- masa pelaksanaan.
create table public.daily_reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  contract_version_id uuid not null,
  report_date date not null,
  report_no integer not null check (report_no >= 1),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, report_date),
  unique (id, project_id),
  foreign key (contract_version_id, project_id)
    references public.contract_versions (id, project_id) on delete cascade
);

create table public.daily_revisions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null,
  project_id uuid not null,
  revision_no integer not null default 0 check (revision_no >= 0),
  status public.daily_status not null default 'draf',
  -- Naik setiap rekap disimpan; menolak penulisan usang (40001).
  recap_version integer not null default 0,
  condition text check (condition in ('ada-kegiatan', 'libur', 'tidak-ada-kegiatan', 'dihentikan')),
  condition_reason text not null default '' check (length(condition_reason) <= 1000),
  work_start time,
  work_end time,
  has_material boolean,
  has_issue boolean,
  notes text not null default '' check (length(notes) <= 4000),
  submitted_at timestamptz,
  -- Pelaksana pengiriman dicatat terpisah dari pengesah (K1, T07).
  submitted_by uuid references public.profiles (id) on delete set null,
  submitted_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint revision_submit_stamp check (status = 'draf' or submitted_at is not null),
  unique (report_id, revision_no),
  unique (id, project_id),
  foreign key (report_id, project_id) references public.daily_reports (id, project_id) on delete cascade
);

-- Satu revisi terbuka per laporan (LH-11).
create unique index daily_revisions_one_open on public.daily_revisions (report_id)
  where status <> 'disetujui';

-- Kontribusi milik revisi dan penulis. ID dibuat klien agar kirim ulang tidak menggandakan.
create table public.daily_contributions (
  id uuid primary key,
  revision_id uuid not null,
  project_id uuid not null,
  work_item_id uuid not null,
  author_id uuid references public.profiles (id) on delete set null,
  -- Salinan nama saat mencatat: tetap terbaca setelah penugasan atau akun berakhir.
  author_name text not null,
  location text not null default '' check (length(location) <= 200),
  description text not null default '' check (length(description) <= 2000),
  -- null = tanpa volume (berbeda dengan 0).
  volume numeric(20, 6) check (volume >= 0),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id),
  foreign key (revision_id, project_id) references public.daily_revisions (id, project_id) on delete cascade,
  foreign key (work_item_id, project_id) references public.work_items (id, project_id) on delete cascade
);

-- Baris foto dibuat setelah berkas ada di penyimpanan; path = proyek/kontribusi/foto.jpg.
create table public.daily_photos (
  id uuid primary key,
  contribution_id uuid not null,
  project_id uuid not null,
  path text not null unique,
  name text not null check (length(name) between 1 and 200),
  caption text not null default '' check (length(caption) <= 300),
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (contribution_id, project_id)
    references public.daily_contributions (id, project_id) on delete cascade
);

-- Rekap satu kali per revisi oleh PIC atau Team Leader (LH-10).
create table public.daily_workforce (
  revision_id uuid not null,
  project_id uuid not null,
  role_id text not null check (role_id ~ '^[a-z][a-z-]{1,39}$'),
  headcount integer not null check (headcount between 1 and 9999),
  primary key (revision_id, role_id),
  foreign key (revision_id, project_id) references public.daily_revisions (id, project_id) on delete cascade
);

create table public.daily_weather (
  revision_id uuid not null,
  project_id uuid not null,
  period text not null check (period in ('pagi', 'siang', 'sore', 'malam')),
  condition text not null check (condition in ('baik', 'gerimis', 'hujan')),
  start_time time,
  end_time time,
  primary key (revision_id, period),
  foreign key (revision_id, project_id) references public.daily_revisions (id, project_id) on delete cascade
);

create table public.daily_materials (
  revision_id uuid not null,
  project_id uuid not null,
  position integer not null check (position between 0 and 99),
  name text not null default '' check (length(name) <= 200),
  quantity numeric(20, 6) check (quantity >= 0),
  unit text not null default '' check (length(unit) <= 30),
  status text check (status in ('diterima', 'ditolak')),
  reason text not null default '' check (length(reason) <= 1000),
  primary key (revision_id, position),
  foreign key (revision_id, project_id) references public.daily_revisions (id, project_id) on delete cascade
);

create table public.daily_issues (
  revision_id uuid not null,
  project_id uuid not null,
  position integer not null check (position between 0 and 99),
  problem text not null default '' check (length(problem) <= 2000),
  location text not null default '' check (length(location) <= 200),
  impact text not null default '' check (length(impact) <= 2000),
  solution text not null default '' check (length(solution) <= 2000),
  status text check (status in ('terbuka', 'selesai')),
  primary key (revision_id, position),
  foreign key (revision_id, project_id) references public.daily_revisions (id, project_id) on delete cascade
);

create index daily_revisions_project_status_idx on public.daily_revisions (project_id, status);
create index daily_contributions_revision_idx on public.daily_contributions (revision_id);
create index daily_contributions_item_idx on public.daily_contributions (project_id, work_item_id);
create index daily_photos_contribution_idx on public.daily_photos (contribution_id);

create trigger daily_revisions_updated_at before update on public.daily_revisions
  for each row execute function public.set_updated_at();
create trigger daily_contributions_updated_at before update on public.daily_contributions
  for each row execute function public.set_updated_at();

-- Proyek arsip hanya dapat dibaca, juga untuk peran layanan (AK-02).
create trigger daily_reports_guard before insert or update or delete on public.daily_reports
  for each row execute function public.guard_contract_write();
create trigger daily_revisions_guard before insert or update or delete on public.daily_revisions
  for each row execute function public.guard_contract_write();
create trigger daily_contributions_guard before insert or update or delete on public.daily_contributions
  for each row execute function public.guard_contract_write();
create trigger daily_photos_guard before insert or update or delete on public.daily_photos
  for each row execute function public.guard_contract_write();

-- Penanggung jawab laporan: Team Leader aktif atau PIC yang bertugas hari ini.
-- Hak mengikuti penugasan, sehingga pengganti PIC langsung melanjutkan draf (AK-01).
create function public.is_report_keeper(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.project_members m
    join public.projects p on p.id = m.project_id
    where m.project_id = p_project
      and m.user_id = auth.uid()
      and (m.role = 'team_leader' or m.is_pic)
      and (now() at time zone p.timezone)::date
        between m.active_from and coalesce(m.active_until, 'infinity'::date)
  );
$$;

-- Kunci revisi untuk penulisan: Inspector/Team Leader aktif, proyek aktif, isian terbuka.
create function public.lock_open_revision(p_revision uuid) returns public.daily_revisions
language plpgsql security definer set search_path = '' as $$
declare
  v_rev public.daily_revisions;
begin
  select r.* into v_rev from public.daily_revisions r where r.id = p_revision for update;
  if not found or not public.has_project_role(v_rev.project_id,
    array['team_leader', 'inspector']::public.project_role[]) then
    raise exception 'Hanya Inspector atau Team Leader proyek ini yang mengisi laporan.' using errcode = '42501';
  end if;
  if (select p.status from public.projects p where p.id = v_rev.project_id) <> 'aktif' then
    raise exception 'Laporan hanya dapat diisi pada proyek aktif.' using errcode = '55000';
  end if;
  if v_rev.status not in ('draf', 'perlu-revisi') then
    raise exception 'Laporan sudah dikirim dan isiannya terkunci.' using errcode = '55000';
  end if;
  return v_rev;
end;
$$;

-- LH-01/LH-02 • Buka laporan tanggal ini; dibuat sekali walau dibuka bersamaan (U02).
create function public.open_daily_report(p_project uuid, p_date date) returns uuid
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
  select v.* into v_version from public.contract_versions v
  where v.project_id = p_project and v.status = 'aktif'
  order by v.version_no desc limit 1;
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

-- LH-03/LH-10 • Simpan satu kontribusi. p_expected_version 0 = baru. Inspector
-- hanya mengubah miliknya; PIC/Team Leader boleh memperbaiki dan dicatat di audit.
create function public.save_contribution(
  p_revision uuid,
  p_id uuid,
  p_expected_version integer,
  p_work_item uuid,
  p_location text,
  p_description text,
  p_volume text
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_rev public.daily_revisions;
  v_old public.daily_contributions;
  v_exists boolean;
  v_volume numeric;
begin
  if p_id is null or p_expected_version is null or p_work_item is null then
    raise exception 'Data pekerjaan belum lengkap.' using errcode = '22023';
  end if;
  v_rev := public.lock_open_revision(p_revision);
  if coalesce(p_volume, '') <> '' then
    if p_volume !~ '^[0-9]{1,14}(\.[0-9]{1,6})?$' then
      raise exception 'Volume harus angka tidak negatif dengan maksimal 6 desimal.' using errcode = '22023';
    end if;
    v_volume := p_volume::numeric;
  end if;

  select c.* into v_old from public.daily_contributions c where c.id = p_id;
  v_exists := found;
  if v_exists and v_old.revision_id <> p_revision then
    raise exception 'Pekerjaan ini milik laporan lain.' using errcode = '22023';
  end if;
  if (v_exists and v_old.version <> p_expected_version) or (not v_exists and p_expected_version <> 0) then
    raise exception 'Pekerjaan ini telah diubah pengguna lain. Bandingkan dengan versi terbaru.'
      using errcode = '40001';
  end if;
  if v_exists and v_old.author_id is distinct from auth.uid()
    and not public.is_report_keeper(v_rev.project_id) then
    raise exception 'Inspector hanya mengubah pekerjaan yang dicatatnya sendiri.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.daily_reports r
    join public.item_versions iv on iv.contract_version_id = r.contract_version_id
    where r.id = v_rev.report_id and iv.work_item_id = p_work_item and iv.kind = 'item') then
    raise exception 'Pekerjaan tidak ada di RAB kontrak yang berlaku.' using errcode = '22023';
  end if;

  if not v_exists then
    insert into public.daily_contributions
      (id, revision_id, project_id, work_item_id, author_id, author_name, location, description, volume)
    values (p_id, p_revision, v_rev.project_id, p_work_item, auth.uid(),
      coalesce(public.profile_name(auth.uid()), 'Pengguna'),
      coalesce(p_location, ''), coalesce(p_description, ''), v_volume);
    return 1;
  end if;

  update public.daily_contributions
  set work_item_id = p_work_item, location = coalesce(p_location, ''),
    description = coalesce(p_description, ''), volume = v_volume, version = version + 1
  where id = p_id;
  if v_old.author_id is distinct from auth.uid() then
    insert into public.audit_events (operation_id, operation, project_id, actor_id, changes)
    values (gen_random_uuid(), 'report.contribution_edit', v_rev.project_id, auth.uid(), jsonb_build_object(
      'report_id', v_rev.report_id, 'contribution_id', p_id, 'author_name', v_old.author_name,
      'before', jsonb_build_object('work_item_id', v_old.work_item_id, 'location', v_old.location,
        'description', v_old.description, 'volume', v_old.volume::text),
      'after', jsonb_build_object('work_item_id', p_work_item, 'location', p_location,
        'description', p_description, 'volume', v_volume::text),
      'actor_name', public.profile_name(auth.uid())));
  end if;
  return v_old.version + 1;
end;
$$;

-- Hapus kontribusi beserta baris fotonya; mengembalikan path berkas untuk dibersihkan.
create function public.delete_contribution(p_revision uuid, p_id uuid, p_expected_version integer)
returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  v_rev public.daily_revisions;
  v_old public.daily_contributions;
  v_paths text[];
begin
  v_rev := public.lock_open_revision(p_revision);
  select c.* into v_old from public.daily_contributions c
  where c.id = p_id and c.revision_id = p_revision;
  if not found then
    return '{}'::text[];
  end if;
  if v_old.author_id is distinct from auth.uid() and not public.is_report_keeper(v_rev.project_id) then
    raise exception 'Inspector hanya menghapus pekerjaan yang dicatatnya sendiri.' using errcode = '42501';
  end if;
  if v_old.version is distinct from p_expected_version then
    raise exception 'Pekerjaan ini telah diubah pengguna lain. Bandingkan dengan versi terbaru.'
      using errcode = '40001';
  end if;
  select coalesce(array_agg(f.path), '{}'::text[]) into v_paths
  from public.daily_photos f where f.contribution_id = p_id;
  delete from public.daily_contributions where id = p_id;
  if v_old.author_id is distinct from auth.uid() then
    insert into public.audit_events (operation_id, operation, project_id, actor_id, changes)
    values (gen_random_uuid(), 'report.contribution_delete', v_rev.project_id, auth.uid(), jsonb_build_object(
      'report_id', v_rev.report_id, 'contribution_id', p_id, 'author_name', v_old.author_name,
      'before', jsonb_build_object('work_item_id', v_old.work_item_id, 'location', v_old.location,
        'description', v_old.description, 'volume', v_old.volume::text),
      'actor_name', public.profile_name(auth.uid())));
  end if;
  return v_paths;
end;
$$;

-- LH-05–LH-09 • Simpan rekap (boleh parsial). Hanya PIC atau Team Leader agar
-- cuaca dan tenaga kerja tidak terhitung ganda (LH-10).
create function public.save_daily_recap(p_revision uuid, p_expected_version integer, p_recap jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_rev public.daily_revisions;
begin
  if jsonb_typeof(p_recap) is distinct from 'object'
    or jsonb_typeof(p_recap -> 'workforce') is distinct from 'object'
    or jsonb_typeof(p_recap -> 'weather') is distinct from 'object'
    or jsonb_typeof(p_recap -> 'materials') is distinct from 'array'
    or jsonb_typeof(p_recap -> 'issues') is distinct from 'array' then
    raise exception 'Isian rekap tidak sah.' using errcode = '22023';
  end if;
  v_rev := public.lock_open_revision(p_revision);
  if not public.is_report_keeper(v_rev.project_id) then
    raise exception 'Rekap laporan diisi PIC atau Team Leader.' using errcode = '42501';
  end if;
  if v_rev.recap_version is distinct from p_expected_version then
    raise exception 'Rekap laporan telah diubah pengguna lain. Bandingkan dengan versi terbaru.'
      using errcode = '40001';
  end if;

  update public.daily_revisions set
    recap_version = recap_version + 1,
    condition = nullif(p_recap ->> 'condition', ''),
    condition_reason = coalesce(p_recap ->> 'condition_reason', ''),
    work_start = nullif(p_recap ->> 'work_start', '')::time,
    work_end = nullif(p_recap ->> 'work_end', '')::time,
    has_material = (p_recap ->> 'has_material')::boolean,
    has_issue = (p_recap ->> 'has_issue')::boolean,
    notes = coalesce(p_recap ->> 'notes', '')
  where id = p_revision;

  delete from public.daily_workforce where revision_id = p_revision;
  insert into public.daily_workforce (revision_id, project_id, role_id, headcount)
  select p_revision, v_rev.project_id, w.key, w.value::integer
  from jsonb_each_text(p_recap -> 'workforce') w where w.value::integer <> 0;

  delete from public.daily_weather where revision_id = p_revision;
  insert into public.daily_weather (revision_id, project_id, period, condition, start_time, end_time)
  select p_revision, v_rev.project_id, w.key, w.value ->> 'condition',
    nullif(w.value ->> 'start', '')::time, nullif(w.value ->> 'end', '')::time
  from jsonb_each(p_recap -> 'weather') w where coalesce(w.value ->> 'condition', '') <> '';

  delete from public.daily_materials where revision_id = p_revision;
  insert into public.daily_materials (revision_id, project_id, position, name, quantity, unit, status, reason)
  select p_revision, v_rev.project_id, m.n - 1, coalesce(m.v ->> 'name', ''),
    nullif(m.v ->> 'quantity', '')::numeric, coalesce(m.v ->> 'unit', ''),
    nullif(m.v ->> 'status', ''), coalesce(m.v ->> 'reason', '')
  from jsonb_array_elements(p_recap -> 'materials') with ordinality m (v, n);

  delete from public.daily_issues where revision_id = p_revision;
  insert into public.daily_issues (revision_id, project_id, position, problem, location, impact, solution, status)
  select p_revision, v_rev.project_id, i.n - 1, coalesce(i.v ->> 'problem', ''),
    coalesce(i.v ->> 'location', ''), coalesce(i.v ->> 'impact', ''),
    coalesce(i.v ->> 'solution', ''), nullif(i.v ->> 'status', '')
  from jsonb_array_elements(p_recap -> 'issues') with ordinality i (v, n);
  return v_rev.recap_version + 1;
end;
$$;

-- LH-04 • Catat foto yang berkasnya sudah tersimpan. Diulang dengan ID sama = satu foto.
create function public.add_report_photo(p_id uuid, p_contribution uuid, p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_con public.daily_contributions;
  v_path text;
begin
  select c.* into v_con from public.daily_contributions c where c.id = p_contribution;
  if not found then
    raise exception 'Pekerjaan untuk foto ini sudah dihapus.' using errcode = '22023';
  end if;
  perform public.lock_open_revision(v_con.revision_id);
  if v_con.author_id is distinct from auth.uid() and not public.is_report_keeper(v_con.project_id) then
    raise exception 'Inspector hanya menambah foto pada pekerjaannya sendiri.' using errcode = '42501';
  end if;
  v_path := format('%s/%s/%s.jpg', v_con.project_id, p_contribution, p_id);
  if not exists (select 1 from storage.objects o where o.bucket_id = 'laporan-foto' and o.name = v_path) then
    raise exception 'Berkas foto belum tersimpan. Coba lagi.' using errcode = '22023';
  end if;
  insert into public.daily_photos (id, contribution_id, project_id, path, name, uploaded_by)
  values (p_id, p_contribution, v_con.project_id, v_path,
    coalesce(nullif(left(btrim(p_name), 200), ''), 'foto.jpg'), auth.uid())
  on conflict (id) do nothing;
  return v_path;
end;
$$;

-- Ubah keterangan (p_caption) atau hapus foto (p_caption null). Mengembalikan path.
create function public.edit_report_photo(p_id uuid, p_caption text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_photo public.daily_photos;
  v_con public.daily_contributions;
begin
  select f.* into v_photo from public.daily_photos f where f.id = p_id;
  if not found then
    return null;
  end if;
  select c.* into v_con from public.daily_contributions c where c.id = v_photo.contribution_id;
  perform public.lock_open_revision(v_con.revision_id);
  if v_con.author_id is distinct from auth.uid() and not public.is_report_keeper(v_con.project_id) then
    raise exception 'Inspector hanya mengubah foto pada pekerjaannya sendiri.' using errcode = '42501';
  end if;
  if p_caption is null then
    delete from public.daily_photos where id = p_id;
  else
    update public.daily_photos set caption = p_caption where id = p_id;
  end if;
  return v_photo.path;
end;
$$;

-- Realisasi harian terkirim per pekerjaan di luar tanggal ini: "before" = sampai
-- kemarin, "other" = semua tanggal lain. Hanya revisi terkirim terakhir tiap
-- laporan yang dihitung, sehingga revisi tidak menggandakan volume.
create function public.sent_item_totals(p_project uuid, p_date date)
returns table (work_item_id uuid, before numeric, other numeric)
language sql stable security definer set search_path = '' as $$
  with latest as (
    select distinct on (r.id) v.id, r.report_date
    from public.daily_reports r
    join public.daily_revisions v on v.report_id = r.id and v.status <> 'draf'
    where r.project_id = p_project and r.report_date <> p_date
    order by r.id, v.revision_no desc
  )
  select c.work_item_id,
    coalesce(sum(c.volume) filter (where l.report_date < p_date), 0),
    coalesce(sum(c.volume), 0)
  from latest l
  join public.daily_contributions c on c.revision_id = l.id
  group by c.work_item_id;
$$;

create function public.get_item_totals(p_project uuid, p_date date)
returns table (work_item_id uuid, before text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_admin() or public.has_project_role(p_project,
    array['team_leader', 'inspector', 'engineer']::public.project_role[])) then
    raise exception 'Data laporan hanya untuk tim internal proyek.' using errcode = '42501';
  end if;
  return query select t.work_item_id, t.before::text from public.sent_item_totals(p_project, p_date) t;
end;
$$;

-- Kelengkapan sebelum dikirim (LH-03–LH-09). Kosong = boleh dikirim. Sama
-- dengan validateReport di formulir; pemeriksaan di sini yang menentukan.
create function public.daily_report_issues(p_revision uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  v_rev public.daily_revisions;
  v_report public.daily_reports;
  v_issues text[] := '{}'::text[];
  v_list text;
begin
  select v.* into v_rev from public.daily_revisions v where v.id = p_revision;
  select r.* into v_report from public.daily_reports r where r.id = v_rev.report_id;

  if v_rev.condition is null then
    v_issues := array_append(v_issues, 'Pilih kondisi kegiatan hari ini.'::text);
  elsif v_rev.condition <> 'ada-kegiatan' then
    if btrim(v_rev.condition_reason) = '' then
      v_issues := array_append(v_issues, 'Tulis alasan hari tanpa kegiatan.'::text);
    end if;
    -- LH-09: hari nihil tidak boleh menyimpan realisasi.
    if exists (select 1 from public.daily_contributions c where c.revision_id = p_revision) then
      v_issues := array_append(v_issues,
        'Masih ada pekerjaan tercatat. Hapus pekerjaan atau pilih Ada kegiatan.'::text);
    end if;
  else
    if not exists (select 1 from public.daily_contributions c where c.revision_id = p_revision) then
      v_issues := array_append(v_issues, 'Tambahkan minimal satu pekerjaan.'::text);
    end if;
    select string_agg(distinct ip.path, ', ') into v_list
    from public.daily_contributions c
    join public.contract_item_paths(v_report.contract_version_id) ip on ip.work_item_id = c.work_item_id
    where c.revision_id = p_revision and btrim(c.location) = '';
    if v_list is not null then
      v_issues := array_append(v_issues, format('%s: isi lokasi atau STA.', v_list));
    end if;
    select string_agg(distinct ip.path, ', ') into v_list
    from public.daily_contributions c
    join public.contract_item_paths(v_report.contract_version_id) ip on ip.work_item_id = c.work_item_id
    where c.revision_id = p_revision and coalesce(c.volume, 0) = 0 and btrim(c.description) = '';
    if v_list is not null then
      v_issues := array_append(v_issues, format('%s: isi volume atau uraian kegiatan.', v_list));
    end if;
    select string_agg(distinct ip.path, ', ') into v_list
    from public.daily_contributions c
    join public.contract_item_paths(v_report.contract_version_id) ip on ip.work_item_id = c.work_item_id
    where c.revision_id = p_revision and c.volume > 0
      and not exists (select 1 from public.daily_photos f where f.contribution_id = c.id);
    if v_list is not null then
      v_issues := array_append(v_issues, format('%s: tambahkan minimal satu foto.', v_list));
    end if;
    select string_agg(s.path, ', ' order by s.path) into v_list
    from (
      select ip.path
      from public.daily_contributions c
      join public.contract_item_paths(v_report.contract_version_id) ip on ip.work_item_id = c.work_item_id
      join public.item_versions iv
        on iv.contract_version_id = v_report.contract_version_id and iv.work_item_id = c.work_item_id
      left join public.sent_item_totals(v_report.project_id, v_report.report_date) t
        on t.work_item_id = c.work_item_id
      where c.revision_id = p_revision
      group by ip.path, iv.volume, t.other
      having sum(c.volume) + coalesce(t.other, 0) > iv.volume
    ) s;
    if v_list is not null then
      v_issues := array_append(v_issues, format('%s: volume melebihi sisa kontrak.', v_list));
    end if;
    if not exists (select 1 from public.daily_workforce w where w.revision_id = p_revision) then
      v_issues := array_append(v_issues, 'Isi jumlah tenaga kerja.'::text);
    end if;
    if v_rev.work_start is null or v_rev.work_end is null then
      v_issues := array_append(v_issues, 'Isi jam mulai dan selesai kerja.'::text);
    elsif v_rev.work_end <= v_rev.work_start then
      v_issues := array_append(v_issues, 'Jam selesai harus sesudah jam mulai.'::text);
    end if;
  end if;

  if (select count(*) from public.daily_weather w
      where w.revision_id = p_revision and w.period <> 'malam') < 3 then
    v_issues := array_append(v_issues, 'Pilih cuaca pagi, siang dan sore.'::text);
  end if;
  if exists (select 1 from public.daily_weather w
             where w.revision_id = p_revision and w.end_time <= w.start_time) then
    v_issues := array_append(v_issues, 'Jam selesai hujan harus sesudah jam mulai.'::text);
  end if;

  if v_rev.has_material is null then
    v_issues := array_append(v_issues, 'Jawab apakah ada material atau alat datang.'::text);
  elsif v_rev.has_material and (
    not exists (select 1 from public.daily_materials m where m.revision_id = p_revision)
    or exists (select 1 from public.daily_materials m where m.revision_id = p_revision
      and (btrim(m.name) = '' or coalesce(m.quantity, 0) = 0 or btrim(m.unit) = '' or m.status is null
        or (m.status = 'ditolak' and btrim(m.reason) = '')))) then
    v_issues := array_append(v_issues, 'Lengkapi data material atau alat.'::text);
  end if;
  if v_rev.has_issue is null then
    v_issues := array_append(v_issues, 'Jawab apakah ada masalah di lapangan.'::text);
  elsif v_rev.has_issue and (
    not exists (select 1 from public.daily_issues i where i.revision_id = p_revision)
    or exists (select 1 from public.daily_issues i where i.revision_id = p_revision
      and (btrim(i.problem) = '' or btrim(i.location) = '' or i.status is null))) then
    v_issues := array_append(v_issues, 'Lengkapi data masalah lapangan.'::text);
  end if;
  return v_issues;
end;
$$;

-- Kirim laporan. p_seen = { "<kontribusi>": versi } yang dilihat pengirim: bila
-- Inspector lain menambah atau mengubah entri sesudahnya, pengiriman ditahan
-- sampai diperiksa (LH-10). Diulang dengan ID operasi sama = satu pengiriman.
create function public.submit_daily_report(
  p_revision uuid,
  p_expected_recap integer,
  p_seen jsonb,
  p_operation_id uuid
) returns public.daily_status
language plpgsql security definer set search_path = '' as $$
declare
  v_rev public.daily_revisions;
  v_project uuid;
  v_issues text[];
begin
  if p_operation_id is null or jsonb_typeof(p_seen) is distinct from 'object' then
    raise exception 'Data pengiriman belum lengkap.' using errcode = '22023';
  end if;
  -- Pengiriman satu proyek berurutan agar sisa volume dihitung dari data yang sudah pasti.
  select r.project_id into v_project from public.daily_revisions r where r.id = p_revision;
  perform pg_advisory_xact_lock(hashtextextended('simp.report.' || coalesce(v_project::text, ''), 0));
  if exists (select 1 from public.audit_events e
             where e.operation_id = p_operation_id and e.operation = 'report.submit'
               and e.actor_id = auth.uid() and e.changes ->> 'revision_id' = p_revision::text) then
    return (select r.status from public.daily_revisions r where r.id = p_revision);
  end if;
  v_rev := public.lock_open_revision(p_revision);
  if not public.is_report_keeper(v_rev.project_id) then
    raise exception 'Laporan dikirim oleh PIC atau Team Leader.' using errcode = '42501';
  end if;
  if v_rev.recap_version is distinct from p_expected_recap
    or p_seen <> (select coalesce(jsonb_object_agg(c.id::text, c.version), '{}'::jsonb)
                  from public.daily_contributions c where c.revision_id = p_revision) then
    raise exception 'Isi laporan berubah sejak Anda memeriksanya. Periksa data terbaru lalu kirim lagi.'
      using errcode = '40001';
  end if;
  v_issues := public.daily_report_issues(p_revision);
  if cardinality(v_issues) > 0 then
    raise exception 'Laporan belum dapat dikirim: %', array_to_string(v_issues, ' ') using errcode = '22023';
  end if;

  update public.daily_revisions set status = 'menunggu-persetujuan', submitted_at = now(),
    submitted_by = auth.uid(), submitted_name = public.profile_name(auth.uid())
  where id = p_revision;
  insert into public.audit_events (operation_id, operation, project_id, actor_id, changes)
  values (p_operation_id, 'report.submit', v_rev.project_id, auth.uid(), jsonb_build_object(
    'report_id', v_rev.report_id, 'revision_id', p_revision, 'revision_no', v_rev.revision_no,
    'contributions', p_seen, 'actor_name', public.profile_name(auth.uid())));
  return 'menunggu-persetujuan';
end;
$$;

-- Hak baca: Administrator dan tim internal. Owner tidak melihat draf (PRD 03);
-- keluaran yang disetujui untuk Owner menyusul setelah T07.
do $$
declare
  t text;
begin
  foreach t in array array['daily_reports', 'daily_revisions', 'daily_contributions', 'daily_photos',
    'daily_workforce', 'daily_weather', 'daily_materials', 'daily_issues'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (
      public.is_admin() or public.has_project_role(project_id,
        array[''team_leader'', ''inspector'', ''engineer'']::public.project_role[]))', t || '_select', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end;
$$;

-- Bucket privat: hanya JPEG hasil kompresi klien, maks. 4 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('laporan-foto', 'laporan-foto', false, 4194304, array['image/jpeg']);

-- Hak berkas foto dari path proyek/kontribusi/foto.jpg. Aksi: read, add, delete.
create function public.can_use_report_photo(p_path text, p_action text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_part text[];
begin
  v_part := regexp_match(p_path,
    '^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$');
  if v_part is null then
    return false;
  end if;
  if p_action = 'read' then
    return public.is_admin() or public.has_project_role(v_part[1]::uuid,
      array['team_leader', 'inspector', 'engineer']::public.project_role[]);
  end if;
  if not public.has_project_role(v_part[1]::uuid,
      array['team_leader', 'inspector']::public.project_role[])
    or not exists (select 1 from public.projects p where p.id = v_part[1]::uuid and p.status = 'aktif') then
    return false;
  end if;
  if p_action = 'delete' then
    -- Berkas yang masih tercatat sebagai bukti tidak dapat dihapus langsung.
    return not exists (select 1 from public.daily_photos f where f.path = p_path);
  end if;
  return p_action = 'add' and exists (
    select 1 from public.daily_contributions c
    join public.daily_revisions r on r.id = c.revision_id
    where c.id = v_part[2]::uuid and c.project_id = v_part[1]::uuid
      and r.status in ('draf', 'perlu-revisi')
      and (c.author_id = auth.uid() or public.is_report_keeper(c.project_id)));
end;
$$;

create policy laporan_foto_select on storage.objects for select to authenticated
  using (bucket_id = 'laporan-foto' and public.can_use_report_photo(name, 'read'));
create policy laporan_foto_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'laporan-foto' and public.can_use_report_photo(name, 'add'));
create policy laporan_foto_delete on storage.objects for delete to authenticated
  using (bucket_id = 'laporan-foto' and public.can_use_report_photo(name, 'delete'));

revoke execute on function public.is_report_keeper(uuid), public.lock_open_revision(uuid),
  public.open_daily_report(uuid, date),
  public.save_contribution(uuid, uuid, integer, uuid, text, text, text),
  public.delete_contribution(uuid, uuid, integer), public.save_daily_recap(uuid, integer, jsonb),
  public.add_report_photo(uuid, uuid, text), public.edit_report_photo(uuid, text),
  public.sent_item_totals(uuid, date), public.get_item_totals(uuid, date),
  public.daily_report_issues(uuid), public.submit_daily_report(uuid, integer, jsonb, uuid),
  public.can_use_report_photo(text, text)
  from public, anon;
revoke execute on function public.lock_open_revision(uuid), public.sent_item_totals(uuid, date),
  public.daily_report_issues(uuid)
  from authenticated;
grant execute on function public.is_report_keeper(uuid), public.open_daily_report(uuid, date),
  public.save_contribution(uuid, uuid, integer, uuid, text, text, text),
  public.delete_contribution(uuid, uuid, integer), public.save_daily_recap(uuid, integer, jsonb),
  public.add_report_photo(uuid, uuid, text), public.edit_report_photo(uuid, text),
  public.get_item_totals(uuid, date), public.submit_daily_report(uuid, integer, jsonb, uuid),
  public.can_use_report_photo(text, text)
  to authenticated;
