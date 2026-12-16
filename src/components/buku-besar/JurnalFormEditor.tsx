'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Lock, Plus, X } from 'lucide-react';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { AlertModal } from '@/components/ui/AlertModal';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { useActiveSatelit } from '@/lib/activeSatelit';

type JurnalDetail = {
  id?: number;
  coa_id: number | '';
  departemen_id: number | '';
  komisi_id: number | '';
  kegiatan_id: number | '';
  posisi: 'Debit' | 'Kredit';
  nominal: number | '';
  keterangan_baris: string;
};

interface JurnalFormEditorProps {
  mode: 'create' | 'edit';
  editId?: number;
  reverseId?: number;
}

export const JurnalFormEditor: React.FC<JurnalFormEditorProps> = ({
  mode,
  editId,
  reverseId,
}) => {
  const router = useRouter();
  const { activeSatelitId } = useActiveSatelit();

  const [authUser, setAuthUser] = useState<any>(null);
  const [coaOptions, setCoaOptions] = useState<any[]>([]);
  const [satelitOptions, setSatelitOptions] = useState<any[]>([]);
  const [vendorOptions, setVendorOptions] = useState<any[]>([]);
  const [komisiOptions, setKomisiOptions] = useState<any[]>([]);
  const [kegiatanOptions, setKegiatanOptions] = useState<any[]>([]);

  const [formData, setFormData] = useState<{
    id: number;
    tanggal_transaksi: string;
    deskripsi: string;
    status: string;
    satelit_id: string;
    vendor_id: string;
  }>({
    id: 0,
    tanggal_transaksi: new Date().toISOString().split('T')[0],
    deskripsi: '',
    status: 'Draft',
    satelit_id: '',
    vendor_id: '',
  });

  const [details, setDetails] = useState<JurnalDetail[]>([
    { coa_id: '', departemen_id: '', komisi_id: '', kegiatan_id: '', posisi: 'Debit', nominal: '', keterangan_baris: '' },
    { coa_id: '', departemen_id: '', komisi_id: '', kegiatan_id: '', posisi: 'Kredit', nominal: '', keterangan_baris: '' },
  ]);
  const autoSyncedRowRef = useRef<number | null>(mode === 'create' && !reverseId ? 1 : null);

  // Quick Add Vendor Modal
  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorCat, setNewVendorCat] = useState('');
  const [newVendorHp, setNewVendorHp] = useState('');
  const [savingVendor, setSavingVendor] = useState(false);

  const [submitState, setSubmitState] = useState<{ status: 'idle' | 'loading' | 'success' | 'error'; message: string }>({
    status: 'idle',
    message: '',
  });
  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    title: string;
    message: React.ReactNode;
    isAlertOnly: boolean;
    onConfirm: () => void;
  }>({ isOpen: false, title: '', message: '', isAlertOnly: false, onConfirm: () => {} });

  const canMultiSatelit = Boolean(
    authUser?.is_super_admin || authUser?.permissions?.includes('multi_satelit_view')
  );

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((auth) => {
        if (auth) {
          setAuthUser(auth);
          if (mode === 'create' && !reverseId) {
            const multi = Boolean(auth.is_super_admin || auth.permissions?.includes('multi_satelit_view'));
            const preferred = multi ? (activeSatelitId || String(auth.satelit_id || '')) : String(auth.satelit_id || '');
            if (preferred) {
              setFormData((prev) => (prev.satelit_id ? prev : { ...prev, satelit_id: preferred }));
            }
          }
        }
      })
      .catch(() => {});
  }, [mode, reverseId, activeSatelitId]);

  // Keep Satelit synced with Topbar switcher on fresh create form (when user hasn't typed yet or multi-satelit switches)
  useEffect(() => {
    if (mode === 'create' && !reverseId && canMultiSatelit && activeSatelitId) {
      setFormData((prev) => ({ ...prev, satelit_id: activeSatelitId }));
    }
  }, [activeSatelitId, canMultiSatelit, mode, reverseId]);

  useEffect(() => {
    fetchOptions();
    if (mode === 'edit' && editId) {
      loadJurnalData(editId);
    } else if (mode === 'create' && reverseId) {
      loadReverseData(reverseId);
    }
  }, [mode, editId, reverseId]);

  const fetchOptions = async () => {
    try {
      const [coaRes, satRes, komRes, kegRes, vndRes] = await Promise.all([
        fetch('/api/buku-besar/coa').then((r) => r.json()).catch(() => ({})),
        fetch('/api/options?type=satelit').then((r) => r.json()).catch(() => ({})),
        fetch('/api/options?type=komisi').then((r) => r.json()).catch(() => ({})),
        fetch('/api/kegiatan?tanggal=All&limit=1000').then((r) => r.json()).catch(() => ({})),
        fetch('/api/buku-besar/vendor').then((r) => r.json()).catch(() => ({})),
      ]);

      if (coaRes.success) {
        setCoaOptions((coaRes.data || []).filter((c: any) => c.tipe_akun === 'Detail' && c.is_active));
      }
      if (satRes.success) {
        const list = satRes.data || [];
        setSatelitOptions(list);
        if (mode === 'create' && !reverseId && list.length > 0) {
          setFormData((prev) => (prev.satelit_id ? prev : { ...prev, satelit_id: String(list[0].id) }));
        }
      }
      if (komRes.success) setKomisiOptions(komRes.data || []);
      if (kegRes.success) {
        const allowedStatuses = ['Akan Datang', 'Ongoing', 'Menunggu LPJ', 'Draft'];
        const filteredKegiatan = (kegRes.data || []).filter(
          (k: any) =>
            !['Selesai', 'Dibatalkan'].includes(k.status_kegiatan) &&
            allowedStatuses.some((s) => k.status_kegiatan?.includes(s) || s.includes(k.status_kegiatan))
        );
        setKegiatanOptions(filteredKegiatan);
      }
      if (vndRes.success) setVendorOptions(vndRes.data || []);
    } catch (e) {
      console.error(e);
    }
  };

  const loadJurnalData = async (id: number) => {
    try {
      const res = await fetch(`/api/buku-besar/jurnal?id=${id}`);
      const json = await res.json();
      if (!json.success) {
        setSubmitState({ status: 'error', message: json.message || 'Jurnal tidak dapat diakses.' });
        return;
      }
      const data = json.data;
      if (data.status === 'Posted') {
        router.push('/buku-besar/jurnal');
        return;
      }
      const fallbackSat = data.satelit_id || data.details?.find((d: any) => d.satelit_id)?.satelit_id || '';
      setFormData({
        id: data.id,
        tanggal_transaksi: String(data.tanggal_transaksi).split('T')[0],
        deskripsi: data.deskripsi || '',
        status: data.status,
        satelit_id: fallbackSat ? String(fallbackSat) : '',
        vendor_id: data.vendor_id ? String(data.vendor_id) : '',
      });
      setDetails(
        (data.details || []).map((d: any) => ({
          id: d.id,
          coa_id: d.coa_id,
          departemen_id: d.departemen_id || '',
          komisi_id: d.komisi_id || '',
          kegiatan_id: d.kegiatan_id || '',
          posisi: d.posisi,
          nominal: parseFloat(d.nominal),
          keterangan_baris: d.keterangan_baris || '',
        }))
      );
      autoSyncedRowRef.current = null;
    } catch (e) {
      console.error(e);
    }
  };

  const loadReverseData = async (id: number) => {
    try {
      const res = await fetch(`/api/buku-besar/jurnal?id=${id}`);
      const json = await res.json();
      if (json.success) {
        const data = json.data;
        const fallbackSat = data.satelit_id || data.details?.find((d: any) => d.satelit_id)?.satelit_id || '';
        setFormData({
          id: 0,
          tanggal_transaksi: new Date().toISOString().split('T')[0],
          deskripsi: `[REVERSAL] Membalik jurnal ${data.nomor_referensi}: ${data.deskripsi}`,
          status: 'Draft',
          satelit_id: fallbackSat ? String(fallbackSat) : '',
          vendor_id: data.vendor_id ? String(data.vendor_id) : '',
        });
        setDetails(
          (data.details || []).map((d: any) => ({
            coa_id: d.coa_id,
            departemen_id: d.departemen_id || '',
            komisi_id: d.komisi_id || '',
            kegiatan_id: d.kegiatan_id || '',
            posisi: d.posisi === 'Debit' ? 'Kredit' : 'Debit',
            nominal: parseFloat(d.nominal),
            keterangan_baris: d.keterangan_baris || '',
          }))
        );
        autoSyncedRowRef.current = null;
      }
    } catch (e) {
      console.error(e);
    }
  };

  const coaSelectOptions = useMemo(
    () =>
      coaOptions.map((c) => ({
        value: String(c.id),
        label: `${c.kode_akun} - ${c.nama_akun}`,
        sublabel: c.kategori_akun || c.saldo_normal || undefined,
      })),
    [coaOptions]
  );

  const vendorSelectOptions = useMemo(
    () =>
      vendorOptions.map((v) => ({
        value: String(v.id),
        label: v.nama_vendor,
        sublabel: [v.kode_vendor, v.kategori, v.no_hp].filter(Boolean).join(' · '),
      })),
    [vendorOptions]
  );

  const headerSatelitNum = formData.satelit_id ? Number(formData.satelit_id) : null;
  const filteredKomisi = useMemo(
    () => (headerSatelitNum ? komisiOptions.filter((k) => Number(k.satelit_id) === headerSatelitNum) : komisiOptions),
    [komisiOptions, headerSatelitNum]
  );

  const totalDebit = details.reduce((sum, row) => (row.posisi === 'Debit' ? sum + (Number(row.nominal) || 0) : sum), 0);
  const totalKredit = details.reduce((sum, row) => (row.posisi === 'Kredit' ? sum + (Number(row.nominal) || 0) : sum), 0);
  const balanceDiff = Math.abs(totalDebit - totalKredit);
  const isBalanced = balanceDiff < 0.01 && totalDebit > 0;

  const handleHeaderSatelitChange = (nextSatelitId: string) => {
    setFormData((prev) => ({ ...prev, satelit_id: nextSatelitId }));
    setDetails((prev) => prev.map((d) => ({ ...d, komisi_id: '', kegiatan_id: '' })));
  };

  const addRow = () => {
    autoSyncedRowRef.current = null;
    const diff = totalDebit - totalKredit;
    const nextPos: 'Debit' | 'Kredit' = diff > 0 ? 'Kredit' : 'Debit';
    const nextNominal: number | '' = Math.abs(diff) > 0 ? Math.abs(diff) : '';
    setDetails((prev) => [
      ...prev,
      { coa_id: '', departemen_id: '', komisi_id: '', kegiatan_id: '', posisi: nextPos, nominal: nextNominal, keterangan_baris: '' },
    ]);
  };

  const duplicateRow = (index: number) => {
    autoSyncedRowRef.current = null;
    const rowToDuplicate = details[index];
    const next = [...details];
    next.splice(index + 1, 0, { ...rowToDuplicate, id: undefined });
    setDetails(next);
  };

  const removeRow = (index: number) => {
    if (details.length <= 2) {
      setAlertModal({
        isOpen: true,
        title: 'Tidak Bisa Dihapus',
        message: 'Minimal harus ada 2 baris transaksi (Debit dan Kredit).',
        isAlertOnly: true,
        onConfirm: () => setAlertModal((prev) => ({ ...prev, isOpen: false })),
      });
      return;
    }
    autoSyncedRowRef.current = null;
    const next = [...details];
    next.splice(index, 1);
    setDetails(next);
  };

  const updateRow = (index: number, field: keyof JurnalDetail, value: any) => {
    setDetails((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };

      if (field === 'komisi_id') {
        next[index].kegiatan_id = '';
      }

      if (field === 'nominal') {
        if (autoSyncedRowRef.current === index) {
          autoSyncedRowRef.current = null;
        }
        // Odoo-style Auto-Balance untuk jurnal 2 baris yang posisinya berlawanan
        if (next.length === 2) {
          const otherIdx = index === 0 ? 1 : 0;
          if (next[index].posisi !== next[otherIdx].posisi) {
            const otherEmpty =
              next[otherIdx].nominal === '' ||
              Number(next[otherIdx].nominal) === 0 ||
              autoSyncedRowRef.current === otherIdx;
            if (otherEmpty) {
              next[otherIdx] = { ...next[otherIdx], nominal: value };
              autoSyncedRowRef.current = otherIdx;
            }
          }
        }
      }

      return next;
    });
  };

  const handleQuickSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVendorName.trim()) return;
    setSavingVendor(true);
    try {
      const res = await fetch('/api/buku-besar/vendor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama_vendor: newVendorName.trim(),
          kategori: newVendorCat.trim() || null,
          no_hp: newVendorHp.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message);
      setVendorOptions((prev) => [...prev, json.data]);
      setFormData((prev) => ({ ...prev, vendor_id: String(json.data.id) }));
      setVendorModalOpen(false);
      setNewVendorName('');
      setNewVendorCat('');
      setNewVendorHp('');
    } catch (err: any) {
      setSubmitState({ status: 'error', message: err?.message || 'Gagal menambah vendor' });
    } finally {
      setSavingVendor(false);
    }
  };

  const handleSubmit = async (saveAsPosted = false) => {
    if (!formData.satelit_id) {
      setSubmitState({ status: 'error', message: 'Satelit pada header jurnal wajib dipilih.' });
      return;
    }
    if (!formData.deskripsi.trim()) {
      setSubmitState({ status: 'error', message: 'Deskripsi umum wajib diisi.' });
      return;
    }
    if (saveAsPosted && !isBalanced) {
      setSubmitState({ status: 'error', message: 'Jurnal yang diposting harus seimbang (Balance)!' });
      return;
    }
    for (let i = 0; i < details.length; i++) {
      if (!details[i].coa_id) {
        setSubmitState({ status: 'error', message: `Baris ${i + 1}: Akun COA belum dipilih` });
        return;
      }
      if (!details[i].nominal || Number(details[i].nominal) <= 0) {
        setSubmitState({ status: 'error', message: `Baris ${i + 1}: Nominal tidak valid` });
        return;
      }
    }

    setSubmitState({ status: 'loading', message: 'Menyimpan transaksi jurnal...' });
    try {
      const selectedSat = satelitOptions.find((s) => String(s.id) === String(formData.satelit_id));
      const payload = {
        id: formData.id || undefined,
        tanggal_transaksi: formData.tanggal_transaksi,
        deskripsi: formData.deskripsi.trim(),
        status: saveAsPosted ? 'Posted' : 'Draft',
        satelit_id: Number(formData.satelit_id),
        satelit_kode: selectedSat?.kode_satelit || 'PST',
        vendor_id: formData.vendor_id ? Number(formData.vendor_id) : null,
        details: details.map((d) => ({
          id: d.id,
          coa_id: parseInt(d.coa_id.toString()),
          satelit_id: Number(formData.satelit_id),
          departemen_id: d.departemen_id ? parseInt(d.departemen_id.toString()) : null,
          komisi_id: d.komisi_id ? parseInt(d.komisi_id.toString()) : null,
          kegiatan_id: d.kegiatan_id ? parseInt(d.kegiatan_id.toString()) : null,
          vendor_id: formData.vendor_id ? Number(formData.vendor_id) : null,
          posisi: d.posisi,
          nominal: Number(d.nominal),
          keterangan_baris: d.keterangan_baris,
        })),
      };

      const res = await fetch('/api/buku-besar/jurnal', {
        method: mode === 'edit' ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        setSubmitState({
          status: 'success',
          message: mode === 'edit' ? 'Transaksi jurnal berhasil diupdate!' : 'Transaksi jurnal berhasil disimpan!',
        });
        setTimeout(() => {
          router.push('/buku-besar/jurnal');
        }, 1200);
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Terjadi kesalahan saat menyimpan' });
      }
    } catch {
      setSubmitState({ status: 'error', message: 'Kesalahan jaringan' });
    }
  };

  const formatRupiah = (angka: string | number) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(Number(angka));

  const lockedSatelitName =
    satelitOptions.find((s) => String(s.id) === String(formData.satelit_id))?.nama_satelit ||
    authUser?.satelit_name ||
    'Satelit Anda';

  return (
    <div className="w-full flex flex-col gap-6 pb-32">
      <SubmitOverlay
        status={submitState.status}
        message={submitState.message}
        onClose={() => setSubmitState({ status: 'idle', message: '' })}
      />
      <AlertModal
        isOpen={alertModal.isOpen}
        title={alertModal.title}
        message={alertModal.message}
        confirmText={alertModal.isAlertOnly ? 'Tutup' : 'Ya, Lanjutkan'}
        cancelText={alertModal.isAlertOnly ? '' : 'Batal'}
        onConfirm={alertModal.onConfirm}
        onCancel={() => setAlertModal((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Header Area */}
      <div className="w-full flex flex-col justify-start items-start gap-4">
        <div className="self-stretch inline-flex justify-start items-center gap-2 text-xs font-medium font-sans leading-4">
          <span className="text-slate-500">Buku Besar &amp; Keuangan</span>
          <span className="text-slate-500 material-icons-round text-[14px]">chevron_right</span>
          <Link href="/buku-besar/jurnal" className="text-slate-500 hover:text-blue-600">
            Daftar Jurnal Umum
          </Link>
          <span className="text-slate-500 material-icons-round text-[14px]">chevron_right</span>
          <span className="text-slate-700 font-bold">
            {mode === 'edit' ? 'Edit Jurnal Umum' : 'Jurnal Umum Baru'}
          </span>
        </div>

        <div className="self-stretch flex flex-wrap justify-between items-end gap-3">
          <div className="inline-flex gap-3 items-center">
            <h1 className="text-slate-900 text-2xl sm:text-3xl font-black font-sans leading-9">
              {mode === 'edit' ? 'Edit Jurnal Umum' : 'Jurnal Umum Baru'}
            </h1>
            <div className="px-3 py-1 bg-amber-100 rounded border border-amber-300 flex items-center gap-1">
              <div className="w-2 h-2 bg-amber-500 rounded-full animate-pulse" />
              <span className="text-amber-800 text-xs font-bold uppercase tracking-wide">DRAFT</span>
            </div>
          </div>
          <div className="text-slate-500 text-xs sm:text-sm font-medium flex gap-1.5 items-center">
            <span className="material-icons-round text-lg text-slate-400">qr_code</span>
            ID:{' '}
            <span className="text-slate-700 font-bold">
              {mode === 'edit' && formData.id ? formData.id : 'Otomatis Terbuat'}
            </span>
          </div>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col">
        {/* Header Metadata (1 Jurnal = 1 Satelit + Vendor + Tanggal + Deskripsi) */}
        <div className="p-5 sm:p-6 border-b border-slate-100 bg-slate-50/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Tanggal Transaksi <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              value={formData.tanggal_transaksi}
              onChange={(e) => setFormData({ ...formData, tanggal_transaksi: e.target.value })}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 outline-none text-xs font-semibold bg-white"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center justify-between">
              <span>
                Satelit (1 Jurnal = 1 Satelit) <span className="text-red-500">*</span>
              </span>
            </label>
            {canMultiSatelit ? (
              <select
                value={formData.satelit_id}
                onChange={(e) => handleHeaderSatelitChange(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 outline-none text-xs font-bold bg-white text-slate-800"
              >
                <option value="">-- Pilih Satelit --</option>
                {satelitOptions.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.nama_satelit}
                  </option>
                ))}
              </select>
            ) : (
              <div className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-100 text-xs font-bold text-slate-700 flex items-center justify-between">
                <span>{lockedSatelitName}</span>
                <Lock className="w-3.5 h-3.5 text-emerald-600" />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Vendor / Rekanan (Opsional)
            </label>
            <SearchableSelect
              options={vendorSelectOptions}
              value={formData.vendor_id}
              onChange={(val) => setFormData({ ...formData, vendor_id: val })}
              placeholder="-- Pilih Vendor --"
              searchPlaceholder="Cari nama atau kode vendor..."
              allowClear
              clearLabel="-- Tanpa Vendor --"
              addNewLabel="+ Tambah Vendor Baru"
              onAddNew={(typed) => {
                setNewVendorName(typed);
                setVendorModalOpen(true);
              }}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Deskripsi Umum <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={formData.deskripsi}
              onChange={(e) => setFormData({ ...formData, deskripsi: e.target.value })}
              placeholder="Misal: Biaya Konsumsi Rapat Bulanan"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 outline-none text-xs bg-white"
            />
          </div>
        </div>

        {/* Detail Lines Table */}
        <div className="p-5 sm:p-6 flex-1 overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[980px]">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200">
                <th className="p-3 font-semibold text-slate-700 text-xs uppercase w-10 text-center">#</th>
                <th className="p-3 font-semibold text-slate-700 text-xs uppercase w-80">
                  Akun (COA) <span className="text-red-500">*</span>
                </th>
                <th className="p-3 font-semibold text-slate-700 text-xs uppercase w-52">Komisi &amp; Kegiatan</th>
                <th className="p-3 font-semibold text-slate-700 text-xs uppercase w-48">Keterangan Baris</th>
                <th className="p-3 font-semibold text-slate-700 text-xs uppercase w-28">Posisi</th>
                <th className="p-3 font-semibold text-slate-700 text-xs uppercase w-44 text-right">
                  Nominal (Rp) <span className="text-red-500">*</span>
                </th>
                <th className="p-3 font-semibold text-slate-700 text-xs uppercase w-20 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {details.map((row, index) => {
                const filteredKegiatan = row.komisi_id
                  ? kegiatanOptions.filter((k) => Number(k.komisi_id) === Number(row.komisi_id))
                  : headerSatelitNum
                  ? kegiatanOptions.filter(
                      (k) => Number(k.satelit_id) === headerSatelitNum || k.satelit_id === 1 || !k.satelit_id
                    )
                  : kegiatanOptions;

                return (
                  <tr key={index} className="border-b border-slate-100 hover:bg-slate-50/70 group">
                    <td className="p-3 text-center text-slate-400 text-xs font-bold">{index + 1}</td>
                    <td className="p-3">
                      <SearchableSelect
                        options={coaSelectOptions}
                        value={row.coa_id ? String(row.coa_id) : ''}
                        onChange={(val) => updateRow(index, 'coa_id', val)}
                        placeholder="-- Cari Kode / Nama Akun --"
                        searchPlaceholder="Ketik kode (mis. 61207) atau nama..."
                      />
                    </td>
                    <td className="p-3 flex flex-col gap-1">
                      <select
                        value={row.komisi_id}
                        onChange={(e) => updateRow(index, 'komisi_id', e.target.value)}
                        className="w-full h-7 px-1.5 rounded border border-slate-200 outline-none text-[11px] bg-slate-50"
                      >
                        <option value="">Semua Komisi</option>
                        {filteredKomisi.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.nama_komisi}
                          </option>
                        ))}
                      </select>
                      <select
                        value={row.kegiatan_id}
                        onChange={(e) => updateRow(index, 'kegiatan_id', e.target.value)}
                        className="w-full h-7 px-1.5 rounded border border-slate-200 outline-none text-[11px] bg-indigo-50 text-indigo-700 font-medium"
                      >
                        <option value="">-- Pilih Kegiatan --</option>
                        {filteredKegiatan.map((kg) => (
                          <option key={kg.id} value={kg.id}>
                            {kg.nama_kegiatan || kg.judul}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-3">
                      <input
                        type="text"
                        value={row.keterangan_baris}
                        onChange={(e) => updateRow(index, 'keterangan_baris', e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 focus:border-indigo-500 outline-none text-xs"
                        placeholder="Catatan spesifik..."
                      />
                    </td>
                    <td className="p-3">
                      <select
                        value={row.posisi}
                        onChange={(e) => updateRow(index, 'posisi', e.target.value as 'Debit' | 'Kredit')}
                        className={`w-full h-9 px-2 rounded-lg border font-bold outline-none text-xs ${
                          row.posisi === 'Debit'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-orange-50 text-orange-700 border-orange-200'
                        }`}
                      >
                        <option value="Debit">Debit</option>
                        <option value="Kredit">Kredit</option>
                      </select>
                    </td>
                    <td className="p-3">
                      <input
                        type="number"
                        value={row.nominal}
                        onChange={(e) => updateRow(index, 'nominal', e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 focus:border-indigo-500 outline-none text-xs text-right font-bold"
                        placeholder="0"
                        min="0"
                      />
                    </td>
                    <td className="p-3 text-center">
                      <div className="flex justify-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => duplicateRow(index)}
                          title="Duplikat Baris"
                          className="w-7 h-7 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 flex items-center justify-center cursor-pointer"
                        >
                          <span className="material-icons-round text-[16px]">content_copy</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeRow(index)}
                          title="Hapus Baris"
                          className="w-7 h-7 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                        >
                          <span className="material-icons-round text-[16px]">delete_outline</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={addRow}
              className="px-4 py-2 border border-dashed border-indigo-300 text-indigo-600 rounded-xl text-xs font-bold hover:bg-indigo-50 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Tambah Baris Kosong {balanceDiff > 0 ? `(Auto Balance ${formatRupiah(balanceDiff)})` : ''}
            </button>
            <span className="text-[11px] text-slate-400">
              Tips Odoo: Pada jurnal 2 baris, nominal sisi lawan terisi otomatis saat Anda mengetik.
            </span>
          </div>
        </div>

        {/* Balance Footer */}
        <div className="p-5 sm:p-6 bg-slate-50 border-t border-slate-200 flex flex-col md:flex-row justify-between items-center gap-5">
          <div className="flex flex-wrap gap-6 bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex flex-col">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Debit</span>
              <span className="text-lg font-extrabold text-blue-700">{formatRupiah(totalDebit)}</span>
            </div>
            <div className="w-px bg-slate-200" />
            <div className="flex flex-col">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Kredit</span>
              <span className="text-lg font-extrabold text-orange-700">{formatRupiah(totalKredit)}</span>
            </div>
            <div className="w-px bg-slate-200" />
            <div className="flex flex-col">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Selisih (Balance)</span>
              <span className={`text-lg font-extrabold ${isBalanced ? 'text-emerald-600' : 'text-rose-600'}`}>
                {formatRupiah(balanceDiff)}
                {isBalanced && totalDebit > 0 && (
                  <span className="material-icons-round text-sm ml-1.5 align-middle">check_circle</span>
                )}
              </span>
            </div>
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => handleSubmit(false)}
              disabled={submitState.status === 'loading'}
              className="px-5 py-2.5 rounded-xl bg-slate-200 text-slate-700 font-bold hover:bg-slate-300 transition-colors disabled:opacity-50 text-xs sm:text-sm cursor-pointer"
            >
              Simpan Draft
            </button>
            <button
              type="button"
              onClick={() => handleSubmit(true)}
              disabled={submitState.status === 'loading' || !isBalanced}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 shadow-md shadow-indigo-200 transition-all disabled:opacity-50 text-xs sm:text-sm flex items-center gap-2 cursor-pointer"
            >
              <span className="material-icons-round text-[18px]">verified</span>
              POSTING JURNAL
            </button>
          </div>
        </div>
      </div>

      {/* Inline Quick Add Vendor Modal */}
      {vendorModalOpen && (
        <div className="fixed inset-0 z-[80] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">Tambah Vendor Baru Cepat</h3>
              <button
                type="button"
                onClick={() => setVendorModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleQuickSaveVendor} className="p-5 space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-600 block mb-1">Nama Vendor / Rekanan *</label>
                <input
                  type="text"
                  required
                  value={newVendorName}
                  onChange={(e) => setNewVendorName(e.target.value)}
                  placeholder="Misal: Depot Sederhana"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Kategori</label>
                  <input
                    type="text"
                    value={newVendorCat}
                    onChange={(e) => setNewVendorCat(e.target.value)}
                    placeholder="Konsumsi / Alat"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">No. HP</label>
                  <input
                    type="text"
                    value={newVendorHp}
                    onChange={(e) => setNewVendorHp(e.target.value)}
                    placeholder="08..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setVendorModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 font-bold hover:bg-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingVendor}
                  className="px-5 py-2 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {savingVendor ? 'Menyimpan...' : 'Simpan & Pilih'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
