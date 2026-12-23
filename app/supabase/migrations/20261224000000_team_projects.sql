-- T03 • Pengguna, tim dan proyek (PRD 03 AK-01/AK-02, PRD 04 PR-04, DATABASE.md).
-- Pergantian PIC lewat satu transaksi dengan pemeriksaan versi dan ID operasi,
-- penugasan diakhiri (bukan dihapus) dan proyek arsip hanya dapat dibaca.

-- Catatan audit: pelaku, operasi, waktu, alasan, perubahan penting dan ID operasi unik.
-- Nama dalam changes adalah salinan saat kejadian agar riwayat tetap terbaca.
create table public.audit_events (
  id bigint generated always as identity primary key,
  operation_id uuid not null unique,
  operation text not null check (operation ~ '^[a-z_]+\.[a-z_]+$'),
  project_id uuid references public.projects (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null default auth.uid(),
  reason text check (reason is null or length(btrim(reason)) between 1 and 500),
  changes jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create index audit_events_project_idx on public.audit_events (project_id, occurred_at desc);

-- Nama tampilan saat ini (untuk salinan di audit). Kosong bila profil tidak ada.
create function public.profile_name(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.full_name from public.profiles p where p.id = p_id;
$$;

-- Penulisan langsung dari klien (bukan fungsi transaksi berikut) dicatat oleh trigger audit.
-- Fungsi transaksi menyalakan penanda lokal ini dan mencatat ringkasannya sendiri.
create function public.in_team_operation() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('simp.team_operation', true), '') = 'on';
$$;

-- Status proyek: draf → aktif → arsip, draf → arsip, dan pemulihan arsip → aktif.
-- Proyek arsip hanya dapat dibaca (AK-02).
create function public.guard_project_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'arsip' and new.status = 'arsip' then
    raise exception 'Proyek diarsipkan hanya dapat dibaca.' using errcode = '55000';
  end if;
  if new.status is distinct from old.status
    and old.status::text || '>' || new.status::text
      not in ('draf>aktif', 'draf>arsip', 'aktif>arsip', 'arsip>aktif') then
    raise exception 'Status proyek tidak dapat diubah dari % ke %.', old.status, new.status
      using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger projects_status_guard before update on public.projects
  for each row execute function public.guard_project_update();

-- Aturan penugasan. Klien (peran authenticated) hanya boleh menambah anggota dan
-- mengakhiri penugasan di proyek aktif; riwayat tidak dihapus atau ditulis ulang.
-- PIC hanya berpindah melalui transfer_pic. Fungsi transaksi berjalan sebagai pemilik.
create function public.guard_project_members() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_project uuid;
  v_status public.project_status;
  v_timezone text;
  v_today date;
begin
  if tg_op = 'DELETE' then
    v_project := old.project_id;
  else
    v_project := new.project_id;
  end if;
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'Penugasan tidak dapat dipindah ke proyek lain.' using errcode = '22023';
  end if;

  select p.status, p.timezone into v_status, v_timezone
  from public.projects p where p.id = v_project;
  -- Proyek sedang dihapus (cascade): tidak ada aturan yang perlu dijaga.
  if not found then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if v_status = 'arsip' then
    raise exception 'Proyek diarsipkan hanya dapat dibaca.' using errcode = '55000';
  end if;
  if current_user <> 'authenticated' or v_status = 'draf' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  v_today := (now() at time zone v_timezone)::date;
  if tg_op = 'INSERT' then
    if new.is_pic then
      raise exception 'PIC proyek aktif ditetapkan melalui Ganti PIC.' using errcode = '22023';
    end if;
  elsif tg_op = 'UPDATE' then
    if old.is_pic or new.is_pic then
      raise exception 'Periode PIC hanya diubah melalui Ganti PIC.' using errcode = '22023';
    end if;
    if (new.user_id, new.role, new.active_from, new.created_by, new.created_at)
      is distinct from (old.user_id, old.role, old.active_from, old.created_by, old.created_at) then
      raise exception 'Penugasan yang sudah dibuat hanya dapat diakhiri.' using errcode = '22023';
    end if;
    if new.active_until is distinct from old.active_until then
      if old.active_until < v_today then
        raise exception 'Penugasan yang sudah berakhir tidak diubah. Tambahkan penugasan baru.'
          using errcode = '22023';
      end if;
      if new.active_until < v_today then
        raise exception 'Tanggal akhir penugasan tidak boleh sebelum hari ini.' using errcode = '22023';
      end if;
    end if;
  else
    if old.is_pic or old.active_from <= v_today then
      raise exception 'Penugasan yang sudah berjalan tidak dihapus. Akhiri penugasan agar riwayat tetap ada.'
        using errcode = '22023';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger project_members_guard before insert or update or delete on public.project_members
  for each row execute function public.guard_project_members();

-- Catatan audit untuk perubahan penugasan langsung (tambah, akhiri, hapus sebelum mulai).
create function public.log_member_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.project_members;
  v_operation text;
begin
  if public.in_team_operation() then
    return null;
  end if;
  if tg_op = 'DELETE' then
    v_row := old;
    v_operation := 'team.member_removed';
  elsif tg_op = 'INSERT' then
    v_row := new;
    v_operation := 'team.member_added';
  else
    v_row := new;
    v_operation := 'team.member_changed';
  end if;
  -- Proyek sedang dihapus (cascade): riwayatnya ikut terhapus.
  if not exists (select 1 from public.projects p where p.id = v_row.project_id) then
    return null;
  end if;
  insert into public.audit_events (operation_id, operation, project_id, actor_id, changes)
  values (
    gen_random_uuid(),
    v_operation,
    v_row.project_id,
    auth.uid(),
    jsonb_build_object(
      'member_id', v_row.id,
      'user_id', v_row.user_id,
      'user_name', public.profile_name(v_row.user_id),
      'role', v_row.role,
      'active_from', v_row.active_from,
      'active_until', v_row.active_until,
      'previous_until', case when tg_op = 'UPDATE' then old.active_until end,
      'actor_name', public.profile_name(auth.uid())
    )
  );
  return null;
end;
$$;

create trigger project_members_audit after insert or update or delete on public.project_members
  for each row execute function public.log_member_change();

-- Orang yang dapat ditugaskan: semua profil, hanya untuk Administrator dan Team Leader proyek.
create function public.list_assignable_people(p_project uuid)
returns table (id uuid, full_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_admin()
    or public.has_project_role(p_project, array['team_leader']::public.project_role[])) then
    raise exception 'Hanya Administrator atau Team Leader proyek ini.' using errcode = '42501';
  end if;
  return query select p.id, p.full_name from public.profiles p order by p.full_name, p.id;
end;
$$;

-- AK-01 • Pergantian PIC dalam satu transaksi.
-- p_expected_member: keanggotaan PIC yang dilihat pengguna (null bila belum ada PIC);
-- bila sudah berubah, permintaan ditolak dengan pesan muat ulang. p_operation_id
-- mencegah perubahan ganda saat permintaan diulang. PIC lama tetap tercatat
-- sebagai pembuat laporannya; bila p_keep_previous, ia lanjut sebagai Inspector.
create function public.transfer_pic(
  p_project uuid,
  p_new_user uuid,
  p_start date,
  p_reason text,
  p_operation_id uuid,
  p_expected_member uuid default null,
  p_keep_previous boolean default true
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_project public.projects;
  v_today date;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_old public.project_members;
  v_has_old boolean;
  v_existing public.project_members;
  v_has_existing boolean;
  v_new_id uuid;
  v_done uuid;
begin
  if p_project is null or p_new_user is null or p_start is null or p_operation_id is null then
    raise exception 'Data pergantian PIC belum lengkap.' using errcode = '22023';
  end if;

  select * into v_project from public.projects where id = p_project for update;
  if not found or not (public.is_admin()
    or public.has_project_role(p_project, array['team_leader']::public.project_role[])) then
    raise exception 'Hanya Administrator atau Team Leader proyek ini yang dapat mengganti PIC.'
      using errcode = '42501';
  end if;

  -- Permintaan ulang dengan ID operasi yang sama: kembalikan hasil sebelumnya.
  select (e.changes ->> 'new_member')::uuid into v_done
  from public.audit_events e
  where e.operation_id = p_operation_id and e.operation = 'team.pic_transfer';
  if found then
    return v_done;
  end if;

  if v_project.status = 'arsip' then
    raise exception 'Proyek diarsipkan hanya dapat dibaca.' using errcode = '55000';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 500 then
    raise exception 'Isi alasan pergantian (3–500 karakter).' using errcode = '22023';
  end if;
  v_today := (now() at time zone v_project.timezone)::date;
  if p_start < v_today then
    raise exception 'Tanggal mulai PIC baru tidak boleh sebelum hari ini.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_new_user) then
    raise exception 'Pengguna pengganti tidak ditemukan.' using errcode = '22023';
  end if;

  select * into v_old from public.project_members m
  where m.project_id = p_project and m.is_pic
    and p_start between m.active_from and coalesce(m.active_until, 'infinity'::date)
  for update;
  v_has_old := found;

  if (case when v_has_old then v_old.id end) is distinct from p_expected_member then
    raise exception 'Data tim telah berubah. Muat ulang halaman lalu periksa kembali.'
      using errcode = '40001';
  end if;
  if v_has_old and v_old.user_id = p_new_user then
    raise exception 'Orang ini sudah menjadi PIC pada tanggal tersebut.' using errcode = '22023';
  end if;
  if v_has_old and v_old.active_from >= p_start then
    raise exception 'Tanggal mulai harus setelah PIC saat ini mulai bertugas (%).', v_old.active_from
      using errcode = '22023';
  end if;

  select * into v_existing from public.project_members m
  where m.project_id = p_project and m.user_id = p_new_user
    and p_start between m.active_from and coalesce(m.active_until, 'infinity'::date)
  for update;
  v_has_existing := found;
  if v_has_existing and v_existing.role <> 'inspector' then
    raise exception 'PIC harus Inspector. Orang ini bertugas dengan peran lain pada tanggal tersebut.'
      using errcode = '22023';
  end if;

  perform set_config('simp.team_operation', 'on', true);

  if v_has_old then
    update public.project_members set active_until = p_start - 1 where id = v_old.id;
    if p_keep_previous then
      insert into public.project_members (project_id, user_id, role, is_pic, active_from, active_until, created_by)
      values (p_project, v_old.user_id, 'inspector', false, p_start, v_old.active_until, auth.uid());
    end if;
  end if;

  if v_has_existing and v_existing.active_from = p_start then
    update public.project_members set is_pic = true, active_until = null
    where id = v_existing.id
    returning id into v_new_id;
  else
    if v_has_existing then
      update public.project_members set active_until = p_start - 1 where id = v_existing.id;
    end if;
    insert into public.project_members (project_id, user_id, role, is_pic, active_from, created_by)
    values (p_project, p_new_user, 'inspector', true, p_start, auth.uid())
    returning id into v_new_id;
  end if;

  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (
    p_operation_id,
    'team.pic_transfer',
    p_project,
    auth.uid(),
    v_reason,
    jsonb_build_object(
      'previous_member', case when v_has_old then v_old.id end,
      'previous_user', case when v_has_old then v_old.user_id end,
      'previous_name', case when v_has_old then public.profile_name(v_old.user_id) end,
      'new_member', v_new_id,
      'new_user', p_new_user,
      'new_name', public.profile_name(p_new_user),
      'start', p_start,
      'keep_previous', v_has_old and p_keep_previous,
      'actor_name', public.profile_name(auth.uid())
    )
  );
  perform set_config('simp.team_operation', '', true);
  return v_new_id;
end;
$$;

-- Status proyek hanya melalui fungsi ini (Administrator), dengan alasan untuk arsip
-- dan pemulihan. Aktivasi tetap mensyaratkan tepat satu PIC aktif (trigger T02).
create function public.set_project_status(
  p_project uuid,
  p_status public.project_status,
  p_reason text,
  p_operation_id uuid
) returns public.project_status
language plpgsql security definer set search_path = '' as $$
declare
  v_project public.projects;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if p_project is null or p_status is null or p_operation_id is null then
    raise exception 'Data perubahan status belum lengkap.' using errcode = '22023';
  end if;
  select * into v_project from public.projects where id = p_project for update;
  if not found or not public.is_admin() then
    raise exception 'Hanya Administrator yang mengubah status proyek.' using errcode = '42501';
  end if;
  if exists (select 1 from public.audit_events e
             where e.operation_id = p_operation_id and e.operation = 'project.status') then
    return v_project.status;
  end if;
  if v_project.status = p_status then
    raise exception 'Status proyek sudah %.', p_status using errcode = '22023';
  end if;
  if (p_status = 'arsip' or v_project.status = 'arsip')
    and (v_reason is null or length(v_reason) < 3 or length(v_reason) > 500) then
    raise exception 'Isi alasan perubahan status (3–500 karakter).' using errcode = '22023';
  end if;

  update public.projects set status = p_status where id = p_project;

  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (
    p_operation_id,
    'project.status',
    p_project,
    auth.uid(),
    v_reason,
    jsonb_build_object(
      'from', v_project.status,
      'to', p_status,
      'actor_name', public.profile_name(auth.uid())
    )
  );
  return p_status;
end;
$$;

-- Hak akses. Audit dibaca Administrator dan tim internal proyek (bukan Owner).
alter table public.audit_events enable row level security;

create policy audit_select on public.audit_events for select to authenticated
  using (
    public.is_admin()
    or (
      project_id is not null
      and public.has_project_role(project_id, array['team_leader', 'inspector', 'engineer']::public.project_role[])
    )
  );

revoke all on public.audit_events from anon, authenticated;
grant select on public.audit_events to authenticated;

-- Status proyek tidak lagi diubah langsung oleh klien; hanya lewat set_project_status.
revoke update on public.projects from authenticated;
grant update (name, timezone) on public.projects to authenticated;

revoke execute on function public.profile_name(uuid), public.in_team_operation(),
  public.guard_project_update(), public.guard_project_members(), public.log_member_change(),
  public.list_assignable_people(uuid),
  public.transfer_pic(uuid, uuid, date, text, uuid, uuid, boolean),
  public.set_project_status(uuid, public.project_status, text, uuid)
  from public, anon;
revoke execute on function public.profile_name(uuid), public.in_team_operation(),
  public.log_member_change(), public.guard_project_update(), public.guard_project_members()
  from authenticated;
grant execute on function public.list_assignable_people(uuid),
  public.transfer_pic(uuid, uuid, date, text, uuid, uuid, boolean),
  public.set_project_status(uuid, public.project_status, text, uuid)
  to authenticated;
