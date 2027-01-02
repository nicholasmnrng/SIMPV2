-- K5.9 • Ketentuan pembulatan nilai kontrak (kebijakan sementara pengguna 2027-01-02,
-- belum disahkan kantor). Nilai resmi, hasil hitung dan penyesuaian pembulatan dipisahkan.
-- Ketentuan dicatat per versi kontrak, tidak ada bawaan dan tidak diwariskan ke versi baru.
-- Volume, harga, bobot, versi kontrak dan dokumen terbit tidak diubah.

create table public.contract_rounding_rules (
  -- ID dibuat pemanggil: kirim ulang dengan ID sama tidak mencatat dua kali.
  id uuid primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  contract_version_id uuid not null,
  revision_no integer not null check (revision_no >= 1),
  -- Kosong = ketentuan dicabut.
  method text check (method in ('turun', 'terdekat', 'naik')),
  unit integer check (unit in (1, 10, 100, 1000, 10000, 100000, 1000000)),
  -- Pasal atau dokumen kontrak yang menetapkan pembulatan.
  basis text check (length(btrim(basis)) between 3 and 300),
  reason text check (length(btrim(reason)) between 3 and 500),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.profiles (id) on delete set null,
  created_name text not null,
  constraint rounding_complete check (num_nonnulls(method, unit, basis) in (0, 3)),
  constraint rounding_first check (revision_no > 1 or method is not null),
  constraint rounding_reason check (revision_no = 1 or reason is not null),
  unique (contract_version_id, revision_no),
  foreign key (contract_version_id, project_id) references public.contract_versions (id, project_id)
    deferrable initially deferred
);
create trigger contract_rounding_rules_guard before insert or update or delete on public.contract_rounding_rules
  for each row execute function public.guard_contract_write();
-- Dibaca dan ditulis hanya lewat fungsi; ketentuan lama tidak pernah diubah.
alter table public.contract_rounding_rules enable row level security;
revoke all on public.contract_rounding_rules from anon, authenticated;
revoke update on public.contract_rounding_rules from service_role;

-- Ketentuan yang dipakai saat terbit. Terbitan lama tetap kosong.
alter table public.publications add column rounding_rule_id uuid
  references public.contract_rounding_rules (id) deferrable initially deferred;

-- Pembulatan eksak ke kelipatan `p_unit` rupiah; nilai tepat di tengah dibulatkan ke atas.
create function public.round_contract_total(p_total numeric, p_method text, p_unit integer) returns numeric
language sql immutable set search_path = '' as $$
  select p_total - mod(p_total, p_unit) + case
    when p_method = 'naik' and mod(p_total, p_unit) > 0 then p_unit
    when p_method = 'terdekat' and mod(p_total, p_unit) * 2 >= p_unit then p_unit
    else 0 end;
$$;

-- Rincian nilai satu versi. `applied`: ada selisih dan hasil hitung (termasuk pajak) yang
-- dibulatkan menurut ketentuan terakhir tepat sama dengan nilai resmi. Bukan toleransi.
create function public.contract_value_parts(p_version uuid)
returns table (work numeric, tax numeric, total numeric, official numeric, difference numeric,
  rule_id uuid, rule_no integer, method text, unit integer, basis text, rounded numeric, applied boolean)
language sql stable set search_path = '' as $$
  select w.work, w.total - w.work, w.total, w.official, w.official - w.total,
    case when r.method is not null then r.id end, coalesce(r.revision_no, 0), r.method, r.unit, r.basis, x.rounded,
    coalesce(abs(w.official - w.total) >= 0.01 and x.rounded = w.official, false)
  from (
    select v.id, v.official_value official, s.work, s.work * (1 + v.tax_rate / 100) total
    from public.contract_versions v
    cross join lateral (select sum(i.volume * i.unit_price) work from public.item_versions i
      where i.contract_version_id = v.id and i.kind = 'item') s
    where v.id = p_version) w
  left join lateral (select q.* from public.contract_rounding_rules q
    where q.contract_version_id = w.id order by q.revision_no desc limit 1) r on true
  cross join lateral (select public.round_contract_total(w.total, r.method, r.unit) rounded) x;
$$;

-- Nilai setiap versi kontrak beserta ketentuan dan riwayatnya, untuk tim internal.
create function public.get_contract_values(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_admin() or public.has_project_role(p_project,
    array['team_leader', 'inspector', 'engineer']::public.project_role[])) then
    raise exception 'Nilai kontrak hanya untuk tim internal proyek.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'can_edit', public.can_edit_documents(p_project),
    'versions', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', v.id, 'label', v.label, 'version_no', v.version_no, 'tax_label', v.tax_label,
        'tax_rate', v.tax_rate::text, 'work', n.work::text, 'tax', n.tax::text, 'total', n.total::text,
        'official', n.official::text, 'difference', n.difference::text, 'matches', coalesce(abs(n.difference) < 0.01, false), 'rule_no', n.rule_no,
        'method', n.method, 'unit', n.unit, 'basis', n.basis, 'rounded', n.rounded::text, 'applied', n.applied,
        'history', (select coalesce(jsonb_agg(jsonb_build_object('no', r.revision_no, 'method', r.method,
            'unit', r.unit, 'basis', r.basis, 'reason', r.reason, 'at', r.created_at, 'by', r.created_name)
            order by r.revision_no desc), '[]'::jsonb)
          from public.contract_rounding_rules r where r.contract_version_id = v.id)
      ) order by v.version_no desc), '[]'::jsonb)
      from public.contract_versions v cross join lateral public.contract_value_parts(v.id) n
      where v.project_id = p_project));
end;
$$;

-- Catat, ganti atau cabut (p_method kosong) ketentuan pembulatan satu versi kontrak.
create function public.save_contract_rounding(
  p_id uuid, p_version uuid, p_expected_revision integer, p_method text, p_unit integer, p_basis text, p_reason text
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_project uuid;
  v_no integer;
  v_method text := nullif(btrim(p_method), '');
begin
  select v.project_id into v_project from public.contract_versions v where v.id = p_version;
  if v_project is null or not public.can_edit_documents(v_project) then
    raise exception 'Hanya Administrator atau Team Leader yang mencatat pembulatan.' using errcode = '42501';
  end if;
  -- Kunci yang sama dengan penerbitan dokumen.
  perform pg_advisory_xact_lock(hashtextextended('simp.report.' || v_project::text, 0));
  select r.revision_no into v_no from public.contract_rounding_rules r
  where r.id = p_id and r.contract_version_id = p_version;
  if found then
    return v_no;
  end if;
  select coalesce(max(r.revision_no), 0) into v_no from public.contract_rounding_rules r
  where r.contract_version_id = p_version;
  if p_id is null or v_no is distinct from p_expected_revision then
    raise exception 'Ketentuan pembulatan sudah diubah pengguna lain. Muat ulang halaman.' using errcode = '40001';
  end if;
  if v_method is null and (v_no = 0 or (select r.method is null from public.contract_rounding_rules r
      where r.contract_version_id = p_version and r.revision_no = v_no)) then
    raise exception 'Belum ada ketentuan pembulatan yang dapat dicabut.' using errcode = '22023';
  end if;
  if v_method is not null and (v_method not in ('turun', 'terdekat', 'naik')
    or p_unit is null or p_unit not in (1, 10, 100, 1000, 10000, 100000, 1000000)) then
    raise exception 'Pilih cara dan kelipatan pembulatan sesuai kontrak.' using errcode = '22023';
  end if;
  if v_method is not null and length(btrim(coalesce(p_basis, ''))) not between 3 and 300 then
    raise exception 'Tulis pasal atau dokumen dasar pembulatan, 3 sampai 300 karakter.' using errcode = '22023';
  end if;
  v_no := v_no + 1;
  insert into public.contract_rounding_rules (id, project_id, contract_version_id, revision_no, method, unit,
    basis, reason, created_by, created_name)
  values (p_id, v_project, p_version, v_no, v_method, case when v_method is not null then p_unit end,
    case when v_method is not null then btrim(p_basis) end,
    case when v_no > 1 then public.require_reason(p_reason) end, auth.uid(), public.profile_name(auth.uid()));
  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (p_id, 'contract.rounding', v_project, auth.uid(), case when v_no > 1 then btrim(p_reason) end,
    jsonb_build_object('contract_version_id', p_version, 'label',
      (select v.label from public.contract_versions v where v.id = p_version), 'revision_no', v_no,
      'method', v_method, 'unit', case when v_method is not null then p_unit end,
      'basis', case when v_method is not null then btrim(p_basis) end,
      'actor_name', public.profile_name(auth.uid())));
  return v_no;
end;
$$;

-- Seperti T12, ditambah ketentuan pembulatan.
create or replace function public.get_document_context(p_project uuid) returns jsonb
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
        'difference', case when v_internal then n.difference::text end,
        'rounding', case when v_internal and n.rule_id is not null then jsonb_build_object(
          'rule_id', n.rule_id, 'method', n.method, 'unit', n.unit, 'basis', n.basis,
          'rounded', n.rounded::text, 'applied', n.applied) end)), '[]'::jsonb)
      from public.effective_contract_versions(p_project) v
      cross join lateral public.contract_value_parts(v.id) n),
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

-- EX-03 • Seperti T12; selisih diterima hanya bila ketentuan pembulatannya terpenuhi.
-- `p_rounding`: ketentuan yang tercetak pada berkas, harus masih berlaku.
drop function public.publish_document(uuid, uuid, public.document_kind, text, uuid, integer, integer, text, text,
  text, text, text);
create function public.publish_document(
  p_id uuid, p_project uuid, p_kind public.document_kind, p_period text, p_source uuid,
  p_expected_revision integer, p_settings_revision integer, p_template text, p_file_name text,
  p_xlsx_sha256 text, p_pdf_sha256 text, p_reason text, p_rounding uuid default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_no integer;
  v_source record;
  v_settings public.document_settings;
  v_value record;
  v_rule uuid;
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
    select n.* into v_value from public.contract_value_parts(v_source.version_id) n;
    -- Nilai resmi tersimpan dua desimal; selisih di bawah satu sen bukan perbedaan.
    -- Selain itu hanya ketentuan pembulatan tercatat yang hasilnya tepat sama.
    if not (coalesce(abs(v_value.difference) < 0.01, false) or v_value.applied) then
      raise exception 'Nilai kontrak tidak sama dengan hasil hitung RAB dan pajak. Keluaran resmi ditahan.'
        using errcode = '22023';
    end if;
    v_rule := case when v_value.applied then v_value.rule_id end;
    if v_rule is distinct from p_rounding then
      raise exception 'Ketentuan pembulatan baru diubah. Muat ulang halaman.' using errcode = '40001';
    end if;
  end if;
  if (select count(*) from storage.objects o where o.bucket_id = 'dokumen-terbit'
    and o.name in (p_project || '/' || p_id || '.xlsx', p_project || '/' || p_id || '.pdf')) <> 2 then
    raise exception 'Berkas dokumen belum tersimpan. Coba lagi.' using errcode = '22023';
  end if;
  v_no := v_no + 1;
  insert into public.publications (id, project_id, kind, period, revision_no, source_id, contract_version_id,
    template_version, settings, file_name, xlsx_sha256, pdf_sha256, reason, issued_by, issued_name,
    rounding_rule_id)
  values (p_id, p_project, p_kind, p_period, v_no, p_source, v_source.version_id, p_template,
    v_settings.content, p_file_name, p_xlsx_sha256, p_pdf_sha256,
    case when v_no > 1 then public.require_reason(p_reason) end, auth.uid(), public.profile_name(auth.uid()),
    v_rule);
  insert into public.audit_events (operation_id, operation, project_id, actor_id, reason, changes)
  values (p_id, 'document.issue', p_project, auth.uid(), case when v_no > 1 then btrim(p_reason) end,
    jsonb_build_object('kind', p_kind, 'period', p_period, 'revision_no', v_no, 'source_id', p_source,
      'rounding_rule_id', v_rule,
      'actor_name', public.profile_name(auth.uid())));
  return v_no;
end;
$$;

revoke execute on function public.round_contract_total(numeric, text, integer), public.contract_value_parts(uuid),
  public.get_contract_values(uuid),
  public.save_contract_rounding(uuid, uuid, integer, text, integer, text, text),
  public.publish_document(uuid, uuid, public.document_kind, text, uuid, integer, integer, text, text,
    text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.get_contract_values(uuid),
  public.save_contract_rounding(uuid, uuid, integer, text, integer, text, text),
  public.publish_document(uuid, uuid, public.document_kind, text, uuid, integer, integer, text, text,
    text, text, text, uuid) to authenticated;
