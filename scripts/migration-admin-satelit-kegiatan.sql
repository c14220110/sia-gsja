-- Migration: Tambah Permission Modul Kegiatan untuk ADMIN_SATELIT
-- Aman dijalankan berulang kali (idempotent) di Supabase SQL Editor (Staging maupun Production).

BEGIN;

INSERT INTO public.role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM public.role r
JOIN public.permission p ON p.nama_permission IN (
  'kegiatan_view',
  'kegiatan_create',
  'kegiatan_manage',
  'kegiatan_absensi',
  'kegiatan_lpj',
  'kegiatan_pastoral_view',
  'kegiatan_pastoral_manage'
)
WHERE r.nama_role = 'ADMIN_SATELIT'
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
