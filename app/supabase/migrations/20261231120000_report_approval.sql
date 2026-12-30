-- T07 • Persetujuan dan revisi laporan harian (PRD 06, LH-11, U05, K1) serta
-- lokasi foto sebagai bukti. Permintaan revisi dan revisi resmi selalu membuat
-- nomor revisi baru; isi yang pernah dikirim atau disetujui tidak berubah.

-- ---- Lokasi foto ----
-- 'foto' = koordinat dari berkas foto; 'perangkat' = lokasi HP saat memotret.
-- Kosong = tidak tersedia, dan ditampilkan apa adanya.
alter table public.daily_photos
  add column latitude numeric(9, 6) check (latitude between -90 and 90),
  add column longitude numeric(9, 6) check (longitude between -180 and 180),
  add column accuracy_m numeric(8, 1) check (accuracy_m >= 0),
  add column location_source text check (location_source in ('foto', 'perangkat')),
  add constraint photo_location_complete check (
    (location_source is null) = (latitude is null)
    and (location_source is null) = (longitude is null)
    and (location_source is not null or accuracy_m is null));

-- Salinan pada revisi baru memakai berkas yang sama.
alter table public.daily_photos drop constraint daily_photos_path_key;
alter table public.daily_photos add unique (contribution_id, path);
create index daily_photos_path_idx on public.daily_photos (path);

drop function public.add_report_photo(uuid, uuid, text);
create function public.add_report_photo(
  p_id uuid,
  p_contribution uuid,
  p_name text,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_accuracy double precision default null,
  p_location_source text default null
) returns text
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
  if (p_location_source is null and num_nonnulls(p_latitude, p_longitude, p_accuracy) > 0)
    or (p_location_source is not null and not coalesce(p_location_source in ('foto', 'perangkat')
      and p_latitude between -90 and 90 and p_longitude between -180 and 180
      and coalesce(p_accuracy, 0) between 0 and 9999999, false)) then
    raise exception 'Lokasi foto tidak sah.' using errcode = '22023';
  end if;
  v_path := format('%s/%s/%s.jpg', v_con.project_id, p_contribution, p_id);
  if not exists (select 1 from storage.objects o where o.bucket_id = 'laporan-foto' and o.name = v_path) then
    raise exception 'Berkas foto belum tersimpan. Coba lagi.' using errcode = '22023';
  end if;
  insert into public.daily_photos (id, contribution_id, project_id, path, name, uploaded_by,
    latitude, longitude, accuracy_m, location_source)
  values (p_id, p_contribution, v_con.project_id, v_path,
    coalesce(nullif(left(btrim(p_name), 200), ''), 'foto.jpg'), auth.uid(),
    p_latitude, p_longitude, p_accuracy, p_location_source)
  on conflict (id) do nothing;
  return v_path;
end;
$$;

-- ---- Keputusan dan versi ----
alter table public.daily_revisions
  add unique (id, report_id),
  -- Permintaan Team Leader yang melahirkan revisi ini.
  add column revision_reason text check (length(btrim(revision_reason)) between 3 and 500),
  add column decided_at timestamptz,
  add column decided_by uuid references public.profiles (id) on delete set null,
  add column decided_name text,
  -- K1 • Terisi hanya bila pengesah juga pelaksana laporan.
  add column self_approval_reason text check (length(btrim(self_approval_reason)) between 3 and 500),
  -- Ditutup tanpa menjadi versi resmi; isinya tetap dapat dibuka.
  add column closed_as text check (closed_as in ('dikembalikan', 'dibatalkan')),
  add column closed_reason text,
  drop constraint revision_submit_stamp,
  add constraint revision_submit_stamp check (
    status in ('draf', 'perlu-revisi') or submitted_at is not null),
  add constraint revision_decision check (
    status <> 'disetujui' or (decided_at is not null and closed_as is null)),
  add constraint revision_closed check ((closed_as is null) = (closed_reason is null)),
  add constraint revision_origin check (revision_no = 0 or revision_reason is not null);

drop index public.daily_revisions_one_open;
create unique index daily_revisions_one_open on public.daily_revisions (report_id)
  where status <> 'disetujui' and closed_as is null;

-- Versi yang berlaku harus anak dari laporan yang sama (DATABASE.md).
alter table public.daily_reports
  add column approved_revision_id uuid,
  add constraint daily_reports_approved_fkey foreign key (approved_revision_id, id)
    references public.daily_revisions (id, report_id);

-- Catatan pemeriksaan Engineer: opsional dan tidak menentukan keputusan.
create table public.daily_notes (
  id uuid primary key,
  revision_id uuid not null,
  project_id uuid not null,
  author_id uuid references public.profiles (id) on delete set null,
  author_name text not null,
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  foreign key (revision_id, project_id)
    references public.daily_revisions (id, project_id) on delete cascade
);
create index daily_notes_revision_idx on public.daily_notes (revision_id);
create trigger daily_notes_guard before insert or update or delete on public.daily_notes
  for each row execute function public.guard_contract_write();
alter table public.daily_notes enable row level security;
create policy daily_notes_select on public.daily_notes for select to authenticated using (
  public.is_admin() or public.has_project_role(project_id,
    array['team_leader', 'inspector', 'engineer']::public.project_role[]));
revoke all on public.daily_notes from anon, authenticated;
grant select on public.daily_notes to authenticated;

create or replace function public.lock_open_revision(p_revision uuid) returns public.daily_revisions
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
  if v_rev.closed_as is not null then
    raise exception 'Versi laporan ini sudah ditutup. Muat ulang halaman.' using errcode = '55000';
  end if;
  if v_rev.status not in ('draf', 'perlu-revisi') then
    raise exception 'Laporan sudah dikirim dan isiannya terkunci.' using errcode = '55000';
  end if;
  return v_rev;
end;
$$;

-- LH-11 • Yang dihitung: versi disetujui; bila belum ada, versi terkirim yang
-- masih berjalan. Satu versi per laporan, sehingga revisi tidak menggandakan.
create or replace function public.sent_item_totals(p_project uuid, p_date date)
returns table (work_item_id uuid, before numeric, other numeric)
language sql stable security definer set search_path = '' as $$
  with counted as (
    select r.report_date, coalesce(r.approved_revision_id, (
      select v.id from public.daily_revisions v
      where v.report_id = r.id and v.closed_as is null and v.status <> 'draf')) as revision_id
    from public.daily_reports r
    where r.project_id = p_project and r.report_date <> p_date
  )
  select c.work_item_id,
    coalesce(sum(c.volume) filter (where l.report_date < p_date), 0),
    coalesce(sum(c.volume), 0)
  from counted l
  join public.daily_contributions c on c.revision_id = l.revision_id
  group by c.work_item_id;
$$;

create or replace function public.can_use_report_photo(p_path text, p_action text) returns boolean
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
    -- Berkas yang masih tercatat pada versi mana pun tidak dapat dihapus langsung.
    return not exists (select 1 from public.daily_photos f where f.path = p_path);
  end if;
  return p_action = 'add' and exists (
    select 1 from public.daily_contributions c
    join public.daily_revisions r on r.id = c.revision_id
    where c.id = v_part[2]::uuid and c.project_id = v_part[1]::uuid
      and r.status in ('draf', 'perlu-revisi') and r.closed_as is null
      and (c.author_id = auth.uid() or public.is_report_keeper(c.project_id)));
end;
$$;

-- Hak dan antrean keputusan: Team Leader aktif, proyek aktif, satu per satu
-- dalam proyek (kunci yang sama dengan pengiriman).
create function public.begin_report_decision(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_project is null or not public.has_project_role(p_project,
    array['team_leader']::public.project_role[]) then
    raise exception 'Keputusan laporan hanya oleh Team Leader proyek ini.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('simp.report.' || p_project::text, 0));
  if (select p.status from public.projects p where p.id = p_project) <> 'aktif' then
    raise exception 'Laporan hanya dapat diputuskan pada proyek aktif.' using errcode = '55000';
  end if;
end;
$$;

create function public.require_reason(p_reason text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if length(btrim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'Tulis alasan 3 sampai 500 karakter.' using errcode = '22023';
  end if;
  return btrim(p_reason);
end;
$$;

-- true = operasi ini sudah pernah berhasil (respons hilang lalu dikirim ulang).
create function public.report_operation_done(p_operation_id uuid, p_operation text, p_key text, p_id uuid)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_operation_id is null then
    raise exception 'Data keputusan belum lengkap.' using errcode = '22023';
  end if;
  return exists (select 1 from public.audit_events e
    where e.operation_id = p_operation_id and e.operation = p_operation
      and e.actor_id = auth.uid() and e.changes ->> p_key = p_id::text);
end;
$$;

-- Salin isi revisi menjadi revisi terbuka berikutnya. Penulis, waktu, foto dan
-- lokasi foto dipertahankan; ID baris baru agar versi lama tidak tersentuh.
create function public.copy_daily_revision(p_from uuid, p_status public.daily_status, p_reason text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_new uuid;
  v_con public.daily_contributions;
  v_con_id uuid;
begin
  insert into public.daily_revisions (report_id, project_id, revision_no, status, revision_reason,
    condition, condition_reason, work_start, work_end, has_material, has_issue, notes)
  select r.report_id, r.project_id,
    (select max(x.revision_no) + 1 from public.daily_revisions x where x.report_id = r.report_id),
    p_status, p_reason, r.condition, r.condition_reason, r.work_start, r.work_end,
    r.has_material, r.has_issue, r.notes
  from public.daily_revisions r where r.id = p_from
  returning id into v_new;

  for v_con in select c.* from public.daily_contributions c where c.revision_id = p_from loop
    v_con_id := gen_random_uuid();
    insert into public.daily_contributions (id, revision_id, project_id, work_item_id, author_id,
      author_name, location, description, volume, created_at)
    values (v_con_id, v_new, v_con.project_id, v_con.work_item_id, v_con.author_id,
      v_con.author_name, v_con.location, v_con.description, v_con.volume, v_con.created_at);
    insert into public.daily_photos (id, contribution_id, project_id, path, name, caption,
      uploaded_by, created_at, latitude, longitude, accuracy_m, location_source)
    select gen_random_uuid(), v_con_id, f.project_id, f.path, f.name, f.caption,
      f.uploaded_by, f.created_at, f.latitude, f.longitude, f.accuracy_m, f.location_source
    from public.daily_photos f where f.contribution_id = v_con.id;
  end loop;

  insert into public.daily_workforce (revision_id, project_id, role_id, headcount)
  select v_new, t.project_id, t.role_id, t.headcount
  from public.daily_workforce t where t.revision_id = p_from;
  insert into public.daily_weather (revision_id, project_id, period, condition, start_time, end_time)
  select v_new, t.project_id, t.period, t.condition, t.start_time, t.end_time
  from public.daily_weather t where t.revision_id = p_from;
  insert into public.daily_materials (revision_id, project_id, position, name, quantity, unit, status, reason)
  select v_new, t.project_id, t.position, t.name, t.quantity, t.unit, t.status, t.reason
  from public.daily_materials t where t.revision_id = p_from;
  insert into public.daily_issues (revision_id, project_id, position, problem, location, impact, solution, status)
  select v_new, t.project_id, t.position, t.problem, t.location, t.impact, t.solution, t.status
  from public.daily_issues t where t.revision_id = p_from;
  return v_new;
end;
$$;

-- Setujui: revisi menjadi versi berlaku menggantikan versi sebelumnya. K1:
-- pengirim atau pencatat pekerjaan yang mengesahkan sendiri wajib beralasan.
create function public.approve_daily_report(p_revision uuid, p_self_reason text, p_operation_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rev public.daily_revisions;
  v_own boolean;
  v_reason text;
  v_issues text[];
begin
  perform public.begin_report_decision(
    (select r.project_id from public.daily_revisions r where r.id = p_revision));
  if public.report_operation_done(p_operation_id, 'report.approve', 'revision_id', p_revision) then
    return;
  end if;
  select r.* into v_rev from public.daily_revisions r where r.id = p_revision for update;
  if v_rev.status <> 'menunggu-persetujuan' or v_rev.closed_as is not null then
    raise exception 'Laporan ini sudah diputuskan atau dibuka lagi. Muat ulang halaman.' using errcode = '40001';
  end if;
  v_own := v_rev.submitted_by is not distinct from auth.uid() or exists (
    select 1 from public.daily_contributions c
    where c.revision_id = p_revision and c.author_id = auth.uid());
  if v_own then
    if btrim(coalesce(p_self_reason, '')) = '' then
      raise exception 'Anda ikut mengisi atau mengirim laporan ini. Tulis alasan pengesahan sendiri.'
        using errcode = '22023';
    end if;
    v_reason := public.require_reason(p_self_reason);
  end if;
  -- Sisa kontrak dapat berubah sejak dikirim, misalnya karena revisi tanggal lain.
  v_issues := public.daily_report_issues(p_revision);
  if cardinality(v_issues) > 0 then
    raise exception 'Laporan belum dapat disetujui: %', array_to_string(v_issues, ' ') using errcode = '22023';
  end if;

  update public.daily_revisions set status = 'disetujui', decided_at = now(), decided_by = auth.uid(),
    decided_name = public.profile_name(auth.uid()), self_approval_reason = v_reason
  where id = p_revision;
  update public.daily_reports set approved_revision_id = p_revision where id = v_rev.report_id;
  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (p_operation_id, 'report.approve', v_rev.project_id, auth.uid(), v_reason, jsonb_build_object(
    'report_id', v_rev.report_id, 'revision_id', p_revision, 'revision_no', v_rev.revision_no,
    'submitted_by', v_rev.submitted_by, 'submitted_name', v_rev.submitted_name,
    'self_approval', v_own, 'actor_name', public.profile_name(auth.uid())));
end;
$$;

-- Minta Revisi: versi terkirim ditutup dan tetap dapat dibuka (U05); salinannya
-- kembali ke PIC. Mengembalikan ID revisi baru.
create function public.request_daily_revision(p_revision uuid, p_reason text, p_operation_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_rev public.daily_revisions;
  v_reason text;
  v_new uuid;
begin
  perform public.begin_report_decision(
    (select r.project_id from public.daily_revisions r where r.id = p_revision));
  select r.* into v_rev from public.daily_revisions r where r.id = p_revision for update;
  if public.report_operation_done(p_operation_id, 'report.revision_request', 'revision_id', p_revision) then
    return (select r.id from public.daily_revisions r
            where r.report_id = v_rev.report_id and r.revision_no = v_rev.revision_no + 1);
  end if;
  if v_rev.status <> 'menunggu-persetujuan' or v_rev.closed_as is not null then
    raise exception 'Laporan ini sudah diputuskan atau dibuka lagi. Muat ulang halaman.' using errcode = '40001';
  end if;
  v_reason := public.require_reason(p_reason);
  update public.daily_revisions set status = 'perlu-revisi', closed_as = 'dikembalikan',
    closed_reason = v_reason, decided_at = now(), decided_by = auth.uid(),
    decided_name = public.profile_name(auth.uid())
  where id = p_revision;
  v_new := public.copy_daily_revision(p_revision, 'perlu-revisi', v_reason);
  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (p_operation_id, 'report.revision_request', v_rev.project_id, auth.uid(), v_reason, jsonb_build_object(
    'report_id', v_rev.report_id, 'revision_id', p_revision, 'revision_no', v_rev.revision_no,
    'new_revision_id', v_new, 'actor_name', public.profile_name(auth.uid())));
  return v_new;
end;
$$;

-- LH-11 • Koreksi setelah disetujui: revisi baru, versi berlaku tidak berubah.
create function public.open_daily_revision(p_report uuid, p_reason text, p_operation_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_report public.daily_reports;
  v_reason text;
  v_new uuid;
begin
  perform public.begin_report_decision(
    (select r.project_id from public.daily_reports r where r.id = p_report));
  if public.report_operation_done(p_operation_id, 'report.revision_open', 'report_id', p_report) then
    return (select (e.changes ->> 'revision_id')::uuid from public.audit_events e
            where e.operation_id = p_operation_id);
  end if;
  select r.* into v_report from public.daily_reports r where r.id = p_report for update;
  if v_report.approved_revision_id is null then
    raise exception 'Revisi resmi hanya untuk laporan yang sudah disetujui.' using errcode = '55000';
  end if;
  if exists (select 1 from public.daily_revisions r
             where r.report_id = p_report and r.status <> 'disetujui' and r.closed_as is null) then
    raise exception 'Laporan ini masih memiliki revisi terbuka. Muat ulang halaman.' using errcode = '40001';
  end if;
  v_reason := public.require_reason(p_reason);
  v_new := public.copy_daily_revision(v_report.approved_revision_id, 'draf', v_reason);
  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (p_operation_id, 'report.revision_open', v_report.project_id, auth.uid(), v_reason, jsonb_build_object(
    'report_id', p_report, 'revision_id', v_new,
    'from_revision_id', v_report.approved_revision_id, 'actor_name', public.profile_name(auth.uid())));
  return v_new;
end;
$$;

-- LH-11 • Batalkan revisi: ditutup dengan alasan, versi berlaku tidak berubah.
create function public.cancel_daily_revision(p_revision uuid, p_reason text, p_operation_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rev public.daily_revisions;
  v_reason text;
begin
  perform public.begin_report_decision(
    (select r.project_id from public.daily_revisions r where r.id = p_revision));
  if public.report_operation_done(p_operation_id, 'report.revision_cancel', 'revision_id', p_revision) then
    return;
  end if;
  select r.* into v_rev from public.daily_revisions r where r.id = p_revision for update;
  if v_rev.status = 'disetujui' or v_rev.closed_as is not null then
    raise exception 'Revisi ini sudah ditutup. Muat ulang halaman.' using errcode = '40001';
  end if;
  if (select r.approved_revision_id from public.daily_reports r where r.id = v_rev.report_id) is null then
    raise exception 'Laporan yang belum pernah disetujui tidak dapat dibatalkan revisinya.' using errcode = '55000';
  end if;
  v_reason := public.require_reason(p_reason);
  update public.daily_revisions set closed_as = 'dibatalkan', closed_reason = v_reason, decided_at = now(),
    decided_by = auth.uid(), decided_name = public.profile_name(auth.uid())
  where id = p_revision;
  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (p_operation_id, 'report.revision_cancel', v_rev.project_id, auth.uid(), v_reason, jsonb_build_object(
    'report_id', v_rev.report_id, 'revision_id', p_revision, 'revision_no', v_rev.revision_no,
    'actor_name', public.profile_name(auth.uid())));
end;
$$;

-- Catatan Engineer pada laporan yang menunggu. ID dari klien: diulang = satu catatan.
create function public.add_daily_note(p_id uuid, p_revision uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rev public.daily_revisions;
begin
  select r.* into v_rev from public.daily_revisions r where r.id = p_revision for share;
  if not found or not public.has_project_role(v_rev.project_id,
    array['engineer']::public.project_role[]) then
    raise exception 'Catatan pemeriksaan ditulis Engineer proyek ini.' using errcode = '42501';
  end if;
  if p_id is null or length(btrim(coalesce(p_body, ''))) not between 1 and 2000 then
    raise exception 'Tulis catatan paling banyak 2.000 karakter.' using errcode = '22023';
  end if;
  if exists (select 1 from public.daily_notes n where n.id = p_id and n.author_id = auth.uid()) then
    return;
  end if;
  if (select p.status from public.projects p where p.id = v_rev.project_id) <> 'aktif'
    or v_rev.status <> 'menunggu-persetujuan' or v_rev.closed_as is not null then
    raise exception 'Catatan hanya untuk laporan yang menunggu persetujuan. Muat ulang halaman.'
      using errcode = '55000';
  end if;
  insert into public.daily_notes (id, revision_id, project_id, author_id, author_name, body)
  values (p_id, p_revision, v_rev.project_id, auth.uid(),
    coalesce(public.profile_name(auth.uid()), 'Engineer'), btrim(p_body));
end;
$$;

revoke execute on function
  public.add_report_photo(uuid, uuid, text, double precision, double precision, double precision, text),
  public.begin_report_decision(uuid), public.require_reason(text),
  public.report_operation_done(uuid, text, text, uuid),
  public.copy_daily_revision(uuid, public.daily_status, text),
  public.approve_daily_report(uuid, text, uuid), public.request_daily_revision(uuid, text, uuid),
  public.open_daily_revision(uuid, text, uuid), public.cancel_daily_revision(uuid, text, uuid),
  public.add_daily_note(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function
  public.add_report_photo(uuid, uuid, text, double precision, double precision, double precision, text),
  public.approve_daily_report(uuid, text, uuid), public.request_daily_revision(uuid, text, uuid),
  public.open_daily_revision(uuid, text, uuid), public.cancel_daily_revision(uuid, text, uuid),
  public.add_daily_note(uuid, uuid, text)
  to authenticated;
