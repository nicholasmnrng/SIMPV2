-- T11 • Rekap mingguan dan bulanan (PRD 07 MG-04, PRD 08 PG-07–PG-08, U07).
-- Rekap tidak menyimpan angka baru: versi terbit menunjuk pengesahan mingguan yang
-- menjadi sumbernya. Pengesahan dan kontrak aktif tidak berubah, sehingga rekap lama
-- selalu menghasilkan angka yang sama walau ada koreksi sesudahnya.

create table public.monthly_recaps (
  -- ID dibuat pemanggil: kirim ulang dengan ID sama tidak menerbitkan dua kali.
  id uuid primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  month_no integer not null check (month_no >= 1),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  version_no integer not null check (version_no >= 1),
  contract_version_id uuid not null,
  revision_reason text check (length(btrim(revision_reason)) between 3 and 500),
  issued_at timestamptz not null default clock_timestamp(),
  issued_by uuid references public.profiles (id) on delete set null,
  issued_name text not null,
  constraint monthly_recap_reason check (version_no = 1 or revision_reason is not null),
  unique (project_id, month_no, version_no),
  unique (id, project_id),
  foreign key (contract_version_id, project_id) references public.contract_versions (id, project_id)
    deferrable initially deferred
);

-- Seluruh pengesahan mingguan sampai akhir bulan (dasar kumulatif).
create table public.monthly_recap_sources (
  recap_id uuid not null,
  project_id uuid not null,
  approval_id uuid not null,
  primary key (recap_id, approval_id),
  foreign key (recap_id, project_id)
    references public.monthly_recaps (id, project_id) on delete cascade,
  foreign key (approval_id, project_id)
    references public.measurement_approvals (id, project_id) on delete cascade
);
create index monthly_recap_sources_approval_idx on public.monthly_recap_sources (approval_id);

do $$
declare
  t text;
begin
  foreach t in array array['monthly_recaps', 'monthly_recap_sources'] loop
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

-- PG-07 • Rentang bulan kontrak ke-n dan kontrak penutupnya (berlaku pada akhir
-- bulan, paling lambat hari ini). Kosong bila di luar masa pelaksanaan.
create function public.contract_month_scope(p_project uuid, p_month integer)
returns table (period_start date, period_end date, version_id uuid)
language sql stable set search_path = '' as $$
  select m.first, least(m.last, v.end_date), v.id
  from public.contract_versions b
  join public.projects p on p.id = b.project_id
  cross join lateral (select
    (b.start_date + make_interval(months => p_month - 1))::date as first,
    (b.start_date + make_interval(months => p_month))::date - 1 as last) m
  cross join lateral public.contract_version_at(p_project,
    greatest(b.start_date, least(m.last, (now() at time zone p.timezone)::date))) v
  where b.project_id = p_project and b.version_no = 1 and p_month between 1 and 600
    and m.first <= v.end_date;
$$;

-- Pengesahan aktif yang minggunya dimulai sampai akhir bulan.
create function public.month_active_approvals(p_project uuid, p_end date) returns uuid[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(m.active_approval_id order by m.active_approval_id), '{}'::uuid[])
  from public.measurement_periods m
  where m.project_id = p_project and m.active_approval_id is not null and m.period_start <= p_end;
$$;

-- Syarat penerbitan bulan. Kosong = dapat diterbitkan.
create function public.get_recap_issues(p_project uuid, p_month integer) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  v_scope record;
  v_version public.contract_versions;
  v_weeks jsonb;
  v_last integer;
  v_issues text[] := '{}'::text[];
  v_list text;
begin
  -- Fungsi ini memeriksa hak tim internal.
  v_weeks := public.get_measurement_summary(p_project) -> 'weeks';
  select s.* into v_scope from public.contract_month_scope(p_project, p_month) s;
  if v_scope.version_id is null then
    return array['Bulan ini di luar masa pelaksanaan.'];
  end if;
  select v.* into v_version from public.contract_versions v where v.id = v_scope.version_id;
  select max(n) into v_last
  from generate_series(1, public.contract_week_count(v_version.start_date, v_version.end_date)) n
  cross join lateral public.contract_week_bounds(v_version.start_date, v_version.end_date, n) b
  where b.week_start <= v_scope.period_end;

  -- PG-08: bagian bulan ini baru lengkap setelah semua minggunya disahkan, termasuk
  -- minggu yang melintasi akhir bulan.
  select string_agg(n::text, ', ' order by n) into v_list
  from generate_series(1, v_last) n
  where not exists (select 1 from jsonb_array_elements(v_weeks) w
    where (w ->> 'week')::integer = n and w ->> 'approved_at' is not null);
  if v_list is not null then
    v_issues := array_append(v_issues, format('Minggu %s belum disahkan.', v_list));
  end if;
  -- MG-04: koreksi yang belum disahkan ulang ditahan.
  select string_agg(w ->> 'week', ', ' order by (w ->> 'week')::integer) into v_list
  from jsonb_array_elements(v_weeks) w
  where (w ->> 'week')::integer <= v_last and w ->> 'approved_at' is not null
    and ((w ->> 'source_changed')::boolean or w ->> 'changed_by' is not null);
  if v_list is not null then
    v_issues := array_append(v_issues, format('Minggu %s perlu ditinjau dan disahkan ulang.', v_list));
  end if;
  -- Volume sampai bulan ini harus terpetakan ke kontrak penutup dan tidak melebihinya.
  select string_agg(coalesce(ip.path, 'pekerjaan di luar kontrak'), ', ' order by ip.path) into v_list
  from (
    select l.work_item_id, sum(l.volume) as volume
    from public.measurement_allocations l
    where l.approval_id = any (public.month_active_approvals(p_project, v_scope.period_end))
      and l.month_no <= p_month
    group by l.work_item_id having sum(l.volume) > 0) t
  left join public.item_versions iv on iv.contract_version_id = v_version.id and iv.work_item_id = t.work_item_id
  left join public.contract_item_paths(v_version.id) ip on ip.work_item_id = t.work_item_id
  where iv.work_item_id is null or t.volume > iv.volume;
  if v_list is not null then
    v_issues := array_append(v_issues, format(
      '%s: volume sampai bulan ini tidak sesuai %s. Periksa pembagian bulan.', v_list, v_version.label));
  end if;
  return v_issues;
end;
$$;

-- Terbitkan rekap bulan, atau versi pengganti yang wajib beralasan (MG-04).
-- p_sources = pengesahan yang dilihat Team Leader; berubah = tolak (40001).
create function public.issue_monthly_recap(
  p_id uuid, p_project uuid, p_month integer, p_expected_version integer, p_sources uuid[], p_reason text
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_scope record;
  v_last public.monthly_recaps;
  v_now uuid[];
  v_issues text[];
  v_no integer;
begin
  perform public.begin_report_decision(p_project);
  select r.version_no into v_no from public.monthly_recaps r
  where r.id = p_id and r.project_id = p_project and r.month_no = p_month;
  if found then
    return v_no;
  end if;
  select r.* into v_last from public.monthly_recaps r
  where r.project_id = p_project and r.month_no = p_month order by r.version_no desc limit 1;
  if p_id is null or coalesce(v_last.version_no, 0) is distinct from p_expected_version then
    raise exception 'Rekap bulan ini telah diterbitkan ulang. Muat ulang halaman.' using errcode = '40001';
  end if;
  v_issues := public.get_recap_issues(p_project, p_month);
  if cardinality(v_issues) > 0 then
    raise exception 'Rekap belum dapat diterbitkan: %', array_to_string(v_issues, ' ') using errcode = '22023';
  end if;
  select s.* into v_scope from public.contract_month_scope(p_project, p_month) s;
  v_now := public.month_active_approvals(p_project, v_scope.period_end);
  if v_now is distinct from (select array_agg(x order by x) from unnest(p_sources) x) then
    raise exception 'Hasil ukur berubah sejak rekap dibuka. Muat ulang halaman lalu periksa lagi.'
      using errcode = '40001';
  end if;
  if v_last.id is not null and v_last.contract_version_id = v_scope.version_id
    and v_last.period_end = v_scope.period_end
    and v_now = (select array_agg(s.approval_id order by s.approval_id)
      from public.monthly_recap_sources s where s.recap_id = v_last.id) then
    raise exception 'Tidak ada perubahan sejak rekap terakhir diterbitkan.' using errcode = '22023';
  end if;

  v_no := coalesce(v_last.version_no, 0) + 1;
  insert into public.monthly_recaps (id, project_id, month_no, period_start, period_end, version_no,
    contract_version_id, revision_reason, issued_by, issued_name)
  values (p_id, p_project, p_month, v_scope.period_start, v_scope.period_end, v_no, v_scope.version_id,
    case when v_no > 1 then public.require_reason(p_reason) end, auth.uid(), public.profile_name(auth.uid()));
  insert into public.monthly_recap_sources (recap_id, project_id, approval_id)
  select p_id, p_project, x from unnest(v_now) x;
  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (p_id, 'recap.issue', p_project, auth.uid(), case when v_no > 1 then btrim(p_reason) end,
    jsonb_build_object('month_no', p_month, 'version_no', v_no, 'sources', to_jsonb(v_now),
      'actor_name', public.profile_name(auth.uid())));
  return v_no;
end;
$$;

-- Daftar pengesahan dan rekap terbit. Owner tidak menerima alasan koreksi.
create function public.get_recap_index(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_internal boolean;
begin
  perform public.require_project_reader(p_project);
  v_internal := public.is_admin() or public.has_project_role(p_project,
    array['team_leader', 'inspector', 'engineer']::public.project_role[]);
  return jsonb_build_object(
    'internal', v_internal,
    'can_issue', public.has_project_role(p_project, array['team_leader']::public.project_role[])
      and exists (select 1 from public.projects p where p.id = p_project and p.status = 'aktif'),
    'approvals', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', a.id, 'week', m.week_no, 'version_no', a.version_no,
        'approved_at', a.approved_at, 'approved_name', a.approved_name,
        'contract_version_id', a.contract_version_id, 'active', m.active_approval_id = a.id
      ) order by m.week_no, a.version_no), '[]'::jsonb)
      from public.measurement_approvals a join public.measurement_periods m on m.id = a.period_id
      where a.project_id = p_project and a.approved_at is not null),
    'recaps', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'month', r.month_no, 'version_no', r.version_no,
        'period_start', r.period_start, 'period_end', r.period_end,
        'contract_version_id', r.contract_version_id,
        'issued_at', r.issued_at, 'issued_name', r.issued_name,
        'reason', case when v_internal then r.revision_reason end,
        'sources', (select jsonb_agg(s.approval_id) from public.monthly_recap_sources s where s.recap_id = r.id)
      ) order by r.month_no, r.version_no), '[]'::jsonb)
      from public.monthly_recaps r where r.project_id = p_project));
end;
$$;

-- Volume per pekerjaan dan bulan kontrak untuk pengesahan tertentu. Jumlah bagian
-- bulan selalu sama dengan hasil ukurnya (PG-08), sehingga cukup satu sumber.
create function public.get_approval_volumes(p_project uuid, p_approvals uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_project_reader(p_project);
  return (
    select coalesce(jsonb_agg(jsonb_build_object('approval', l.approval_id, 'item', l.work_item_id,
      'month', l.month_no, 'volume', l.volume::text)), '[]'::jsonb)
    from public.measurement_allocations l
    join public.measurement_approvals a on a.id = l.approval_id
    where a.project_id = p_project and a.approved_at is not null and a.id = any (p_approvals)
      and l.volume > 0);
end;
$$;

revoke execute on function public.contract_month_scope(uuid, integer),
  public.month_active_approvals(uuid, date), public.get_recap_issues(uuid, integer),
  public.issue_monthly_recap(uuid, uuid, integer, integer, uuid[], text),
  public.get_recap_index(uuid), public.get_approval_volumes(uuid, uuid[])
  from public, anon, authenticated;
grant execute on function public.get_recap_issues(uuid, integer),
  public.issue_monthly_recap(uuid, uuid, integer, integer, uuid[], text),
  public.get_recap_index(uuid), public.get_approval_volumes(uuid, uuid[]) to authenticated;
