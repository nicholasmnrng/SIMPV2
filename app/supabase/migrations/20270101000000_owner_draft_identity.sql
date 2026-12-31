-- Perbaikan T10 • Identitas kontrak draf tidak dikirim kepada Owner (PRD 03, UX-03).
-- Identitas hanya disertakan bila sudah ada versi kontrak yang berlaku; bagian lain
-- fungsi dan hak aksesnya tidak berubah.

create or replace function public.get_official_overview(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_project_reader(p_project);
  return jsonb_build_object(
    'contract', (select jsonb_build_object('location', c.location, 'agency', c.agency,
        'consultant', c.consultant, 'contractor', c.contractor)
      from public.contracts c where c.project_id = p_project
        and exists (select 1 from public.effective_contract_versions(p_project))),
    'versions', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', v.id, 'version_no', v.version_no, 'label', v.label,
        'effective_date', coalesce(v.effective_date, v.start_date),
        'start_date', v.start_date, 'end_date', v.end_date,
        'document_number', v.document_number, 'official_value', v.official_value::text
      ) order by v.version_no), '[]'::jsonb)
      from public.effective_contract_versions(p_project) v),
    'weeks', (select coalesce(jsonb_agg(jsonb_build_object(
        'week', m.week_no, 'approved_at', a.approved_at, 'approved_name', a.approved_name,
        'version_no', a.version_no, 'contract_version_id', a.contract_version_id,
        'volumes', (select coalesce(jsonb_object_agg(i.work_item_id, i.measured_volume::text), '{}'::jsonb)
          from public.measured_items i where i.approval_id = a.id)
      ) order by m.week_no), '[]'::jsonb)
      from public.measurement_periods m
      join public.measurement_approvals a on a.id = m.active_approval_id
      where m.project_id = p_project),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object(
        'date', r.report_date, 'number', r.report_no) order by r.report_date desc), '[]'::jsonb)
      from public.daily_reports r
      where r.project_id = p_project and r.approved_revision_id is not null),
    'photos', (select coalesce(jsonb_agg(to_jsonb(x) order by x.date desc, x.id), '[]'::jsonb)
      from (
        select f.id, f.path, f.caption, r.report_date as date, c.work_item_id, c.location,
          c.author_name as author
        from public.daily_reports r
        join public.daily_contributions c on c.revision_id = r.approved_revision_id
        join lateral (select p.id, p.path, p.caption from public.daily_photos p
          where p.contribution_id = c.id order by p.created_at, p.id limit 1) f on true
        where r.project_id = p_project
        order by r.report_date desc, f.id limit 4) x));
end;
$$;
