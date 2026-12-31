-- T14 • Membaca seluruh sel jadwal dalam satu panggilan. Kebijakan RLS
-- plan_targets memeriksa hak per baris; pada 320 pekerjaan × 50 minggu
-- pemeriksaan itu berulang untuk 16.000 baris di setiap halaman. Hak yang sama
-- diperiksa sekali di sini. Tanpa hak hasilnya kosong, seperti RLS.
create function public.get_plan_targets(p_plan uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_project uuid;
begin
  select p.project_id into v_project from public.plans p where p.id = p_plan;
  if v_project is null or not (public.is_admin() or public.has_project_role(v_project,
    array['team_leader', 'inspector', 'engineer']::public.project_role[])) then
    return '{}'::jsonb;
  end if;
  return (select coalesce(jsonb_object_agg(i.work_item_id, i.weeks), '{}'::jsonb) from (
    select t.work_item_id, jsonb_object_agg(t.week, t.proportion::text) as weeks
    from public.plan_targets t where t.plan_id = p_plan group by t.work_item_id) i);
end;
$$;

revoke execute on function public.get_plan_targets(uuid) from public, anon;
grant execute on function public.get_plan_targets(uuid) to authenticated;
