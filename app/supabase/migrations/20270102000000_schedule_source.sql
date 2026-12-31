-- T12 • Time Schedule memuat realisasi, sehingga sumbernya bukan hanya versi kontrak.
-- Sumber jadwal menjadi sidik versi kontrak dan nomor pengesahan setiap minggu yang
-- dicetak: hasil ukur yang disahkan ulang membuat terbitan lama dikenali sebagai data
-- lama dan penerbitan dari data usang ditolak. Sama dengan scheduleSource di aplikasi.
create or replace function public.publication_source(p_project uuid, p_kind public.document_kind, p_source uuid)
returns table (period text, version_id uuid)
language sql stable set search_path = '' as $$
  select r.report_date::text, r.contract_version_id from public.daily_reports r
  where p_kind = 'harian' and r.project_id = p_project and r.approved_revision_id = p_source
  union all
  select m.week_no::text, a.contract_version_id
  from public.measurement_periods m join public.measurement_approvals a on a.id = m.active_approval_id
  where p_kind = 'mingguan' and m.project_id = p_project and m.active_approval_id = p_source
  union all
  select r.month_no::text, r.contract_version_id from public.monthly_recaps r
  where p_kind = 'bulanan' and r.project_id = p_project and r.id = p_source
    and not exists (select 1 from public.monthly_recaps n where n.project_id = p_project
      and n.month_no = r.month_no and n.version_no > r.version_no)
  union all
  -- Jadwal kontrak yang berlaku hari ini; periode = minggu disahkan berurutan terakhir.
  select s.period, s.version_id from (
    select v.id as version_id, count(w.week_no)::text as period,
      md5(v.id::text || coalesce(string_agg('|' || w.week_no || '.' || w.version_no, '' order by w.week_no), ''))::uuid as source
    from (select e.id from public.effective_contract_versions(p_project) e
      order by e.version_no desc limit 1) v
    left join (select m.week_no, a.version_no
      from public.measurement_periods m join public.measurement_approvals a on a.id = m.active_approval_id
      where m.project_id = p_project and not exists (
        select 1 from generate_series(1, m.week_no) n where not exists (
          select 1 from public.measurement_periods x where x.project_id = p_project
            and x.week_no = n and x.active_approval_id is not null))) w on true
    group by v.id) s
  where p_kind = 'jadwal' and s.source = p_source;
$$;

comment on column public.publications.source_id is
  'Versi laporan, pengesahan minggu, rekap bulan, atau sidik kontrak dan pengesahan minggu untuk jadwal.';
