'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { AlertModal } from '@/components/ui/AlertModal';
import {
  fetchKasBankMasterData,
  formatRupiah,
  formatTanggalId,
  KasBankDetailModal,
  KasBankFilterBar,
  KasBankFilterState,
  KasBankMasterData,
  KasBankNavTabs,
  KasBankStatusBadge,
  KasBankTransaksiItem,
  KasBankVoidModal,
} from '@/components/kas-bank/KasBankShared';

const EMPTY_FILTER: KasBankFilterState = {
  search: '',
  status: '',
  akun_kas_coa_id: '',
  satelit_id: '',
  start_date: '',
  end_date: '',
};

export default function KasBankTransferPage() {
  const [master, setMaster] = useState<KasBankMasterData>({
    allCoas: [],
    kasBankCoas: [],
    satelitList: [],
    departemenList: [],
    komisiList: [],
    kegiatanList: [],
    canManage: false,
  });

  const [items, setItems] = useState<KasBankTransaksiItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const limit = 20;
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<KasBankFilterState>(EMPTY_FILTER);

  // Form states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [tanggalTransaksi, setTanggalTransaksi] = useState(() => new Date().toISOString().slice(0, 10));
  const [akunAsalId, setAkunAsalId] = useState('');
  const [akunTujuanId, setAkunTujuanId] = useState('');
  const [satelitId, setSatelitId] = useState('');
  const [pihakTerkait, setPihakTerkait] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [nominal, setNominal] = useState('');

  const [detailItem, setDetailItem] = useState<KasBankTransaksiItem | null>(null);
  const [voidItem, setVoidItem] = useState<KasBankTransaksiItem | null>(null);
  const [submitState, setSubmitState] = useState<{
    status: 'idle' | 'loading' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    title: string;
    message: React.ReactNode;
    variant: 'primary' | 'danger';
    confirmText: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    variant: 'primary',
    confirmText: 'Konfirmasi',
    onConfirm: () => {},
  });

  useEffect(() => {
    let active = true;
    fetchKasBankMasterData().then((data) => {
      if (active) setMaster(data);
    });
    return () => {
      active = false;
    };
  }, []);

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        jenis: 'TRANSFER',
        limit: String(limit),
        offset: String(offset),
      });
      if (filters.search.trim()) qs.set('search', filters.search.trim());
      if (filters.status) qs.set('status', filters.status);
      if (filters.akun_kas_coa_id) qs.set('akun_kas_coa_id', filters.akun_kas_coa_id);
      if (filters.satelit_id) qs.set('satelit_id', filters.satelit_id);
      if (filters.start_date) qs.set('start_date', filters.start_date);
      if (filters.end_date) qs.set('end_date', filters.end_date);

      const res = await fetch(`/api/kas-bank/transaksi?${qs.toString()}`);
      const json = await res.json();
      if (json.success) {
        setItems(json.data || []);
        setTotal(json.meta?.total ?? 0);
      }
    } catch (e) {
      console.error('[KasBankTransfer] fetch error:', e);
    } finally {
      setLoading(false);
    }
  }, [filters, offset]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (active) await loadTransactions();
    };
    run();
    return () => {
      active = false;
    };
  }, [loadTransactions]);

  const tujuanOptions = useMemo(() => {
    return master.kasBankCoas.filter((c) => String(c.id) !== akunAsalId);
  }, [master.kasBankCoas, akunAsalId]);

  const pageSummary = useMemo(() => {
    let postedTotal = 0;
    let postedCount = 0;
    let draftCount = 0;
    for (const item of items) {
      if (item.status === 'Posted') {
        postedCount++;
        postedTotal += Number(item.total_nominal || 0);
      } else if (item.status === 'Draft') {
        draftCount++;
      }
    }
    return { postedTotal, postedCount, draftCount };
  }, [items]);

  const openCreateForm = () => {
    setEditingId(null);
    setTanggalTransaksi(new Date().toISOString().slice(0, 10));
    const first = master.kasBankCoas[0] ? String(master.kasBankCoas[0].id) : '';
    const second = master.kasBankCoas[1] ? String(master.kasBankCoas[1].id) : '';
    setAkunAsalId(first);
    setAkunTujuanId(second);
    setSatelitId('');
    setPihakTerkait('');
    setKeterangan('');
    setNominal('');
    setIsFormOpen(true);
  };

  const openEditForm = (item: KasBankTransaksiItem) => {
    setDetailItem(null);
    setEditingId(item.id);
    setTanggalTransaksi(String(item.tanggal_transaksi).slice(0, 10));
    setAkunAsalId(String(item.akun_kas_coa_id));
    setAkunTujuanId(item.akun_tujuan_coa_id ? String(item.akun_tujuan_coa_id) : '');
    setSatelitId(item.satelit_id ? String(item.satelit_id) : '');
    setPihakTerkait(item.pihak_terkait || '');
    setKeterangan(item.keterangan || '');
    setNominal(String(item.total_nominal || ''));
    setIsFormOpen(true);
  };

  const handleSave = async (targetStatus: 'Draft' | 'Posted') => {
    if (!akunAsalId) {
      setSubmitState({ status: 'error', message: 'Akun Kas/Bank Asal wajib dipilih.' });
      return;
    }
    if (!akunTujuanId) {
      setSubmitState({ status: 'error', message: 'Akun Kas/Bank Tujuan wajib dipilih.' });
      return;
    }
    if (akunAsalId === akunTujuanId) {
      setSubmitState({
        status: 'error',
        message: 'Akun Kas/Bank Asal dan Tujuan tidak boleh sama.',
      });
      return;
    }
    const nominalNum = Number(nominal);
    if (!nominalNum || nominalNum <= 0) {
      setSubmitState({ status: 'error', message: 'Nominal transfer harus lebih dari 0.' });
      return;
    }

    setSubmitState({
      status: 'loading',
      message: targetStatus === 'Posted' ? 'Menyimpan & memposting Transfer...' : 'Menyimpan Draft...',
    });

    try {
      const payload = {
        ...(editingId ? { id: editingId } : {}),
        jenis: 'TRANSFER',
        tanggal_transaksi: tanggalTransaksi,
        akun_kas_coa_id: Number(akunAsalId),
        akun_tujuan_coa_id: Number(akunTujuanId),
        satelit_id: satelitId ? Number(satelitId) : null,
        pihak_terkait: pihakTerkait.trim() || null,
        keterangan: keterangan.trim() || null,
        total_nominal: nominalNum,
        rincian_baris: [],
        status: targetStatus,
      };

      const res = await fetch('/api/kas-bank/transaksi', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        setIsFormOpen(false);
        setSubmitState({ status: 'success', message: json.message || 'Transfer berhasil disimpan' });
        await loadTransactions();
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal menyimpan transfer' });
      }
    } catch {
      setSubmitState({ status: 'error', message: 'Kesalahan jaringan' });
    }
  };

  const handlePostDraft = (item: KasBankTransaksiItem) => {
    setAlertModal({
      isOpen: true,
      title: `Posting Transfer ${item.nomor_dokumen}`,
      message: `Posting transfer sebesar ${formatRupiah(item.total_nominal)} dari ${item.akun_kas_nama} ke ${item.akun_tujuan_nama}?`,
      variant: 'primary',
      confirmText: 'Ya, Posting',
      onConfirm: async () => {
        setAlertModal((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: 'Memposting transfer ke Jurnal...' });
        try {
          const res = await fetch(`/api/kas-bank/transaksi/${item.id}/post`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'post' }),
          });
          const json = await res.json();
          if (json.success) {
            setDetailItem(null);
            setSubmitState({ status: 'success', message: json.message });
            await loadTransactions();
          } else {
            setSubmitState({ status: 'error', message: json.message || 'Gagal memposting transfer' });
          }
        } catch {
          setSubmitState({ status: 'error', message: 'Kesalahan jaringan' });
        }
      },
    });
  };

  const handleDeleteDraft = (item: KasBankTransaksiItem) => {
    setAlertModal({
      isOpen: true,
      title: `Hapus Draft ${item.nomor_dokumen}`,
      message: 'Draft transfer ini akan dihapus permanen. Lanjutkan?',
      variant: 'danger',
      confirmText: 'Hapus Draft',
      onConfirm: async () => {
        setAlertModal((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: 'Menghapus draft...' });
        try {
          const res = await fetch(`/api/kas-bank/transaksi?id=${item.id}`, { method: 'DELETE' });
          const json = await res.json();
          if (json.success) {
            setDetailItem(null);
            setSubmitState({ status: 'success', message: json.message });
            await loadTransactions();
          } else {
            setSubmitState({ status: 'error', message: json.message || 'Gagal menghapus draft' });
          }
        } catch {
          setSubmitState({ status: 'error', message: 'Kesalahan jaringan' });
        }
      },
    });
  };

  const handleConfirmVoid = async (reason: string) => {
    if (!voidItem) return;
    const target = voidItem;
    setVoidItem(null);
    setSubmitState({ status: 'loading', message: 'Memproses Void & Jurnal Pembalik...' });
    try {
      const res = await fetch(`/api/kas-bank/transaksi/${target.id}/post`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'void', reason }),
      });
      const json = await res.json();
      if (json.success) {
        setDetailItem(null);
        setSubmitState({ status: 'success', message: json.message });
        await loadTransactions();
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal memproses Void' });
      }
    } catch {
      setSubmitState({ status: 'error', message: 'Kesalahan jaringan' });
    }
  };

  return (
    <div className="w-full max-w-[1280px] mx-auto flex flex-col gap-5 pb-20">
      <SubmitOverlay
        status={submitState.status}
        message={submitState.message}
        onClose={() => setSubmitState({ status: 'idle', message: '' })}
      />
      <AlertModal
        isOpen={alertModal.isOpen}
        title={alertModal.title}
        message={alertModal.message}
        variant={alertModal.variant}
        confirmText={alertModal.confirmText}
        cancelText="Batal"
        onConfirm={alertModal.onConfirm}
        onCancel={() => setAlertModal((p) => ({ ...p, isOpen: false }))}
      />
      <KasBankDetailModal
        item={detailItem}
        onClose={() => setDetailItem(null)}
        canManage={master.canManage}
        onEdit={openEditForm}
        onPost={handlePostDraft}
        onDelete={handleDeleteDraft}
        onVoid={(item) => setVoidItem(item)}
      />
      <KasBankVoidModal
        item={voidItem}
        onClose={() => setVoidItem(null)}
        onConfirm={handleConfirmVoid}
      />

      <KasBankNavTabs />

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="px-2.5 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider border w-fit bg-indigo-100 text-indigo-700 border-indigo-200">
            MUTASI INTERNAL
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">Transfer Antar Kas &amp; Bank</h1>
          <p className="text-sm text-slate-500 max-w-2xl">
            Pemindahan saldo antar rekening Kas dan Bank internal (misal setor tunai ke bank, tarik tunai kas kecil, atau pindah rekening).
          </p>
        </div>

        {master.canManage && (
          <button
            type="button"
            onClick={openCreateForm}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm transition-colors flex items-center gap-2 shrink-0"
          >
            <span className="material-icons-round text-[20px]">swap_horiz</span>
            <span>Buat Transfer Baru</span>
          </button>
        )}
      </div>

      {/* Summary KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Dokumen</div>
          <div className="text-2xl font-black text-slate-900 mt-1">{total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Nominal Transfer Posted (Halaman Ini)
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {formatRupiah(pageSummary.postedTotal)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Posted / Draft (Halaman Ini)
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            <span className="text-emerald-600">{pageSummary.postedCount}</span>
            <span className="text-slate-300 mx-2">/</span>
            <span className="text-amber-600">{pageSummary.draftCount}</span>
          </div>
        </div>
      </div>

      <KasBankFilterBar
        filters={filters}
        onChange={(next) => {
          setOffset(0);
          setFilters(next);
        }}
        onReset={() => {
          setOffset(0);
          setFilters(EMPTY_FILTER);
        }}
        kasBankCoas={master.kasBankCoas}
        satelitList={master.satelitList}
      />

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-4">Tanggal &amp; No. Dokumen</th>
                <th className="p-4">Dari Akun (Kredit)</th>
                <th className="p-4">Ke Akun (Debit)</th>
                <th className="p-4">Keterangan</th>
                <th className="p-4 text-right">Nominal Transfer</th>
                <th className="p-4 text-center">Status</th>
                <th className="p-4 text-center w-40">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400 text-sm">
                    Memuat data transfer...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-500 text-sm">
                    Belum ada transaksi transfer antar Kas &amp; Bank.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50/80 transition-colors">
                    <td className="p-4">
                      <div className="text-sm font-bold text-indigo-700">{item.nomor_dokumen}</div>
                      <div className="text-xs text-slate-500">{formatTanggalId(item.tanggal_transaksi)}</div>
                      {item.jurnal_nomor_referensi && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Jurnal: {item.jurnal_nomor_referensi}
                        </div>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="text-sm font-semibold text-rose-700">{item.akun_kas_nama}</div>
                      <div className="text-xs text-slate-500">{item.akun_kas_kode}</div>
                    </td>
                    <td className="p-4">
                      <div className="text-sm font-semibold text-emerald-700">
                        {item.akun_tujuan_nama || '-'}
                      </div>
                      <div className="text-xs text-slate-500">{item.akun_tujuan_kode || ''}</div>
                    </td>
                    <td className="p-4 max-w-xs">
                      <div className="text-sm text-slate-700 truncate" title={item.keterangan || ''}>
                        {item.keterangan || item.pihak_terkait || '-'}
                      </div>
                      <div className="text-xs text-slate-400">{item.nama_satelit || 'Pusat'}</div>
                    </td>
                    <td className="p-4 text-right text-sm font-black text-slate-900">
                      {formatRupiah(item.total_nominal)}
                    </td>
                    <td className="p-4 text-center">
                      <KasBankStatusBadge status={item.status} isReconciled={item.is_reconciled} />
                    </td>
                    <td className="p-4">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailItem(item)}
                          title="Lihat Detail"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                        >
                          <span className="material-icons-round text-[19px]">visibility</span>
                        </button>
                        {master.canManage && item.status === 'Draft' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditForm(item)}
                              title="Edit Draft"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50"
                            >
                              <span className="material-icons-round text-[19px]">edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePostDraft(item)}
                              title="Posting ke Jurnal"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50"
                            >
                              <span className="material-icons-round text-[19px]">check_circle</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDraft(item)}
                              title="Hapus Draft"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                            >
                              <span className="material-icons-round text-[19px]">delete_outline</span>
                            </button>
                          </>
                        )}
                        {master.canManage && item.status === 'Posted' && !item.is_reconciled && (
                          <button
                            type="button"
                            onClick={() => setVoidItem(item)}
                            title="Void Transfer"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <span className="material-icons-round text-[19px]">block</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden flex flex-col gap-3">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            Memuat data transfer...
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
            Belum ada transaksi transfer antar Kas &amp; Bank.
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col gap-3"
            >
              <div className="flex justify-between items-start gap-2">
                <div>
                  <div className="text-sm font-bold text-indigo-700">{item.nomor_dokumen}</div>
                  <div className="text-xs text-slate-500">{formatTanggalId(item.tanggal_transaksi)}</div>
                </div>
                <KasBankStatusBadge status={item.status} isReconciled={item.is_reconciled} />
              </div>

              <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 text-xs space-y-1">
                <div className="flex items-center gap-1.5 text-rose-700 font-semibold">
                  <span className="material-icons-round text-[15px]">north_east</span>
                  <span>Dari: {item.akun_kas_kode} - {item.akun_kas_nama}</span>
                </div>
                <div className="flex items-center gap-1.5 text-emerald-700 font-semibold">
                  <span className="material-icons-round text-[15px]">south_west</span>
                  <span>Ke: {item.akun_tujuan_kode} - {item.akun_tujuan_nama}</span>
                </div>
              </div>

              {item.keterangan && <div className="text-xs text-slate-600">{item.keterangan}</div>}

              <div className="flex justify-between items-center pt-2 border-t border-slate-100">
                <div className="text-base font-black text-slate-900">
                  {formatRupiah(item.total_nominal)}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDetailItem(item)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold"
                  >
                    Detail
                  </button>
                  {master.canManage && item.status === 'Draft' && (
                    <button
                      type="button"
                      onClick={() => handlePostDraft(item)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold"
                    >
                      Post
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
      {total > limit && (
        <div className="flex justify-between items-center bg-white rounded-xl border border-slate-200 px-4 py-3 text-xs font-semibold text-slate-600">
          <span>
            Menampilkan {offset + 1} - {Math.min(offset + limit, total)} dari {total}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((p) => Math.max(0, p - limit))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={offset + limit >= total}
              onClick={() => setOffset((p) => p + limit)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col">
            <div className="flex justify-between items-center p-5 border-b border-slate-100">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                  {editingId ? 'Edit Draft Transfer Bank' : 'Transfer Antar Kas & Bank Baru'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Akun asal dikredit dan akun tujuan didebit secara otomatis dalam satu jurnal seimbang.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-400"
              >
                <span className="material-icons-round text-[20px]">close</span>
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-4 bg-slate-50/50">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-white p-4 rounded-xl border border-slate-200">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600">
                    Tanggal Transfer <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={tanggalTransaksi}
                    onChange={(e) => setTanggalTransaksi(e.target.value)}
                    className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600">Satelit</label>
                  <select
                    value={satelitId}
                    onChange={(e) => setSatelitId(e.target.value)}
                    className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  >
                    <option value="">Pusat / Umum</option>
                    {master.satelitList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama_satelit}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1 sm:col-span-2">
                  <label className="text-xs font-bold text-rose-700">
                    Dari Akun Kas / Bank Asal (Kredit) <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={akunAsalId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAkunAsalId(val);
                      if (val && val === akunTujuanId) setAkunTujuanId('');
                    }}
                    className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  >
                    <option value="">-- Pilih Akun Asal --</option>
                    {master.kasBankCoas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.kode_akun} - {c.nama_akun}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2 flex justify-center -my-1">
                  <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1">
                    <span className="material-icons-round text-[16px]">arrow_downward</span>
                    Dipindahkan ke
                  </span>
                </div>

                <div className="flex flex-col gap-1 sm:col-span-2">
                  <label className="text-xs font-bold text-emerald-700">
                    Ke Akun Kas / Bank Tujuan (Debit) <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={akunTujuanId}
                    onChange={(e) => setAkunTujuanId(e.target.value)}
                    className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  >
                    <option value="">-- Pilih Akun Tujuan --</option>
                    {tujuanOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.kode_akun} - {c.nama_akun}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600">
                    Nominal Transfer (Rp) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={nominal}
                    onChange={(e) => setNominal(e.target.value)}
                    placeholder="0"
                    className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white text-right font-black focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600">PIC / Referensi Bank</label>
                  <input
                    type="text"
                    value={pihakTerkait}
                    onChange={(e) => setPihakTerkait(e.target.value)}
                    placeholder="Misal: Setoran Bendahara / No. Slip"
                    className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                </div>

                <div className="flex flex-col gap-1 sm:col-span-2">
                  <label className="text-xs font-bold text-slate-600">Keterangan</label>
                  <textarea
                    rows={2}
                    value={keterangan}
                    onChange={(e) => setKeterangan(e.target.value)}
                    placeholder="Catatan keperluan transfer dana..."
                    className="p-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 border-t border-slate-200 bg-white flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
              <div>
                <div className="text-xs font-bold text-slate-400 uppercase">Nominal Transfer</div>
                <div className="text-xl font-black text-slate-900">{formatRupiah(nominal)}</div>
              </div>
              <div className="flex flex-wrap gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-bold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={submitState.status === 'loading'}
                  onClick={() => handleSave('Draft')}
                  className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs sm:text-sm font-bold"
                >
                  Simpan Draft
                </button>
                <button
                  type="button"
                  disabled={submitState.status === 'loading' || Number(nominal) <= 0}
                  onClick={() => handleSave('Posted')}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5"
                >
                  <span className="material-icons-round text-[18px]">verified</span>
                  Simpan &amp; Posting
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
