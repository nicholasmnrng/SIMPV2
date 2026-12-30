-- T08 (temuan review) • Samakan pembagian bulan dengan entry.ts: hasil ukur positif
-- pada minggu lintas bulan wajib memuat kedua bagian secara eksplisit (PG-08, U07).
-- Nilai 0 diterima, bagian yang tidak diisi ditolak.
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
  -- PG-08: bagian per bulan harus tepat sama dengan hasil ukur, hanya untuk bulan
  -- yang memuat minggu ini, dan kedua bagian diisi eksplisit (0 boleh).
  select string_agg(ip.path, ', ' order by ip.path) into v_list
  from public.contract_item_paths(v_version.id) ip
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
