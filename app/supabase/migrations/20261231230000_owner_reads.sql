-- T10 • Bacaan Owner (PRD 03, UX-03, U10). Tabel internal tetap tertutup bagi Owner;
-- fungsi ini hanya mengembalikan kontrak yang berlaku, hasil ukur yang disahkan dan
-- laporan harian yang disetujui. Draf, catatan Engineer, alasan revisi, progres
-- sementara dan tanda Perlu Ditinjau tidak ikut.

create function public.require_project_reader(p_project uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_admin() or public.has_project_role(p_project)) then
    raise exception 'Proyek ini tidak ditugaskan kepada Anda.' using errcode = '42501';
  end if;
end;
$$;

-- Versi kontrak yang sudah diaktifkan dan sudah berlaku hari ini.
create function public.effective_contract_versions(p_project uuid)
returns setof public.contract_versions
language sql stable set search_path = '' as $$
  select v.* from public.contract_versions v
  join public.projects p on p.id = v.project_id
  where v.project_id = p_project and v.status = 'aktif'
    and (v.version_no = 1 or v.effective_date <= (now() at time zone p.timezone)::date);
$$;

create function public.get_official_overview(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_project_reader(p_project);
  return jsonb_build_object(
    'contract', (select jsonb_build_object('location', c.location, 'agency', c.agency,
        'consultant', c.consultant, 'contractor', c.contractor)
      from public.contracts c where c.project_id = p_project),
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

-- RAB dan target jadwal satu versi yang berlaku: dasar hitung progres resmi.
create function public.get_contract_basis(p_project uuid, p_version uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_project_reader(p_project);
  if not exists (select 1 from public.effective_contract_versions(p_project) v where v.id = p_version) then
    return null;
  end if;
  return jsonb_build_object(
    'rows', (select coalesce(jsonb_agg(jsonb_build_object(
        'work_item_id', i.work_item_id, 'parent_item_id', i.parent_item_id, 'kind', i.kind,
        'code', i.code, 'description', i.description, 'unit', i.unit,
        'volume', i.volume::text, 'unit_price', i.unit_price::text) order by i.position), '[]'::jsonb)
      from public.item_versions i where i.contract_version_id = p_version),
    'targets', (select coalesce(jsonb_agg(jsonb_build_object(
        'work_item_id', t.work_item_id, 'week', t.week, 'proportion', t.proportion::text)), '[]'::jsonb)
      from public.plan_targets t join public.plans p on p.id = t.plan_id
      where p.contract_version_id = p_version));
end;
$$;

-- Isi laporan harian yang disetujui; null bila belum ada.
create function public.get_approved_report(p_project uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_project_reader(p_project);
  return (
    select jsonb_build_object(
      'id', r.id, 'report_date', r.report_date, 'report_no', r.report_no,
      'contract_version_id', r.contract_version_id,
      'approved_at', v.decided_at, 'approved_name', v.decided_name,
      'pic', (select f.full_name from public.project_members m
        join public.profiles f on f.id = m.user_id
        where m.project_id = p_project and m.is_pic
          and p_date between m.active_from and coalesce(m.active_until, 'infinity'::date) limit 1),
      'condition', v.condition, 'condition_reason', v.condition_reason,
      'work_start', v.work_start, 'work_end', v.work_end,
      'has_material', v.has_material, 'has_issue', v.has_issue, 'notes', v.notes,
      'daily_contributions', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', c.id, 'work_item_id', c.work_item_id, 'author_name', c.author_name,
          'location', c.location, 'description', c.description, 'volume', c.volume::text,
          'created_at', c.created_at,
          'daily_photos', (select coalesce(jsonb_agg(jsonb_build_object(
              'id', p.id, 'path', p.path, 'name', p.name, 'caption', p.caption,
              'created_at', p.created_at)), '[]'::jsonb)
            from public.daily_photos p where p.contribution_id = c.id))), '[]'::jsonb)
        from public.daily_contributions c where c.revision_id = v.id),
      'daily_workforce', (select coalesce(jsonb_agg(jsonb_build_object(
          'role_id', w.role_id, 'headcount', w.headcount)), '[]'::jsonb)
        from public.daily_workforce w where w.revision_id = v.id),
      'daily_weather', (select coalesce(jsonb_agg(jsonb_build_object(
          'period', w.period, 'condition', w.condition, 'start_time', w.start_time,
          'end_time', w.end_time)), '[]'::jsonb)
        from public.daily_weather w where w.revision_id = v.id),
      'daily_materials', (select coalesce(jsonb_agg(jsonb_build_object(
          'position', m.position, 'name', m.name, 'quantity', m.quantity::text, 'unit', m.unit,
          'status', m.status, 'reason', m.reason)), '[]'::jsonb)
        from public.daily_materials m where m.revision_id = v.id),
      'daily_issues', (select coalesce(jsonb_agg(jsonb_build_object(
          'position', i.position, 'problem', i.problem, 'location', i.location,
          'impact', i.impact, 'solution', i.solution, 'status', i.status)), '[]'::jsonb)
        from public.daily_issues i where i.revision_id = v.id))
    from public.daily_reports r
    join public.daily_revisions v on v.id = r.approved_revision_id
    where r.project_id = p_project and r.report_date = p_date);
end;
$$;

-- Owner membuka foto hanya bila tercatat pada laporan yang disetujui. Kebijakan
-- ini menambah hak baca; kebijakan tim internal tidak berubah.
create function public.can_read_approved_photo(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.daily_photos f
    join public.daily_contributions c on c.id = f.contribution_id
    join public.daily_reports r on r.approved_revision_id = c.revision_id
    where f.path = p_path
      and public.has_project_role(r.project_id, array['owner']::public.project_role[]));
$$;
create policy laporan_foto_owner_select on storage.objects for select to authenticated
  using (bucket_id = 'laporan-foto' and public.can_read_approved_photo(name));

revoke execute on function public.require_project_reader(uuid),
  public.effective_contract_versions(uuid), public.get_official_overview(uuid),
  public.get_contract_basis(uuid, uuid), public.get_approved_report(uuid, date),
  public.can_read_approved_photo(text)
  from public, anon, authenticated;
grant execute on function public.get_official_overview(uuid), public.get_contract_basis(uuid, uuid),
  public.get_approved_report(uuid, date), public.can_read_approved_photo(text) to authenticated;
