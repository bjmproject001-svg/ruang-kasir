"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  BarChart3,
  Building2,
  LogOut,
  ShieldCheck,
  Store,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import Workspace from "@/components/pos/workspace";

type Membership = {
  id: string;
  business_id: string;
  role: string;
  status: string;
  businesses: { id: string; name: string; slug: string } | null;
};

export default function Home() {
  const supabase = useMemo(() => {
    try {
      return createClient();
    } catch {
      return null;
    }
  }, []);

  const [userEmail, setUserEmail] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [activeBusiness, setActiveBusiness] = useState<Membership | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [branchName, setBranchName] = useState("Cabang Utama");

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let alive = true;

    const load = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!alive) return;

      if (!user) {
        setIsAuthenticated(false);
        setLoading(false);
        return;
      }

      setIsAuthenticated(true);
      setUserEmail(user.email ?? "");

      const { data, error: queryError } = await supabase
        .from("business_members")
        .select("id,business_id,role,status,businesses(id,name,slug)")
        .eq("user_id", user.id)
        .eq("status", "active");

      if (!alive) return;

      if (queryError) setError(queryError.message);

      const rows = (data ?? []) as unknown as Membership[];
      setMemberships(rows);

      if (rows.length) {
        const chosen = rows[0];
        setActiveBusiness(chosen);
      }

      setLoading(false);
    };

    void load();

    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      void load();
    });

    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, [supabase]);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase) return;

    setBusy(true);
    setError("");
    setNotice("");

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");

    if (authMode === "signup") {
      const { data, error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (authError) {
        setError(authError.message);
      } else if (!data.session) {
        setNotice(
          "Akun berhasil didaftarkan. Periksa email untuk konfirmasi, lalu masuk."
        );
      } else {
        setNotice("Pendaftaran berhasil. Menyiapkan BJM POJECT…");
      }
    } else {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authError) setError(authError.message);
    }

    setBusy(false);
  }

  async function createBusiness(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase) return;

    setBusy(true);
    setError("");
    setNotice("");

    const slug = businessName
      .toLowerCase()
      .trim()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);

    const { error: rpcError } = await supabase.rpc("create_business", {
      p_business_name: businessName.trim(),
      p_business_slug: slug,
      p_branch_name: branchName.trim(),
      p_branch_code: "PUSAT",
    });

    if (rpcError) {
      setError(rpcError.message);
    } else {
      setNotice("Bisnis berhasil dibuat. Memuat dashboard…");

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data } = await supabase
          .from("business_members")
          .select("id,business_id,role,status,businesses(id,name,slug)")
          .eq("user_id", user.id)
          .eq("status", "active");

        setMemberships((data ?? []) as unknown as Membership[]);

        const rows = (data ?? []) as unknown as Membership[];

        if (rows[0]) {
          setActiveBusiness(rows[0]);
        }
      }
    }

    setBusy(false);
  }

  async function signOut() {
    if (!supabase) return;

    await supabase.auth.signOut();

    setIsAuthenticated(false);
    setMemberships([]);
    setActiveBusiness(null);
  }

  if (!supabase) {
    return (
      <main className="center-page">
        <section className="config-card">
          <Brand />
          <h1>Hubungkan Supabase</h1>
          <p>
            Konfigurasi aplikasi belum diisi. Salin <b>.env.example</b> menjadi{" "}
            <b>.env.local</b>, lalu masukkan publishable key dari proyek
            Supabase Ruang Kasir.
          </p>
        </section>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="center-page">
        <div className="loader" />
        <span>Menyiapkan Ruang Kasir…</span>
      </main>
    );
  }

  if (!isAuthenticated) {
    return <AuthPanel supabase={supabase} />;
  }

  if (!memberships.length || !activeBusiness) {
    return (
      <main className="center-page onboarding-bg">
        <div className="onboarding-card">
          <Brand />

          <div className="step-label">
            <span>LANGKAH 1 DARI 1</span>
            <span className="step-line">
              <i />
            </span>
          </div>

          <div className="onboarding-icon">
            <Building2 size={25} />
          </div>

          <h1>Kenalkan usaha Anda</h1>

          <p className="muted">
            Buat ruang kerja pertama. Anda akan otomatis menjadi Owner dan
            bisa menambahkan cabang serta anggota tim nanti.
          </p>

          <form onSubmit={createBusiness} className="form">
            <label>Nama usaha</label>
            <input
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Contoh: Kedai Kopi Kita"
              minLength={2}
              maxLength={120}
              required
            />

            <label>Nama cabang pertama</label>
            <input
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              placeholder="Contoh: Cabang Utama"
              minLength={2}
              maxLength={120}
              required
            />

            <button
              className="primary-button"
              disabled={busy || !businessName.trim()}
            >
              {busy ? "Membuat usaha…" : "Buat usaha"}
              <ArrowRight size={17} />
            </button>
          </form>

          {error && <div className="alert error">{error}</div>}
          {notice && <div className="alert success">{notice}</div>}

          <button className="text-button" onClick={signOut}>
            <LogOut size={15} /> Keluar dari akun
          </button>
        </div>
      </main>
    );
  }

  const business = activeBusiness.businesses;

  return (
    <Workspace
      supabase={supabase}
      businessId={activeBusiness.business_id}
      businessName={business?.name ?? "Usaha Anda"}
      role={activeBusiness.role}
      userEmail={userEmail}
      onSignOut={signOut}
    />
  );
}

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Store size={20} />
      </span>
      <span>
        BJM <span className="brand-light">POJECT</span>
      </span>
    </div>
  );
}


function AuthPanel({ supabase }: { supabase: ReturnType<typeof createClient> }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [remember, setRemember] = useState(true);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [forgot, setForgot] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setShowSplash(false), 2400);
    return () => window.clearTimeout(timer);
  }, []);
  const rules = [
    { label: "Minimal 8 karakter", ok: password.length >= 8 },
    { label: "Huruf besar", ok: /[A-Z]/.test(password) },
    { label: "Angka", ok: /[0-9]/.test(password) },
    { label: "Simbol", ok: /[^A-Za-z0-9]/.test(password) },
  ];
  const strength = rules.filter((rule) => rule.ok).length;
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice("");
    if (!validEmail) { setError("Masukkan alamat email yang valid."); return; }
    if (forgot) {
      setBusy(true);
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      });
      setBusy(false);
      if (error) setError(error.message);
      else setNotice("Tautan pemulihan dikirim. Periksa kotak masuk email kamu.");
      return;
    }
    if (mode === "signup") {
      if (name.trim().length < 2) { setError("Nama minimal 2 karakter."); return; }
      if (strength !== 4) { setError("Kata sandi belum memenuhi semua ketentuan."); return; }
      if (password !== confirm) { setError("Konfirmasi kata sandi belum cocok."); return; }
      if (!terms) { setError("Setujui syarat dan ketentuan terlebih dahulu."); return; }
    }
    setBusy(true);
    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(), password,
        options: { data: { full_name: name.trim() }, emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) setError(error.message);
      else if (!data.session) setNotice("Pendaftaran berhasil. Buka email untuk mengonfirmasi akun sebelum masuk.");
      else setNotice("Pendaftaran berhasil. Menyiapkan Ruang Kasir…");
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) setError(error.message);
      else if (remember) localStorage.setItem("ruang-kasir-email", email.trim());
      else localStorage.removeItem("ruang-kasir-email");
    }
    setBusy(false);
  }
  useEffect(() => { setEmail(localStorage.getItem("ruang-kasir-email") ?? ""); }, []);
  if (showSplash) {
    return (
      <main className="bjm-splash" aria-label="BJM POJECT">
        <div className="bjm-splash-curve" />
        <div className="bjm-splash-content">
          <span className="bjm-splash-mark"><Store size={30} strokeWidth={1.8} /></span>
          <h1><span>BJM</span> <strong>POJECT</strong></h1>
          <p>SISTEM KASIR TERPADU</p>
          <i className="bjm-splash-loader" />
        </div>
        <small className="bjm-splash-foot">SOLUSI OPERASIONAL USAHA</small>
      </main>
    );
  }
  return (
    <main className="auth-layout">
      <section className="auth-intro">
        <Brand />
        <div className="intro-copy">
          <span className="eyebrow">SISTEM KASIR TERPADU</span>
          <h1>Satu ruang untuk<br /><span>semua urusan usaha.</span></h1>
          <p>Kelola penjualan, stok, cabang, dan tim dalam satu sistem yang praktis.</p>
          <div className="feature-list">
            <div><span className="feature-icon"><Store size={18} /></span><span><b>Multi-usaha & cabang</b><small>Data setiap usaha terpisah.</small></span></div>
            <div><span className="feature-icon"><BarChart3 size={18} /></span><span><b>Kontrol operasional</b><small>Pantau aktivitas usaha dari satu tempat.</small></span></div>
            <div><span className="feature-icon"><ShieldCheck size={18} /></span><span><b>Akses berbasis peran</b><small>Owner, manager, kasir, dan gudang.</small></span></div>
          </div>
        </div>
        <div className="intro-footer">BJM POJECT <span>•</span> SISTEM KASIR</div>
      </section>
      <section className="auth-panel"><div className="auth-card">
        <div className="mobile-brand"><Brand /></div>
        <div className="auth-nav"><span>BJM POJECT</span><span>POINT OF SALE</span></div>
        <span className="eyebrow">{forgot ? "PEMULIHAN AKUN" : mode === "login" ? "SELAMAT DATANG KEMBALI" : "MULAI SEKARANG"}</span>
        <h2>{forgot ? "Lupa kata sandi?" : mode === "login" ? "Masuk ke akun" : "Buat akun baru"}</h2>
        <p className="muted">{forgot ? "Kami akan mengirim tautan untuk mengatur ulang kata sandi." : mode === "login" ? "Masukkan email dan kata sandi untuk melanjutkan." : "Lengkapi data berikut untuk membuat akun BJM POJECT."}</p>
        <form className="form auth-form" onSubmit={submit}>
          {mode === "signup" && !forgot && <><label>Nama lengkap</label><input value={name} onChange={e=>setName(e.target.value)} placeholder="Nama kamu" autoComplete="name" required /></>}
          <label>Email</label><input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="nama@email.com" autoComplete="email" required />
          {!forgot && <>
            <label>Kata sandi</label>
            <div className="password-wrap"><input value={password} onChange={e=>setPassword(e.target.value)} type={showPassword?"text":"password"} placeholder={mode==="login"?"Masukkan kata sandi":"Buat kata sandi yang kuat"} autoComplete={mode==="login"?"current-password":"new-password"} required /><button type="button" aria-label={showPassword?"Sembunyikan kata sandi":"Tampilkan kata sandi"} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
            {mode==="signup" && <div className="password-rules"><div className="strength-label"><b>Kekuatan kata sandi</b><span>{["Lemah","Cukup","Baik","Kuat","Sangat kuat"][strength]}</span></div><div className="strength-bars">{[1,2,3,4].map(n=><i key={n} className={strength>=n?"filled":""}/>)}</div><div className="rule-grid">{rules.map(rule=><span className={rule.ok?"rule-ok":""} key={rule.label}>{rule.ok?"✓":"○"} {rule.label}</span>)}</div></div>}
            {mode==="signup" && <>
              <label>Konfirmasi kata sandi</label><div className="password-wrap"><input value={confirm} onChange={e=>setConfirm(e.target.value)} type={showConfirm?"text":"password"} placeholder="Ulangi kata sandi" autoComplete="new-password" required /><button type="button" aria-label={showConfirm?"Sembunyikan konfirmasi":"Tampilkan konfirmasi"} onClick={()=>setShowConfirm(!showConfirm)}>{showConfirm?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>{confirm && <small className={confirm===password?"match-ok":"match-no"}>{confirm===password?"✓ Kata sandi cocok":"✕ Kata sandi belum cocok"}</small>}
              <label className="check-row"><input type="checkbox" checked={terms} onChange={e=>setTerms(e.target.checked)}/> <span>Saya menyetujui syarat dan ketentuan penggunaan.</span></label>
            </>}
            {mode==="login" && <div className="login-options"><label className="check-row"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/> <span>Ingat saya</span></label><button type="button" className="link-button" onClick={()=>{setForgot(true);setError("");setNotice("");}}>Lupa kata sandi?</button></div>}
          </>}
          <button className="primary-button" disabled={busy}>{busy?"Memproses…":forgot?"Kirim tautan pemulihan":mode==="login"?"Masuk":"Daftar akun"} <ArrowRight size={17}/></button>
        </form>
        {error && <div className="alert error" role="alert">{error}</div>}{notice && <div className="alert success" role="status">{notice}</div>}
        <div className="switch-auth">{forgot?"Ingat kata sandi?":mode==="login"?"Belum punya akun?":"Sudah punya akun?"} <button onClick={()=>{setForgot(false);setMode(mode==="login"?"signup":"login");setError("");setNotice("");}}>{forgot?"Kembali masuk":mode==="login"?"Daftar sekarang":"Masuk"}</button></div>
        <div className="secure-note"><ShieldCheck size={15}/> Koneksi aman dan data tiap usaha terpisah.</div>
      </div></section>
    </main>
  );
}
