-- T15 • Kebijakan sementara pengguna (2027-01-02), belum disahkan kantor:
-- K1: pengisi hasil ukur yang mengesahkan sendiri wajib beralasan, seperti laporan harian.
-- K3: hasil ukur yang berbeda dari laporan harian wajib berbukti (paling sedikit satu
-- berkas per pengesahan). Pengesahan lama tidak diubah dan tetap berlaku.
alter table public.measurement_approvals
  add column self_approval_reason text check (length(btrim(self_approval_reason)) between 3 and 500);

drop function public.approve_measurement(uuid, integer, uuid);
create function public.approve_measurement(
  p_approval uuid, p_expected_version integer, p_operation_id uuid, p_self_reason text default ''
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_draft public.measurement_approvals;
  v_period public.measurement_periods;
  v_version uuid;
  v_plan uuid;
  v_issues text[];
  v_own boolean;
  v_self text;
begin
  perform public.begin_report_decision(
    (select a.project_id from public.measurement_approvals a where a.id = p_approval));
  if public.report_operation_done(p_operation_id, 'measurement.approve', 'approval_id', p_approval) then
    return;
  end if;
  select a.* into v_draft from public.measurement_approvals a where a.id = p_approval for update;
  if v_draft.approved_at is not null or v_draft.draft_version is distinct from p_expected_version then
    raise exception 'Hasil ukur minggu ini telah diubah atau disahkan. Muat ulang halaman.' using errcode = '40001';
  end if;
  select m.* into v_period from public.measurement_periods m where m.id = v_draft.period_id for update;
  -- Rekap harian yang dilihat Team Leader harus masih sama.
  if exists (
    select 1 from public.approved_daily_volumes(v_period.project_id, v_period.period_start, v_period.period_end) d
    full join (select i.work_item_id, i.daily_volume from public.measured_items i where i.approval_id = p_approval) i
      on i.work_item_id = d.work_item_id
    where coalesce(d.volume, 0) <> coalesce(i.daily_volume, 0)
      and (i.work_item_id is not null)) then
    raise exception 'Rekap harian berubah sejak hasil ukur diisi. Muat ulang halaman lalu periksa lagi.'
      using errcode = '40001';
  end if;
  v_own := v_draft.measured_by is not distinct from auth.uid();
  if v_own then
    if btrim(coalesce(p_self_reason, '')) = '' then
      raise exception 'Anda yang mengisi hasil ukur ini. Tulis alasan mengesahkan sendiri.' using errcode = '22023';
    end if;
    v_self := public.require_reason(p_self_reason);
  end if;
  v_issues := public.measurement_issues(p_approval);
  if exists (select 1 from public.measured_items i
      where i.approval_id = p_approval and i.measured_volume <> i.daily_volume)
    and not exists (select 1 from public.measurement_evidence e where e.approval_id = p_approval) then
    v_issues := array_append(v_issues, 'Lampirkan bukti ukur untuk hasil ukur yang berbeda dari laporan harian.'::text);
  end if;
  if cardinality(v_issues) > 0 then
    raise exception 'Minggu belum dapat disahkan: %', array_to_string(v_issues, ' ') using errcode = '22023';
  end if;
  select v.id, p.id into v_version, v_plan
  from public.contract_version_at(v_period.project_id, v_period.period_end) v
  join public.plans p on p.contract_version_id = v.id;

  insert into public.measurement_sources (approval_id, project_id, revision_id, report_date)
  select p_approval, r.project_id, r.approved_revision_id, r.report_date
  from public.daily_reports r
  where r.project_id = v_period.project_id and r.approved_revision_id is not null
    and r.report_date between v_period.period_start and v_period.period_end;
  update public.measurement_approvals set approved_at = clock_timestamp(), approved_by = auth.uid(),
    approved_name = public.profile_name(auth.uid()), contract_version_id = v_version, plan_id = v_plan,
    self_approval_reason = v_self
  where id = p_approval;
  update public.measurement_periods set active_approval_id = p_approval where id = v_period.id;
  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (p_operation_id, 'measurement.approve', v_period.project_id, auth.uid(),
    coalesce(v_draft.revision_reason, v_self),
    jsonb_build_object('week_no', v_period.week_no, 'approval_id', p_approval, 'version_no', v_draft.version_no,
      'self_approval', v_own, 'self_reason', v_self,
      'before', (select jsonb_object_agg(i.work_item_id, i.measured_volume::text)
        from public.measured_items i where i.approval_id = v_period.active_approval_id),
      'after', (select jsonb_object_agg(i.work_item_id, i.measured_volume::text)
        from public.measured_items i where i.approval_id = p_approval),
      'actor_name', public.profile_name(auth.uid())));
end;
$$;

revoke execute on function public.approve_measurement(uuid, integer, uuid, text) from public, anon, authenticated;
grant execute on function public.approve_measurement(uuid, integer, uuid, text) to authenticated;
