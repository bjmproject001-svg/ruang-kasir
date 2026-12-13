"use client";

import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const supabase = createClient();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setNotice("");
    if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      setError("Gunakan minimal 8 karakter, huruf besar, angka, dan simbol."); return;
    }
    if (password !== confirm) { setError("Konfirmasi kata sandi belum cocok."); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setError(error.message);
    else setNotice("Kata sandi berhasil diperbarui. Silakan kembali ke halaman masuk.");
  }

  return <main className="center-page"><section className="config-card">
    <div className="brand"><span className="brand-mark">R</span><span>ruang<span className="brand-light">kasir</span></span></div>
    <h1>Atur kata sandi baru</h1>
    <p className="muted">Buat kata sandi baru untuk akun Ruang Kasir kamu.</p>
    <form className="form" onSubmit={submit}>
      <label>Kata sandi baru</label><input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password" required />
      <label>Konfirmasi kata sandi</label><input type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} autoComplete="new-password" required />
      <button className="primary-button" disabled={busy}>{busy?"Menyimpan…":"Simpan kata sandi"}</button>
    </form>
    {error && <div className="alert error">{error}</div>}
    {notice && <div className="alert success">{notice}</div>}
    <a className="text-button" href="/">Kembali ke halaman masuk</a>
  </section></main>;
}
