-- T12 • Dokumen kantor (PRD PR-05, EX-01–EX-03, U09). Kop, logo, pejabat dan urutan
-- tanda tangan disimpan per proyek dan jenis laporan. Saat diterbitkan, berkas Excel
-- dan PDF diarsipkan bersama salinan pengaturannya dan tidak dapat diubah.

create type public.document_kind as enum ('harian', 'mingguan', 'bulanan', 'jadwal');

create table public.document_settings (
  project_id uuid not null references public.projects (id) on delete cascade,
  kind public.document_kind not null,
  -- Naik setiap disimpan; dipakai untuk menolak penulisan usang.
  revision integer not null default 1 check (revision >= 1),
  content jsonb not null check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 20000),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid references public.profiles (id) on delete set null,
  primary key (project_id, kind)
);

create table public.publications (
  -- ID dibuat pemanggil: kirim ulang dengan ID sama tidak menerbitkan dua kali.
  id uuid primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  kind public.document_kind not null,
  -- Tanggal laporan, nomor minggu, nomor bulan, atau minggu tutup jadwal.
  period text not null check (period ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$|^[0-9]{1,4}$'),
  revision_no integer not null check (revision_no >= 1),
  -- Versi laporan, pengesahan minggu, rekap bulan atau versi kontrak yang dicetak.
  source_id uuid not null,
  contract_version_id uuid not null,
  template_version text not null check (length(template_version) between 1 and 40),
  settings jsonb not null,
  file_name text not null check (length(btrim(file_name)) between 1 and 160),
  xlsx_sha256 text not null check (xlsx_sha256 ~ '^[0-9a-f]{64}$'),
  pdf_sha256 text not null check (pdf_sha256 ~ '^[0-9a-f]{64}$'),
  reason text check (length(btrim(reason)) between 3 and 500),
  issued_at timestamptz not null default clock_timestamp(),
  issued_by uuid references public.profiles (id) on delete set null,
  issued_name text not null,
  constraint publication_reason check (revision_no = 1 or reason is not null),
  unique (project_id, kind, period, revision_no),
  foreign key (contract_version_id, project_id) references public.contract_versions (id, project_id)
    deferrable initially deferred
);

create trigger document_settings_guard before insert or update or delete on public.document_settings
  for each row execute function public.guard_contract_write();
create trigger publications_guard before insert or update or delete on public.publications
  for each row execute function public.guard_contract_write();
-- Dibaca hanya lewat fungsi berikut; tanpa kebijakan, tabel tertutup bagi klien.
alter table public.document_settings enable row level security;
alter table public.publications enable row level security;
revoke all on public.document_settings, public.publications from anon, authenticated;
-- Terbitan tidak pernah diubah; penggantinya selalu revisi baru.
revoke update on public.publications from service_role;

create function public.can_edit_documents(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (public.is_admin() or public.has_project_role(p_project, array['team_leader']::public.project_role[]))
    and exists (select 1 from public.projects p where p.id = p_project and p.status <> 'arsip');
$$;

-- EX-02 • Nilai resmi dikurangi hasil hitung (jumlah + pajak), tanpa pembulatan.
create function public.contract_value_difference(p_version uuid) returns numeric
language sql stable set search_path = '' as $$
  select v.official_value - (select sum(i.volume * i.unit_price) from public.item_versions i
    where i.contract_version_id = v.id and i.kind = 'item') * (1 + v.tax_rate / 100)
  from public.contract_versions v where v.id = p_version;
$$;

-- Identitas kontrak, pengaturan dokumen dan arsip untuk pembaca proyek. Owner tidak
-- menerima alasan penggantian maupun isi pengaturan yang belum dipakai terbitan.
create function public.get_document_context(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_internal boolean;
begin
  perform public.require_project_reader(p_project);
  v_internal := public.is_admin() or public.has_project_role(p_project,
    array['team_leader', 'inspector', 'engineer']::public.project_role[]);
  return jsonb_build_object(
    'internal', v_internal,
    'can_edit', public.can_edit_documents(p_project),
    'can_issue', public.has_project_role(p_project, array['team_leader']::public.project_role[])
      and exists (select 1 from public.projects p where p.id = p_project and p.status = 'aktif'),
    'contract', (select jsonb_build_object('location', c.location, 'agency', c.agency,
        'consultant', c.consultant, 'contractor', c.contractor, 'fiscal_year', c.fiscal_year)
      from public.contracts c where c.project_id = p_project
        and (v_internal or exists (select 1 from public.effective_contract_versions(p_project)))),
    'versions', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', v.id, 'document_date', v.document_date, 'tax_label', v.tax_label,
        'tax_rate', v.tax_rate::text, 'official_value', v.official_value::text,
        'difference', case when v_internal then public.contract_value_difference(v.id)::text end)), '[]'::jsonb)
      from public.effective_contract_versions(p_project) v),
    'settings', case when v_internal then (select coalesce(jsonb_object_agg(s.kind,
        jsonb_build_object('revision', s.revision, 'content', s.content)), '{}'::jsonb)
      from public.document_settings s where s.project_id = p_project) end,
    'publications', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', b.id, 'kind', b.kind, 'period', b.period, 'revision_no', b.revision_no,
        'source_id', b.source_id, 'file_name', b.file_name, 'issued_at', b.issued_at,
        'issued_name', b.issued_name, 'reason', case when v_internal then b.reason end
      ) order by b.issued_at desc), '[]'::jsonb)
      from public.publications b where b.project_id = p_project));
end;
$$;

-- Laporan harian yang disetujui dalam rentang tanggal, untuk lampiran rekap.
create function public.get_approved_reports(p_project uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_project_reader(p_project);
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 30 then
    raise exception 'Pilih rentang paling lama 31 hari.' using errcode = '22023';
  end if;
  return (select coalesce(jsonb_agg(public.get_approved_report(p_project, r.report_date)
      order by r.report_date), '[]'::jsonb)
    from public.daily_reports r
    where r.project_id = p_project and r.approved_revision_id is not null
      and r.report_date between p_from and p_to);
end;
$$;

-- PR-05 • Simpan pengaturan satu jenis laporan. Bentuk isi diperiksa aplikasi; di sini
-- diperiksa hak, versi dan kepemilikan logo.
create function public.save_document_settings(
  p_operation_id uuid, p_project uuid, p_kind public.document_kind, p_expected_revision integer, p_content jsonb
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_now integer;
  v_path text;
begin
  if not public.can_edit_documents(p_project) then
    raise exception 'Hanya Administrator atau Team Leader yang mengatur dokumen.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('simp.document.' || p_project::text, 0));
  if exists (select 1 from public.audit_events a where a.operation_id = p_operation_id) then
    return (select s.revision from public.document_settings s where s.project_id = p_project and s.kind = p_kind);
  end if;
  select s.revision into v_now from public.document_settings s
  where s.project_id = p_project and s.kind = p_kind;
  if coalesce(v_now, 0) is distinct from p_expected_revision then
    raise exception 'Pengaturan ini sudah diubah pengguna lain. Muat ulang halaman.' using errcode = '40001';
  end if;
  if jsonb_typeof(p_content -> 'signatories') is distinct from 'array'
    or jsonb_array_length(p_content -> 'signatories') > 6 then
    raise exception 'Isi paling banyak 6 penanda tangan.' using errcode = '22023';
  end if;
  foreach v_path in array array_remove(array[p_content ->> 'agencyLogo', p_content ->> 'contractorLogo'], '') loop
    if split_part(v_path, '/', 1) <> p_project::text or not exists (select 1 from storage.objects o
      where o.bucket_id = 'dokumen-logo' and o.name = v_path) then
      raise exception 'Logo belum tersimpan. Pilih ulang berkasnya.' using errcode = '22023';
    end if;
  end loop;
  insert into public.document_settings (project_id, kind, revision, content, updated_by)
  values (p_project, p_kind, 1, p_content, auth.uid())
  on conflict (project_id, kind) do update set revision = public.document_settings.revision + 1,
    content = excluded.content, updated_by = excluded.updated_by, updated_at = clock_timestamp();
  insert into public.audit_events (operation_id, operation, project_id, actor_id, changes)
  values (p_operation_id, 'document.settings', p_project, auth.uid(), jsonb_build_object(
    'kind', p_kind, 'revision', coalesce(v_now, 0) + 1, 'actor_name', public.profile_name(auth.uid())));
  return coalesce(v_now, 0) + 1;
end;
$$;

-- Sumber resmi satu dokumen: periode dan kontraknya. Kosong bila belum resmi.
create function public.publication_source(p_project uuid, p_kind public.document_kind, p_source uuid)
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
  select (select count(*) from public.measurement_periods m
      where m.project_id = p_project and m.active_approval_id is not null and not exists (
        select 1 from generate_series(1, m.week_no) n where not exists (
          select 1 from public.measurement_periods x where x.project_id = p_project
            and x.week_no = n and x.active_approval_id is not null)))::text, v.id
  from (select e.id from public.effective_contract_versions(p_project) e
    order by e.version_no desc limit 1) v
  where p_kind = 'jadwal' and v.id = p_source;
$$;

-- EX-03 • Arsipkan dokumen resmi. Berkas sudah diunggah server ke bucket tertutup.
create function public.publish_document(
  p_id uuid, p_project uuid, p_kind public.document_kind, p_period text, p_source uuid,
  p_expected_revision integer, p_settings_revision integer, p_template text, p_file_name text,
  p_xlsx_sha256 text, p_pdf_sha256 text, p_reason text
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_no integer;
  v_source record;
  v_settings public.document_settings;
  v_diff numeric;
begin
  -- Team Leader aktif pada proyek aktif, satu keputusan pada satu waktu.
  perform public.begin_report_decision(p_project);
  select b.revision_no into v_no from public.publications b where b.id = p_id and b.project_id = p_project;
  if found then
    return v_no;
  end if;
  select coalesce(max(b.revision_no), 0) into v_no from public.publications b
  where b.project_id = p_project and b.kind = p_kind and b.period = p_period;
  if p_id is null or v_no is distinct from p_expected_revision then
    raise exception 'Dokumen ini sudah diterbitkan ulang. Muat ulang halaman.' using errcode = '40001';
  end if;
  select s.* into v_source from public.publication_source(p_project, p_kind, p_source) s;
  if v_source.version_id is null or v_source.period is distinct from p_period then
    raise exception 'Sumber dokumen berubah atau belum disahkan. Muat ulang halaman.' using errcode = '40001';
  end if;
  select s.* into v_settings from public.document_settings s where s.project_id = p_project and s.kind = p_kind;
  if v_settings.revision is null or v_settings.revision is distinct from p_settings_revision then
    raise exception 'Kop dan pejabat belum diisi atau baru diubah. Muat ulang halaman.' using errcode = '40001';
  end if;
  if p_kind <> 'harian' then
    v_diff := public.contract_value_difference(v_source.version_id);
    -- Nilai resmi tersimpan dua desimal; selisih di bawah satu sen bukan perbedaan.
    if v_diff is null or abs(v_diff) >= 0.01 then
      raise exception 'Nilai kontrak tidak sama dengan hasil hitung RAB dan pajak. Keluaran resmi ditahan.'
        using errcode = '22023';
    end if;
  end if;
  if (select count(*) from storage.objects o where o.bucket_id = 'dokumen-terbit'
    and o.name in (p_project || '/' || p_id || '.xlsx', p_project || '/' || p_id || '.pdf')) <> 2 then
    raise exception 'Berkas dokumen belum tersimpan. Coba lagi.' using errcode = '22023';
  end if;
  v_no := v_no + 1;
  insert into public.publications (id, project_id, kind, period, revision_no, source_id, contract_version_id,
    template_version, settings, file_name, xlsx_sha256, pdf_sha256, reason, issued_by, issued_name)
  values (p_id, p_project, p_kind, p_period, v_no, p_source, v_source.version_id, p_template,
    v_settings.content, p_file_name, p_xlsx_sha256, p_pdf_sha256,
    case when v_no > 1 then public.require_reason(p_reason) end, auth.uid(), public.profile_name(auth.uid()));
  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (p_id, 'document.issue', p_project, auth.uid(), case when v_no > 1 then btrim(p_reason) end,
    jsonb_build_object('kind', p_kind, 'period', p_period, 'revision_no', v_no, 'source_id', p_source,
      'actor_name', public.profile_name(auth.uid())));
  return v_no;
end;
$$;

-- ---- Berkas ---- Hanya server yang menulis; klien tidak punya kebijakan tulis.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('dokumen-logo', 'dokumen-logo', false, 1048576, array['image/jpeg', 'image/png']),
  ('dokumen-terbit', 'dokumen-terbit', false, 52428800, array['application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);

create function public.can_read_document_file(p_bucket text, p_path text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_part text[];
begin
  v_part := regexp_match(p_path,
    '^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.(?:pdf|xlsx|png|jpg)$');
  if v_part is null then
    return false;
  end if;
  if p_bucket = 'dokumen-terbit' then
    return (public.is_admin() or public.has_project_role(v_part[1]::uuid))
      and exists (select 1 from public.publications b
        where b.id = v_part[2]::uuid and b.project_id = v_part[1]::uuid);
  end if;
  return public.is_admin() or public.has_project_role(v_part[1]::uuid,
    array['team_leader', 'inspector', 'engineer']::public.project_role[]);
end;
$$;
create policy dokumen_select on storage.objects for select to authenticated
  using (bucket_id in ('dokumen-logo', 'dokumen-terbit') and public.can_read_document_file(bucket_id, name));

revoke execute on function public.can_edit_documents(uuid), public.contract_value_difference(uuid),
  public.get_document_context(uuid), public.get_approved_reports(uuid, date, date),
  public.save_document_settings(uuid, uuid, public.document_kind, integer, jsonb),
  public.publication_source(uuid, public.document_kind, uuid),
  public.publish_document(uuid, uuid, public.document_kind, text, uuid, integer, integer, text, text, text, text, text),
  public.can_read_document_file(text, text)
  from public, anon, authenticated;
grant execute on function public.get_document_context(uuid),
  public.get_approved_reports(uuid, date, date),
  public.save_document_settings(uuid, uuid, public.document_kind, integer, jsonb),
  public.publish_document(uuid, uuid, public.document_kind, text, uuid, integer, integer, text, text, text, text, text),
  public.can_read_document_file(text, text) to authenticated;
