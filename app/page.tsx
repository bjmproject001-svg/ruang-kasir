"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Boxes,
  Building2,
  Check,
  ChevronRight,
  CircleHelp,
  LogOut,
  ShieldCheck,
  Store,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Membership = {
  id: string;
  business_id: string;
  role: string;
  status: string;
  businesses: { id: string; name: string; slug: string } | null;
};

type Branch = {
  id: string;
  name: string;
  code: string;
  is_active: boolean;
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
  const [branches, setBranches] = useState<Branch[]>([]);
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

        const { data: branchData, error: branchError } = await supabase
          .from("branches")
          .select("id,name,code,is_active")
          .eq("business_id", chosen.business_id)
          .eq("is_active", true)
          .order("name");

        if (!alive) return;

        if (branchError) setError(branchError.message);

        setBranches((branchData ?? []) as Branch[]);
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
        setNotice("Pendaftaran berhasil. Menyiapkan Ruang Kasir…");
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

    const { error: rpcError } = await (supabase.rpc as any)("create_business", {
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

          const { data: branchData } = await supabase
            .from("branches")
            .select("id,name,code,is_active")
            .eq("business_id", rows[0].business_id)
            .eq("is_active", true)
            .order("name");

          setBranches((branchData ?? []) as Branch[]);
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
    setBranches([]);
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
    return (
      <main className="auth-layout">
        <section className="auth-intro">
          <Brand />

          <div className="intro-copy">
            <span className="eyebrow">SISTEM KASIR TERPADU</span>
            <h1>
              Satu ruang untuk
              <br />
              <span>semua urusan usaha.</span>
            </h1>
            <p>
              Kelola penjualan, stok, cabang, dan tim dalam satu sistem yang
              praktis.
            </p>

            <div className="feature-list">
              <div>
                <span className="feature-icon">
                  <Store size={18} />
                </span>
                <span>
                  <b>Multi-usaha & cabang</b>
                  <small>Data setiap usaha terpisah dan aman.</small>
                </span>
              </div>

              <div>
                <span className="feature-icon">
                  <BarChart3 size={18} />
                </span>
                <span>
                  <b>Kontrol operasional</b>
                  <small>Pantau aktivitas usaha dari satu tempat.</small>
                </span>
              </div>

              <div>
                <span className="feature-icon">
                  <ShieldCheck size={18} />
                </span>
                <span>
                  <b>Akses berbasis peran</b>
                  <small>Owner, manager, kasir, dan gudang.</small>
                </span>
              </div>
            </div>
          </div>

          <div className="intro-footer">
            RUANG KASIR <span>•</span> BETA
          </div>
        </section>

        <section className="auth-panel">
          <div className="auth-card">
            <div className="mobile-brand">
              <Brand />
            </div>

            <span className="eyebrow">
              {authMode === "login"
                ? "SELAMAT DATANG KEMBALI"
                : "MULAI SEKARANG"}
            </span>

            <h2>
              {authMode === "login" ? "Masuk ke akun" : "Buat akun baru"}
            </h2>

            <p className="muted">
              {authMode === "login"
                ? "Masukkan email dan kata sandi untuk melanjutkan."
                : "Daftarkan akun untuk mulai mengelola usaha."}
            </p>

            <form onSubmit={handleAuth} className="form">
              <label>Email</label>
              <input
                name="email"
                type="email"
                placeholder="nama@email.com"
                autoComplete="email"
                required
              />

              <label>Kata sandi</label>
              <input
                name="password"
                type="password"
                placeholder="Minimal 6 karakter"
                minLength={6}
                autoComplete={
                  authMode === "login" ? "current-password" : "new-password"
                }
                required
              />

              <button className="primary-button" disabled={busy}>
                {busy
                  ? "Memproses…"
                  : authMode === "login"
                    ? "Masuk"
                    : "Daftar akun"}
                <ArrowRight size={17} />
              </button>
            </form>

            {error && <div className="alert error">{error}</div>}
            {notice && <div className="alert success">{notice}</div>}

            <div className="switch-auth">
              {authMode === "login"
                ? "Belum punya akun?"
                : "Sudah punya akun?"}
              <button
                onClick={() => {
                  setAuthMode(authMode === "login" ? "signup" : "login");
                  setError("");
                  setNotice("");
                }}
              >
                {authMode === "login" ? "Daftar sekarang" : "Masuk"}
              </button>
            </div>

            <div className="secure-note">
              <ShieldCheck size={15} /> Koneksi aman dan data tiap usaha
              terpisah.
            </div>
          </div>
        </section>
      </main>
    );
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
    <main className="dashboard-shell">
      <header className="topbar">
        <Brand />

        <div className="topbar-right">
          <span className="user-email">{userEmail}</span>
          <button
            className="icon-button"
            onClick={signOut}
            aria-label="Keluar"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <div className="dashboard-content">
        <div className="welcome-row">
          <div>
            <span className="eyebrow">DASHBOARD USAHA</span>
            <h1>Selamat datang 👋</h1>
            <p className="muted">Ringkasan ruang kerja Anda.</p>
          </div>

          <span className="status-pill">
            <i /> Sistem aktif
          </span>
        </div>

        <section className="business-card">
          <div className="business-symbol">
            <Store size={25} />
          </div>

          <div className="business-info">
            <span className="eyebrow">USAHA AKTIF</span>
            <h2>{business?.name ?? "Usaha Anda"}</h2>
            <p>{business?.slug}</p>
          </div>

          <span className="role-badge">{activeBusiness.role}</span>
        </section>

        <div className="section-heading">
          <div>
            <h2>Cabang usaha</h2>
            <p className="muted">Lokasi operasional yang terhubung.</p>
          </div>

          <span className="count-badge">{branches.length} cabang</span>
        </div>

        <div className="branch-list">
          {branches.map((branch) => (
            <div className="branch-row" key={branch.id}>
              <div className="branch-symbol">
                <Building2 size={19} />
              </div>

              <div className="branch-copy">
                <b>{branch.name}</b>
                <small>Kode: {branch.code}</small>
              </div>

              <span className="active-tag">
                <Check size={13} /> Aktif
              </span>

              <ChevronRight size={18} className="subtle-icon" />
            </div>
          ))}

          {!branches.length && (
            <div className="empty-state">
              Belum ada cabang aktif yang dapat ditampilkan.
            </div>
          )}
        </div>

        <section className="coming-card">
          <div className="coming-icon">
            <Boxes size={22} />
          </div>

          <div>
            <b>Ruang operasional sedang disiapkan</b>
            <p>
              Modul kasir, produk, stok, pembelian, dan laporan akan hadir
              bertahap.
            </p>
          </div>

          <span className="coming-tag">SEGERA</span>
        </section>

        <div className="help-note">
          <CircleHelp size={16} /> Butuh bantuan? Pengembangan Ruang Kasir
          dilakukan bertahap.
        </div>
      </div>

      <footer className="dashboard-footer">
        RUANG KASIR <span>•</span> VERSI AWAL
      </footer>
    </main>
  );
}

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Store size={20} />
      </span>
      <span>
        ruang<span className="brand-light">kasir</span>
      </span>
    </div>
  );
          }
