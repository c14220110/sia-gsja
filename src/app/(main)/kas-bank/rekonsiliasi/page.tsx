'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import {
  fetchKasBankMasterData,
  formatRupiah,
  formatTanggalId,
  KasBankDetailModal,
  KasBankMasterData,
  KasBankNavTabs,
  KasBankTransaksiItem,
} from '@/components/kas-bank/KasBankShared';

interface RekonsiliasiItem extends KasBankTransaksiItem {
  mutasi_posisi: 'Masuk' | 'Keluar';
  mutasi_nominal: number;
}

interface RekonsiliasiSummary {
  akun: {
    id: number;
    kode_akun: string;
    nama_akun: string;
    grup_laporan: string;
    saldo_normal: string;
  };
  saldo_buku: number;
  saldo_buku_kas_bank: number;
  saldo_rekonsiliasi: number;
  total_masuk: number;
  total_keluar: number;
  total_masuk_reconciled: number;
  total_keluar_reconciled: number;
  jumlah_transaksi: number;
  jumlah_reconciled: number;
  jumlah_unreconciled: number;
  selisih_belum_rekonsiliasi: number;
}

export default function KasBankRekonsiliasiPage() {
  const [master, setMaster] = useState<KasBankMasterData>({
    allCoas: [],
    kasBankCoas: [],
    satelitList: [],
    departemenList: [],
    komisiList: [],
    kegiatanList: [],
    canManage: false,
  });

  const [akunKasCoaId, setAkunKasCoaId] = useState<string>('');
  const [satelitId, setSatelitId] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [reconcileStatus, setReconcileStatus] = useState<'all' | 'unreconciled' | 'reconciled'>('all');
  const [statementBalanceInput, setStatementBalanceInput] = useState<string>('');

  const [items, setItems] = useState<RekonsiliasiItem[]>([]);
  const [summary, setSummary] = useState<RekonsiliasiSummary | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);

  const [detailItem, setDetailItem] = useState<KasBankTransaksiItem | null>(null);
  const [submitState, setSubmitState] = useState<{
    status: 'idle' | 'loading' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  useEffect(() => {
    let active = true;
    fetchKasBankMasterData().then((data) => {
      if (!active) return;
      setMaster(data);
      if (data.kasBankCoas.length > 0) {
        const bankPreferred =
          data.kasBankCoas.find((c) => c.kode_akun.startsWith('112')) || data.kasBankCoas[0];
        setAkunKasCoaId(String(bankPreferred.id));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const loadRekonsiliasi = useCallback(async () => {
    if (!akunKasCoaId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        akun_kas_coa_id: akunKasCoaId,
        reconcile_status: reconcileStatus,
      });
      if (startDate) qs.set('start_date', startDate);
      if (endDate) qs.set('end_date', endDate);
      if (satelitId) qs.set('satelit_id', satelitId);

      const res = await fetch(`/api/kas-bank/rekonsiliasi?${qs.toString()}`);
      const json = await res.json();
      if (json.success) {
        setItems(json.data || []);
        setSummary(json.meta?.summary || null);
        setSelectedIds([]);
      }
    } catch (e) {
      console.error('[KasBankRekonsiliasi] fetch error:', e);
    } finally {
      setLoading(false);
    }
  }, [akunKasCoaId, startDate, endDate, satelitId, reconcileStatus]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (active && akunKasCoaId) await loadRekonsiliasi();
    };
    run();
    return () => {
      active = false;
    };
  }, [loadRekonsiliasi, akunKasCoaId]);

  const allSelected = useMemo(() => {
    return items.length > 0 && selectedIds.length === items.length;
  }, [items, selectedIds]);

  const toggleAll = () => {
    if (allSelected) setSelectedIds([]);
    else setSelectedIds(items.map((i) => i.id));
  };

  const toggleRowSelection = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleUpdateReconcile = async (ids: number[], isReconciled?: boolean) => {
    if (ids.length === 0) return;
    setSubmitState({ status: 'loading', message: 'Memperbarui status rekonsiliasi...' });
    try {
      const payload: { ids: number[]; is_reconciled?: boolean } = { ids };
      if (typeof isReconciled === 'boolean') {
        payload.is_reconciled = isReconciled;
      }
      const res = await fetch('/api/kas-bank/rekonsiliasi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        setSubmitState({ status: 'success', message: json.message });
        await loadRekonsiliasi();
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal memperbarui rekonsiliasi' });
      }
    } catch {
      setSubmitState({ status: 'error', message: 'Kesalahan jaringan' });
    }
  };

  const statementVariance = useMemo(() => {
    if (!summary || statementBalanceInput.trim() === '') return null;
    const stmt = Number(statementBalanceInput);
    if (Number.isNaN(stmt)) return null;
    return stmt - summary.saldo_rekonsiliasi;
  }, [summary, statementBalanceInput]);

  return (
    <div className="w-full max-w-[1280px] mx-auto flex flex-col gap-5 pb-20">
      <SubmitOverlay
        status={submitState.status}
        message={submitState.message}
        onClose={() => setSubmitState({ status: 'idle', message: '' })}
      />
      <KasBankDetailModal
        item={detailItem}
        onClose={() => setDetailItem(null)}
        canManage={false}
      />

      <KasBankNavTabs />

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="px-2.5 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider border w-fit bg-sky-100 text-sky-700 border-sky-200">
            REKONSILIASI BANK
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">Rekonsiliasi Kas &amp; Bank</h1>
          <p className="text-sm text-slate-500 max-w-2xl">
            Cocokkan mutasi transaksi Kas &amp; Bank berstatus Posted terhadap mutasi rekening koran bank.
          </p>
        </div>

        {master.canManage && selectedIds.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleUpdateReconcile(selectedIds, true)}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5"
            >
              <span className="material-icons-round text-[18px]">check_circle</span>
              Tandai Rekonsiliasi ({selectedIds.length})
            </button>
            <button
              type="button"
              onClick={() => handleUpdateReconcile(selectedIds, false)}
              className="px-3.5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs sm:text-sm font-bold"
            >
              Batalkan ({selectedIds.length})
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div className="lg:col-span-2 flex flex-col gap-1">
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Pilih Akun Kas / Bank <span className="text-rose-500">*</span>
            </label>
            <select
              value={akunKasCoaId}
              onChange={(e) => setAkunKasCoaId(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-sky-400"
            >
              <option value="">-- Pilih Akun Kas / Bank --</option>
              {master.kasBankCoas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.kode_akun} - {c.nama_akun}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Dari Tanggal
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Status Rekonsiliasi
            </label>
            <select
              value={reconcileStatus}
              onChange={(e) =>
                setReconcileStatus(e.target.value as 'all' | 'unreconciled' | 'reconciled')
              }
              className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-400"
            >
              <option value="all">Semua Posted</option>
              <option value="unreconciled">Belum Rekonsiliasi</option>
              <option value="reconciled">Sudah Rekonsiliasi</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-3 border-t border-slate-100 items-end">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Satelit (Opsional)
            </label>
            <select
              value={satelitId}
              onChange={(e) => setSatelitId(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-400"
            >
              <option value="">Semua Satelit</option>
              {master.satelitList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nama_satelit}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Saldo Rekening Koran (Pembanding, Rp)
            </label>
            <input
              type="number"
              value={statementBalanceInput}
              onChange={(e) => setStatementBalanceInput(e.target.value)}
              placeholder="Masukkan saldo akhir bank..."
              className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setStartDate('');
                setEndDate('');
                setSatelitId('');
                setReconcileStatus('all');
                setStatementBalanceInput('');
              }}
              className="h-10 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5"
            >
              <span className="material-icons-round text-[16px]">restart_alt</span>
              Reset Filter
            </button>
          </div>
        </div>
      </div>

      {/* Balance Summary Cards */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Saldo Buku (General Ledger)
            </div>
            <div className="text-xl font-black text-slate-900 mt-1">
              {formatRupiah(summary.saldo_buku)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {summary.akun.kode_akun} - {summary.akun.nama_akun}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Mutasi Bersih Kas/Bank (Filter)
            </div>
            <div className="text-xl font-black text-slate-900 mt-1">
              {formatRupiah(summary.saldo_buku_kas_bank)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Masuk {formatRupiah(summary.total_masuk)} • Keluar {formatRupiah(summary.total_keluar)}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-sky-200 bg-sky-50/40 p-4 shadow-sm">
            <div className="text-[11px] font-bold text-sky-700 uppercase tracking-wider">
              Saldo Terekonsiliasi
            </div>
            <div className="text-xl font-black text-sky-900 mt-1">
              {formatRupiah(summary.saldo_rekonsiliasi)}
            </div>
            <div className="text-[11px] text-sky-700 mt-1">
              {summary.jumlah_reconciled} dari {summary.jumlah_transaksi} transaksi cocok
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              {statementVariance !== null ? 'Selisih vs Rekening Koran' : 'Outstanding (Belum Rekonsiliasi)'}
            </div>
            {statementVariance !== null ? (
              <>
                <div
                  className={`text-xl font-black mt-1 ${
                    Math.abs(statementVariance) < 0.01 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {formatRupiah(statementVariance)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {Math.abs(statementVariance) < 0.01
                    ? 'Saldo cocok dengan rekening koran'
                    : 'Cek transaksi yang belum dicentang'}
                </div>
              </>
            ) : (
              <>
                <div className="text-xl font-black text-amber-700 mt-1">
                  {formatRupiah(summary.selisih_belum_rekonsiliasi)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {summary.jumlah_unreconciled} transaksi belum direkonsiliasi
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                {master.canManage && (
                  <th className="p-4 w-12 text-center">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                  </th>
                )}
                <th className="p-4">Tanggal &amp; No. Dokumen</th>
                <th className="p-4">Jenis</th>
                <th className="p-4">Pihak / Keterangan</th>
                <th className="p-4 text-right">Mutasi (Masuk/Keluar)</th>
                <th className="p-4 text-center">Status Rekonsiliasi</th>
                <th className="p-4 text-center w-36">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {!akunKasCoaId ? (
                <tr>
                  <td colSpan={master.canManage ? 7 : 6} className="p-10 text-center text-slate-500 text-sm">
                    Pilih Akun Kas/Bank terlebih dahulu untuk melihat daftar rekonsiliasi.
                  </td>
                </tr>
              ) : loading ? (
                <tr>
                  <td colSpan={master.canManage ? 7 : 6} className="p-10 text-center text-slate-400 text-sm">
                    Memuat mutasi transaksi...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={master.canManage ? 7 : 6} className="p-10 text-center text-slate-500 text-sm">
                    Tidak ada transaksi Posted untuk akun dan filter ini.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const checked = selectedIds.includes(item.id);
                  return (
                    <tr
                      key={item.id}
                      className={`border-b border-slate-100 transition-colors ${
                        item.is_reconciled ? 'bg-sky-50/30 hover:bg-sky-50/60' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      {master.canManage && (
                        <td className="p-4 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRowSelection(item.id)}
                            className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                          />
                        </td>
                      )}
                      <td className="p-4">
                        <div className="text-sm font-bold text-indigo-700">{item.nomor_dokumen}</div>
                        <div className="text-xs text-slate-500">{formatTanggalId(item.tanggal_transaksi)}</div>
                      </td>
                      <td className="p-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                            item.mutasi_posisi === 'Masuk'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {item.jenis} ({item.mutasi_posisi})
                        </span>
                      </td>
                      <td className="p-4 max-w-xs">
                        <div className="text-sm font-semibold text-slate-800 truncate">
                          {item.pihak_terkait || (item.jenis === 'TRANSFER' ? `${item.akun_kas_nama} -> ${item.akun_tujuan_nama}` : '-')}
                        </div>
                        <div className="text-xs text-slate-500 truncate">{item.keterangan || '-'}</div>
                      </td>
                      <td
                        className={`p-4 text-right text-sm font-black ${
                          item.mutasi_posisi === 'Masuk' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {item.mutasi_posisi === 'Masuk' ? '+' : '-'}
                        {formatRupiah(Math.abs(item.mutasi_nominal))}
                      </td>
                      <td className="p-4 text-center">
                        {item.is_reconciled ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-700 border border-sky-200 inline-flex items-center gap-1">
                              <span className="material-icons-round text-[13px]">verified</span>
                              Terekonsiliasi
                            </span>
                            {item.reconciled_at && (
                              <span className="text-[10px] text-slate-400 mt-0.5">
                                {formatTanggalId(item.reconciled_at)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            Belum
                          </span>
                        )}
                      </td>
                      <td className="p-4">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailItem(item)}
                            title="Detail Transaksi"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                          >
                            <span className="material-icons-round text-[19px]">visibility</span>
                          </button>
                          {master.canManage && (
                            <button
                              type="button"
                              onClick={() => handleUpdateReconcile([item.id], !item.is_reconciled)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                                item.is_reconciled
                                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                  : 'bg-sky-600 hover:bg-sky-700 text-white'
                              }`}
                            >
                              {item.is_reconciled ? 'Batal' : 'Cocokkan'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden flex flex-col gap-3">
        {!akunKasCoaId ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
            Pilih Akun Kas/Bank terlebih dahulu.
          </div>
        ) : loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            Memuat mutasi transaksi...
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
            Tidak ada transaksi Posted untuk akun dan filter ini.
          </div>
        ) : (
          items.map((item) => {
            const checked = selectedIds.includes(item.id);
            return (
              <div
                key={item.id}
                className={`bg-white rounded-2xl border p-4 shadow-sm flex flex-col gap-3 ${
                  item.is_reconciled ? 'border-sky-200 bg-sky-50/20' : 'border-slate-200'
                }`}
              >
                <div className="flex justify-between items-start gap-2">
                  <div className="flex items-start gap-2.5">
                    {master.canManage && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRowSelection(item.id)}
                        className="mt-1 w-4 h-4 rounded border-slate-300 text-sky-600"
                      />
                    )}
                    <div>
                      <div className="text-sm font-bold text-indigo-700">{item.nomor_dokumen}</div>
                      <div className="text-xs text-slate-500">{formatTanggalId(item.tanggal_transaksi)}</div>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      item.is_reconciled
                        ? 'bg-sky-100 text-sky-700 border-sky-200'
                        : 'bg-amber-100 text-amber-800 border-amber-200'
                    }`}
                  >
                    {item.is_reconciled ? 'Terekonsiliasi' : 'Belum'}
                  </span>
                </div>

                <div className="text-xs text-slate-700">
                  <span className="font-bold">{item.jenis}</span> • {item.pihak_terkait || item.keterangan || '-'}
                </div>

                <div className="flex justify-between items-center pt-2 border-t border-slate-100">
                  <div
                    className={`text-base font-black ${
                      item.mutasi_posisi === 'Masuk' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {item.mutasi_posisi === 'Masuk' ? '+' : '-'}
                    {formatRupiah(Math.abs(item.mutasi_nominal))}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDetailItem(item)}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold"
                    >
                      Detail
                    </button>
                    {master.canManage && (
                      <button
                        type="button"
                        onClick={() => handleUpdateReconcile([item.id], !item.is_reconciled)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                          item.is_reconciled
                            ? 'bg-slate-200 text-slate-800'
                            : 'bg-sky-600 text-white'
                        }`}
                      >
                        {item.is_reconciled ? 'Batal' : 'Cocokkan'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
