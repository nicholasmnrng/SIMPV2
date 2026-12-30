-- T09 (temuan review) • CC-08: hasil ukur 0 dengan pembagian kontrak lama, misalnya
-- 60 + 40, ditolak. Sebelumnya pembagian hanya diperiksa untuk hasil ukur positif.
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
  -- Hasil ukur nol tidak boleh menyisakan pembagian kontrak yang bernilai; minggu
  -- tanpa peralihan yang memuat pembagian juga harus tepat sama.
  select string_agg(ip.path, ', ' order by ip.path) into v_list
  from public.week_item_paths(v_period.project_id, v_period.period_start, v_period.period_end) ip
  join public.measured_items i on i.approval_id = p_approval and i.work_item_id = ip.work_item_id
  where (i.measured_volume = 0
      or (select count(*) from public.contract_versions_in(v_period.project_id, v_period.period_start, v_period.period_end)) = 1)
    and i.measured_volume <> (select sum(s.volume) from public.measurement_version_parts s
      where s.approval_id = p_approval and s.work_item_id = i.work_item_id);
  if v_list is not null then
    v_issues := array_append(v_issues, format('%s: jumlah pembagian kontrak harus sama dengan hasil ukur.', v_list));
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
