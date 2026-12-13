"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, ShieldCheck, Store } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const supabase = createClient();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      setError("Gunakan minimal 8 karakter, huruf besar, angka, dan simbol.");
      return;
    }
    if (password !== confirm) {
      setError("Konfirmasi kata sandi belum cocok.");
      return;
    }

    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);

    if (updateError) setError(updateError.message);
    else {
      setPassword("");
      setConfirm("");
      setNotice("Kata sandi berhasil diperbarui. Silakan masuk kembali menggunakan kata sandi baru.");
    }
  }

  return (
    <main className="center-page reset-page">
      <section className="config-card reset-card">
        <div className="brand reset-brand">
          <span className="brand-mark"><Store size={20} /></span>
          <span>BJM <span className="brand-light">POJECT</span></span>
        </div>
        <span className="eyebrow reset-eyebrow">KEAMANAN AKUN</span>
        <h1>Atur kata sandi baru</h1>
        <p className="muted">Buat kata sandi baru untuk melindungi akun BJM POJECT kamu.</p>
        <form className="form reset-form" onSubmit={submit}>
          <label htmlFor="new-password">Kata sandi baru</label>
          <div className="password-wrap">
            <input id="new-password" type={showPassword ? "text" : "password"} value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" placeholder="Masukkan kata sandi baru" required />
            <button type="button" aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          </div>
          <label htmlFor="confirm-password">Konfirmasi kata sandi</label>
          <div className="password-wrap">
            <input id="confirm-password" type={showConfirm ? "text" : "password"} value={confirm} onChange={event => setConfirm(event.target.value)} autoComplete="new-password" placeholder="Ulangi kata sandi baru" required />
            <button type="button" aria-label={showConfirm ? "Sembunyikan konfirmasi" : "Tampilkan konfirmasi"} onClick={() => setShowConfirm(value => !value)}>{showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          </div>
          <div className="reset-hint">Minimal 8 karakter, huruf besar, angka, dan simbol.</div>
          <button className="primary-button" disabled={busy}>{busy ? "Menyimpan…" : "Simpan kata sandi"}</button>
        </form>
        {error && <div className="alert error" role="alert">{error}</div>}
        {notice && <div className="alert success" role="status">{notice}</div>}
        <Link className="text-button" href="/">Kembali ke halaman masuk</Link>
        <div className="secure-note"><ShieldCheck size={15} /> Akun kamu dilindungi dengan koneksi aman.</div>
      </section>
    </main>
  );
}
