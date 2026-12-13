"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { CheckCircle2, MapPin } from "lucide-react";
import type { createClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/supabase/pos-types";

type Client = ReturnType<typeof createClient>;
type RecordRow = {
  id: string; user_id: string; branch_id: string; attendance_date: string;
  check_in_at: string; check_out_at: string | null; note: string; photo_path: string | null;
  photo_url?: string | null; latitude: number | null; longitude: number | null;
};
type LeaveRow = {
  id: string; user_id: string; start_date: string; end_date: string;
  reason: string; status: string; review_note: string; created_at: string;
};
type EmployeeRow = { user_id: string; email: string; display_name: string };
type BranchRow = { id: string; name: string };

export default function AttendancePage({ supabase, businessId, branchId, canManage }: {
  supabase: Client; businessId: string; branchId: string; canManage: boolean;
}) {
  const [userId, setUserId] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [employeeNames, setEmployeeNames] = useState<Record<string, string>>({});
  const [branchNames, setBranchNames] = useState<Record<string, string>>({});
  const [photoPreview, setPhotoPreview] = useState("");
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [today, setToday] = useState<RecordRow | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    const id = auth.user?.id ?? "";
    setUserId(id);
    setUserEmail(auth.user?.email ?? "");
    if (!id) return;
    const [{ data: attendance, error: attendanceError }, { data: leaveRows, error: leaveError }, { data: branchRows, error: branchError }] = await Promise.all([
      supabase.from("attendance_records").select("id,user_id,branch_id,attendance_date,check_in_at,check_out_at,note,photo_path,latitude,longitude")
        .eq("business_id", businessId).order("check_in_at", { ascending: false }).limit(canManage ? 200 : 30),
      supabase.from("leave_requests").select("id,user_id,start_date,end_date,reason,status,review_note,created_at")
        .eq("business_id", businessId).order("created_at", { ascending: false }).limit(canManage ? 200 : 30),
      supabase.from("branches").select("id,name").eq("business_id", businessId).order("name"),
    ]);
    if (attendanceError) throw attendanceError;
    if (leaveError) throw leaveError;
    if (branchError) throw branchError;
    setBranchNames(Object.fromEntries(((branchRows ?? []) as BranchRow[]).map((branch) => [branch.id, branch.name])));
    let names: Record<string, string> = {};
    if (canManage) {
      const { data: directory, error: directoryError } = await supabase.rpc("pos_attendance_employee_directory", { p_business_id: businessId });
      if (directoryError) throw directoryError;
      names = Object.fromEntries(((directory ?? []) as EmployeeRow[]).map((employee) => [employee.user_id, employee.display_name ? `${employee.display_name} (${employee.email})` : employee.email || employee.user_id.slice(0, 8)]));
    } else {
      names[id] = auth.user?.email ?? id.slice(0, 8);
    }
    const rows = (attendance ?? []) as RecordRow[];
    if (canManage) {
      const paths = rows.map((row) => row.photo_path).filter((path): path is string => Boolean(path));
      if (paths.length) {
        const { data: signedPhotos, error: photoError } = await supabase.storage.from("ruang-kasir-attendance").createSignedUrls(paths, 3600);
        if (photoError) throw photoError;
        const urls = new Map((signedPhotos ?? []).map((item) => [item.path, item.signedUrl]));
        rows.forEach((row) => { row.photo_url = row.photo_path ? urls.get(row.photo_path) ?? null : null; });
      }
    }
    setEmployeeNames(names);
    setRecords(rows);
    setLeaves((leaveRows ?? []) as LeaveRow[]);
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
    setToday(rows.find((row) => row.user_id === id && row.attendance_date === date) ?? null);
  }, [supabase, businessId, canManage]);

  useEffect(() => { void load().catch((e: unknown) => setError(e instanceof Error ? e.message : "Gagal memuat absensi.")); }, [load]);
  useEffect(() => {
    if (!photo) { setPhotoPreview(""); return; }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function locate() {
    setError("");
    if (!navigator.geolocation) { setError("Browser tidak mendukung GPS."); return; }
    navigator.geolocation.getCurrentPosition(
      (position) => { setLatitude(position.coords.latitude); setLongitude(position.coords.longitude); setMessage("Lokasi berhasil diambil."); },
      () => setError("Lokasi tidak berhasil diambil. Izinkan akses lokasi lalu coba lagi."),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  async function checkIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branchId || !photo) { setError("Pilih foto selfie terlebih dahulu dan pastikan cabang sudah dipilih."); return; }
    if (latitude === null || longitude === null) { setError("Ambil lokasi GPS terlebih dahulu sebelum absen masuk."); return; }
    if (!photo.type.startsWith("image/") || photo.size > 5_000_000) { setError("Foto harus berupa gambar maksimal 5 MB."); return; }
    setBusy(true); setError(""); setMessage("");
    const path = businessId + "/" + userId + "/" + crypto.randomUUID() + "-" + photo.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const uploaded = await supabase.storage.from("ruang-kasir-attendance").upload(path, photo, { contentType: photo.type, upsert: false });
    if (uploaded.error) { setBusy(false); setError(uploaded.error.message); return; }
    const result = await supabase.from("attendance_records").insert({
      business_id: businessId, branch_id: branchId, user_id: userId, note: note.trim(),
      photo_path: path, latitude, longitude,
    }).select("id").single();
    if (result.error) {
      await supabase.storage.from("ruang-kasir-attendance").remove([path]);
      setBusy(false); setError(result.error.message); return;
    }
    setPhoto(null); setNote(""); setLatitude(null); setLongitude(null); setMessage("Absensi masuk berhasil disimpan."); setBusy(false);
    const notification = await supabase.functions.invoke("attendance-owner-notify", { body: { event_type: "attendance_check_in", record_id: result.data.id } });
    if (notification.error || notification.data?.error) setMessage("Absensi tersimpan, tetapi notifikasi Owner belum terkirim: " + (notification.data?.error ?? notification.error?.message ?? "Periksa konfigurasi email."));
    await load();
  }

  async function checkOut() {
    if (!today || today.check_out_at) return;
    setBusy(true); setError(""); setMessage("");
    const result = await supabase.from("attendance_records").update({ check_out_at: new Date().toISOString() })
      .eq("id", today.id).eq("user_id", userId).is("check_out_at", null);
    setBusy(false);
    if (result.error) setError(result.error.message);
    else {
      setMessage("Absensi pulang berhasil dicatat.");
      const notification = await supabase.functions.invoke("attendance-owner-notify", { body: { event_type: "attendance_check_out", record_id: today.id } });
      if (notification.error || notification.data?.error) setMessage("Absensi pulang tersimpan, tetapi notifikasi Owner belum terkirim: " + (notification.data?.error ?? notification.error?.message ?? "Periksa konfigurasi email."));
      await load();
    }
  }

  async function requestLeave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!startDate || !endDate || !reason.trim()) { setError("Tanggal mulai, tanggal selesai, dan alasan wajib diisi."); return; }
    if (endDate < startDate) { setError("Tanggal selesai tidak boleh sebelum tanggal mulai."); return; }
    setBusy(true); setError(""); setMessage("");
    const result = await supabase.from("leave_requests").insert({
      business_id: businessId, user_id: userId, start_date: startDate, end_date: endDate, reason: reason.trim(),
    }).select("id").single();
    setBusy(false);
    if (result.error) setError(result.error.message);
    else {
      setReason(""); setMessage("Pengajuan izin berhasil dikirim.");
      const notification = await supabase.functions.invoke("attendance-owner-notify", { body: { event_type: "leave_requested", record_id: result.data.id } });
      if (notification.error || notification.data?.error) setMessage("Pengajuan izin tersimpan, tetapi notifikasi Owner belum terkirim: " + (notification.data?.error ?? notification.error?.message ?? "Periksa konfigurasi email."));
      await load();
    }
  }

  async function cancelLeave(id: string) {
    if (!window.confirm("Batalkan pengajuan izin ini?")) return;
    setBusy(true); setError("");
    const result = await supabase.from("leave_requests").update({ status: "cancelled" }).eq("id", id).eq("status", "pending");
    setBusy(false);
    if (result.error) setError(result.error.message);
    else { setMessage("Pengajuan izin dibatalkan."); await load(); }
  }

  async function reviewLeave(id: string, status: "approved" | "rejected") {
    const reviewNote = window.prompt(status === "approved" ? "Catatan persetujuan (opsional)" : "Alasan penolakan");
    if (status === "rejected" && !reviewNote?.trim()) return;
    setBusy(true); setError("");
    const result = await supabase.from("leave_requests").update({
      status, reviewed_by: userId, reviewed_at: new Date().toISOString(), review_note: reviewNote?.trim() ?? "",
    }).eq("id", id).eq("status", "pending");
    setBusy(false);
    if (result.error) setError(result.error.message);
    else {
      setMessage("Status pengajuan izin diperbarui.");
      const notification = await supabase.functions.invoke("attendance-owner-notify", { body: { event_type: "leave_reviewed", record_id: id } });
      if (notification.error || notification.data?.error) setMessage("Status izin tersimpan, tetapi email pemberitahuan ke staf belum terkirim: " + (notification.data?.error ?? notification.error?.message ?? "Periksa konfigurasi email."));
      await load();
    }
  }

  const duration = (from: string, to: string) => Math.floor((new Date(to + "T00:00:00").getTime() - new Date(from + "T00:00:00").getTime()) / 86400000) + 1;
  return <div className="pos-page-stack">
    {error && <div className="pos-notice error" role="alert">{error}</div>}
    {message && <div className="pos-notice success" role="status">{message}</div>}
    <div className="pos-operation-grid">
      <section className="pos-panel pos-operation-section">
        <header className="pos-operation-heading"><div><h2>Absensi hari ini</h2><p>{userEmail || "Pegawai"} · Foto selfie dan lokasi perangkat dicatat saat masuk.</p></div><CheckCircle2 size={20}/></header>
        {today ? <div className="pos-operation-summary"><span>Masuk<strong>{formatDateTime(today.check_in_at)}</strong></span><span>Pulang<strong>{today.check_out_at ? formatDateTime(today.check_out_at) : "Belum absen pulang"}</strong></span></div> : <form className="pos-form" onSubmit={checkIn}>
          <label>Foto selfie<input type="file" accept="image/jpeg,image/png,image/webp" capture="user" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} required /></label>
          {photoPreview && <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoPreview} alt="Pratinjau foto selfie" style={{ width: 112, height: 112, objectFit: "cover", borderRadius: 12 }} />
          </>}
          <p className="pos-form-hint">GPS wajib diambil agar lokasi kehadiran tercatat.</p>
          <label>Catatan / nama (opsional)<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Contoh: Budi - masuk shift pagi"/></label>
          <div className="pos-operation-actions"><button type="button" className="pos-secondary-button" onClick={locate}><MapPin size={15}/> Ambil lokasi GPS</button><span className="pos-form-hint">{latitude !== null ? latitude.toFixed(5) + ", " + longitude?.toFixed(5) : "Lokasi belum diambil"}</span></div>
          <button className="pos-primary-button" disabled={busy || !photo}>Absen masuk</button>
        </form>}
        {today && !today.check_out_at && <button className="pos-primary-button" onClick={checkOut} disabled={busy}>Absen pulang</button>}
        {today?.note && <p className="pos-form-hint">Catatan: {today.note}</p>}
      </section>
      <section className="pos-panel pos-operation-section">
        <header className="pos-operation-heading"><div><h2>Pengajuan izin / cuti</h2><p>Isi tanggal mulai, selesai, dan alasan.</p></div></header>
        <form className="pos-form" onSubmit={requestLeave}>
          <div className="pos-form-grid"><label>Dari<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required/></label><label>Sampai<input type="date" min={startDate || undefined} value={endDate} onChange={(e) => setEndDate(e.target.value)} required/></label></div>
          {startDate && endDate && endDate >= startDate && <p className="pos-form-hint">Durasi: {duration(startDate,endDate)} hari</p>}
          <label>Alasan<textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} required/></label>
          <button className="pos-primary-button" disabled={busy}>Kirim pengajuan</button>
        </form>
      </section>
    </div>
    <section className="pos-panel pos-operation-section">
      <header className="pos-operation-heading"><div><h2>{canManage ? "Rekap absensi pegawai" : "Riwayat absensi saya"}</h2><p>Riwayat masuk dan pulang.</p></div></header>
      {records.length ? <div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Tanggal</th>{canManage && <><th>Pegawai</th><th>Cabang</th></>}<th>Masuk</th><th>Pulang</th><th>Catatan</th><th>Lokasi</th>{canManage && <th>Foto</th>}</tr></thead><tbody>{records.map((row) => <tr key={row.id}><td>{row.attendance_date}</td>{canManage && <><td>{employeeNames[row.user_id] ?? row.user_id.slice(0,8)}</td><td>{branchNames[row.branch_id] ?? row.branch_id.slice(0,8)}</td></>}<td>{formatDateTime(row.check_in_at)}</td><td>{row.check_out_at ? formatDateTime(row.check_out_at) : "—"}</td><td>{row.note || "—"}</td><td>{row.latitude !== null ? row.latitude + ", " + row.longitude : "—"}</td>{canManage && <td>{row.photo_url ? <a href={row.photo_url} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={row.photo_url} alt="Selfie absensi" style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 8 }} />
          </a> : "—"}</td>}</tr>)}</tbody></table></div> : <p className="pos-empty-inline">Belum ada catatan absensi.</p>}
    </section>
    <section className="pos-panel pos-operation-section">
      <header className="pos-operation-heading"><div><h2>{canManage ? "Pengajuan izin pegawai" : "Riwayat izin saya"}</h2><p>Persetujuan izin dan cuti.</p></div></header>
      {leaves.length ? <div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Periode</th>{canManage && <th>Pegawai</th>}<th>Durasi</th><th>Alasan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{leaves.map((row) => <tr key={row.id}><td>{row.start_date} – {row.end_date}</td>{canManage && <td>{employeeNames[row.user_id] ?? row.user_id.slice(0,8)}</td>}<td>{duration(row.start_date,row.end_date)} hari</td><td>{row.reason}</td><td>{row.status}{row.review_note ? " · " + row.review_note : ""}</td>{canManage && <td>{row.status === "pending" && <div className="pos-operation-actions"><button className="pos-text-button" disabled={busy} onClick={() => reviewLeave(row.id,"approved")}>Setujui</button><button className="pos-text-button danger" disabled={busy} onClick={() => reviewLeave(row.id,"rejected")}>Tolak</button></div>}</td>}{!canManage && <td>{row.status === "pending" && <button className="pos-text-button danger" disabled={busy} onClick={() => cancelLeave(row.id)}>Batalkan</button>}</td>}</tr>)}</tbody></table></div> : <p className="pos-empty-inline">Belum ada pengajuan izin.</p>}
    </section>
  </div>;
}
