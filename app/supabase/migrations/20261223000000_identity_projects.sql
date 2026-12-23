-- T02 • Identitas, proyek dan keanggotaan (DATABASE.md baris 1, PRD 03 dan 13).
-- Tabel lain (kontrak, jadwal, laporan, pengukuran) dibuat pada tahapnya masing-masing.

create extension if not exists btree_gist with schema extensions;

create type public.project_role as enum ('team_leader', 'inspector', 'engineer', 'owner');
create type public.project_status as enum ('draf', 'aktif', 'arsip');

-- Profil mengacu identitas Auth. is_admin hanya diubah oleh peran layanan (pengelolaan akun T03).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 1 and 120),
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9-]{1,39}$'),
  name text not null check (length(btrim(name)) between 1 and 200),
  -- Zona proyek menentukan tanggal laporan dan periode keanggotaan (WIB, WITA, WIT).
  timezone text not null default 'Asia/Jakarta'
    check (timezone in ('Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura')),
  status public.project_status not null default 'draf',
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Keanggotaan: peran, periode aktif (tanggal inklusif menurut zona proyek) dan penunjukan PIC.
create table public.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.project_role not null,
  is_pic boolean not null default false,
  active_from date not null,
  active_until date,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint member_period_valid check (active_until is null or active_until >= active_from),
  constraint pic_is_inspector check (not is_pic or role = 'inspector'),
  -- Satu peran aktif per orang per proyek pada satu waktu.
  constraint member_no_overlap exclude using gist (
    project_id with =,
    user_id with =,
    daterange(active_from, active_until, '[]') with &&
  ),
  -- Periode PIC tidak boleh tumpang tindih dalam satu proyek.
  constraint pic_no_overlap exclude using gist (
    project_id with =,
    daterange(active_from, active_until, '[]') with &&
  ) where (is_pic)
);

create index project_members_user_idx on public.project_members (user_id);
create index project_members_project_role_idx on public.project_members (project_id, role);

-- Waktu ubah.
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();

-- Profil dibuat otomatis untuk setiap akun Auth.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Pemeriksaan hak akses. security definer agar dapat dipakai di kebijakan RLS tanpa rekursi.
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;

-- Keanggotaan aktif hari ini (zona proyek); p_roles null = peran apa pun.
create function public.has_project_role(p_project uuid, p_roles public.project_role[] default null)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.project_members m
    join public.projects p on p.id = m.project_id
    where m.project_id = p_project
      and m.user_id = auth.uid()
      and (p_roles is null or m.role = any (p_roles))
      and (now() at time zone p.timezone)::date
        between m.active_from and coalesce(m.active_until, 'infinity'::date)
  );
$$;

-- Profil anggota lain terlihat oleh rekan aktif di proyek yang sama, kecuali Owner.
create function public.can_see_profile(p_target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.project_members viewer
    join public.project_members target on target.project_id = viewer.project_id
    join public.projects p on p.id = viewer.project_id
    where viewer.user_id = auth.uid()
      and target.user_id = p_target
      and viewer.role <> 'owner'
      and (now() at time zone p.timezone)::date
        between viewer.active_from and coalesce(viewer.active_until, 'infinity'::date)
  );
$$;

-- Aktivasi proyek mensyaratkan tepat satu PIC aktif (DATABASE.md).
create function public.check_project_activation() returns trigger
language plpgsql set search_path = '' as $$
declare
  pic_count integer;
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
  end if;
  return new;
end;
$$;

create trigger projects_activation before update of status on public.projects
  for each row execute function public.check_project_activation();

-- Hak akses per baris.
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin() or public.can_see_profile(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

create policy projects_select on public.projects for select to authenticated
  using (public.is_admin() or public.has_project_role(id));
create policy projects_insert on public.projects for insert to authenticated
  with check (public.is_admin());
create policy projects_update on public.projects for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Owner hanya melihat keanggotaannya sendiri; anggota lain melihat tim proyeknya.
create policy members_select on public.project_members for select to authenticated
  using (
    public.is_admin()
    or user_id = auth.uid()
    or public.has_project_role(project_id, array['team_leader', 'inspector', 'engineer']::public.project_role[])
  );
-- Admin mengelola semua peran; Team Leader mengelola Inspector dan Engineer di proyeknya.
create policy members_insert on public.project_members for insert to authenticated
  with check (
    public.is_admin()
    or (
      role in ('inspector', 'engineer')
      and public.has_project_role(project_id, array['team_leader']::public.project_role[])
    )
  );
create policy members_update on public.project_members for update to authenticated
  using (
    public.is_admin()
    or (
      role in ('inspector', 'engineer')
      and public.has_project_role(project_id, array['team_leader']::public.project_role[])
    )
  )
  with check (
    public.is_admin()
    or (
      role in ('inspector', 'engineer')
      and public.has_project_role(project_id, array['team_leader']::public.project_role[])
    )
  );
create policy members_delete on public.project_members for delete to authenticated
  using (
    public.is_admin()
    or (
      role in ('inspector', 'engineer')
      and public.has_project_role(project_id, array['team_leader']::public.project_role[])
    )
  );

-- Hak tabel eksplisit: anon tidak membaca apa pun; kolom is_admin tidak dapat diubah klien.
revoke all on public.profiles, public.projects, public.project_members from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;
grant select, insert, update on public.projects to authenticated;
grant select, insert, update, delete on public.project_members to authenticated;

revoke execute on function public.is_admin(), public.has_project_role(uuid, public.project_role[]),
  public.can_see_profile(uuid), public.handle_new_user(), public.check_project_activation(),
  public.set_updated_at()
  from public, anon;
revoke execute on function public.handle_new_user() from authenticated;
grant execute on function public.is_admin(), public.has_project_role(uuid, public.project_role[]),
  public.can_see_profile(uuid)
  to authenticated;
