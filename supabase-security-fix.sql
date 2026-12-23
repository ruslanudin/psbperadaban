-- Perbaikan keamanan PSB Pesantren Peradaban
-- Jalankan seluruh isi file ini sekali di Supabase > SQL Editor, setelah
-- supabase-schema.sql dan supabase-registration-form-migration.sql.
-- Aman dijalankan ulang. Tidak menghapus data pendaftar.
--
-- Yang ditutup:
-- 1. Pendaftar tidak bisa lagi mengubah kolom role (menjadikan diri admin).
-- 2. Pendaftar tidak bisa membuat formulir dengan status selain draft,
--    dan tidak bisa mengisi kolom milik admin (catatan, jadwal ujian, akun CBT).
-- 3. Dokumen hanya bisa ditambah, diganti, atau dihapus pendaftar selama
--    formulirnya masih draft atau perlu perbaikan, dan hanya untuk formulirnya sendiri.
-- 4. Bucket dokumen hanya menerima JPG, PNG, WEBP, dan PDF.

-- 1. Profil: pendaftar hanya boleh mengubah nama dan nomor WhatsApp.
revoke update on public.profiles from anon, authenticated;
grant update (full_name, whatsapp) on public.profiles to authenticated;

-- 2a. Formulir baru dari pendaftar wajib berstatus draft tanpa isian admin.
drop policy if exists "Applicants create own registration" on public.registrations;
create policy "Applicants create own registration" on public.registrations for insert
with check (
  user_id = auth.uid()
  and status = 'draft'
  and catatan is null
  and tanggal_ujian is null
  and url_ujian is null
  and cbt_username is null
  and cbt_password is null
);

-- 2b. Saat pendaftar mengubah formulirnya, kolom milik admin tidak boleh berubah.
--     Admin (role = admin) dan SQL Editor/service role tetap bebas mengubah.
create or replace function public.protect_registration_admin_columns()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.user_id is distinct from old.user_id
    or new.registration_number is distinct from old.registration_number
    or new.catatan is distinct from old.catatan
    or new.tanggal_ujian is distinct from old.tanggal_ujian
    or new.url_ujian is distinct from old.url_ujian
    or new.cbt_username is distinct from old.cbt_username
    or new.cbt_password is distinct from old.cbt_password
    or new.created_at is distinct from old.created_at then
    raise exception 'Kolom ini hanya dapat diubah oleh panitia.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_registration_admin_columns on public.registrations;
create trigger protect_registration_admin_columns before update on public.registrations
for each row execute procedure public.protect_registration_admin_columns();

-- 2c. Satu akun hanya satu formulir. Dibuat hanya jika belum ada akun ganda,
--     supaya migration tidak gagal pada data lama.
do $$
begin
  if not exists (
    select 1 from public.registrations group by user_id having count(*) > 1
  ) then
    create unique index if not exists registrations_one_per_user on public.registrations (user_id);
  else
    raise notice 'Ada akun dengan lebih dari satu formulir. Indeks satu formulir per akun belum dibuat.';
  end if;
end;
$$;

-- 3a. Tabel dokumen: pisahkan hak baca dan hak ubah.
create or replace function public.registration_is_editable(target_registration uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.registrations r
    where r.id = target_registration
      and r.user_id = auth.uid()
      and r.status in ('draft', 'perlu_perbaikan')
  )
$$;

drop policy if exists "Applicants manage own documents" on public.registration_documents;
drop policy if exists "Applicants read own documents" on public.registration_documents;
drop policy if exists "Applicants add own documents" on public.registration_documents;
drop policy if exists "Applicants change own documents" on public.registration_documents;
drop policy if exists "Applicants delete own documents" on public.registration_documents;
drop policy if exists "Admins manage documents" on public.registration_documents;

create policy "Applicants read own documents" on public.registration_documents for select
using (user_id = auth.uid() or public.is_admin());

create policy "Applicants add own documents" on public.registration_documents for insert
with check (
  user_id = auth.uid()
  and public.registration_is_editable(registration_id)
  and file_path like auth.uid()::text || '/' || registration_id::text || '/%'
);

create policy "Applicants change own documents" on public.registration_documents for update
using (user_id = auth.uid() and public.registration_is_editable(registration_id))
with check (
  user_id = auth.uid()
  and public.registration_is_editable(registration_id)
  and file_path like auth.uid()::text || '/' || registration_id::text || '/%'
);

create policy "Applicants delete own documents" on public.registration_documents for delete
using (user_id = auth.uid() and public.registration_is_editable(registration_id));

create policy "Admins manage documents" on public.registration_documents for all
using (public.is_admin()) with check (public.is_admin());

-- 3b. Storage: berkas disimpan di <user_id>/<registration_id>/...
--     Pendaftar hanya boleh menulis atau menghapus selama formulir masih bisa diubah.
create or replace function public.storage_path_is_editable(object_name text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.registrations r
    where r.user_id = auth.uid()
      and auth.uid()::text = (storage.foldername(object_name))[1]
      and r.id::text = (storage.foldername(object_name))[2]
      and r.status in ('draft', 'perlu_perbaikan')
  )
$$;

drop policy if exists "Applicants upload own documents" on storage.objects;
create policy "Applicants upload own documents" on storage.objects for insert
with check (bucket_id = 'registration-documents' and public.storage_path_is_editable(name));

drop policy if exists "Applicants update own documents" on storage.objects;
create policy "Applicants update own documents" on storage.objects for update
using (bucket_id = 'registration-documents' and public.storage_path_is_editable(name))
with check (bucket_id = 'registration-documents' and public.storage_path_is_editable(name));

drop policy if exists "Applicants delete own documents" on storage.objects;
create policy "Applicants delete own documents" on storage.objects for delete
using (bucket_id = 'registration-documents' and public.storage_path_is_editable(name));

-- 4. Jenis berkas yang diterima bucket.
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    file_size_limit = 1572864
where id = 'registration-documents';

notify pgrst, 'reload schema';
