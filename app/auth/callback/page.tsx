"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

const emailOtpTypes = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
] as const;

type EmailOtpType = (typeof emailOtpTypes)[number];

function isEmailOtpType(type: string | null): type is EmailOtpType {
  return type !== null && emailOtpTypes.some((emailOtpType) => emailOtpType === type);
}

export default function AuthCallbackPage() {
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    async function completeAuthentication() {
      try {
        const params = new URLSearchParams(window.location.search);
        const authError =
          params.get("error_description") ?? params.get("error");

        if (authError) {
          throw new Error(authError);
        }

        const supabase = createClient();
        const code = params.get("code");
        const tokenHash = params.get("token_hash");

        if (code) {
          const { error: exchangeError } =
            await supabase.auth.exchangeCodeForSession(code);

          if (exchangeError) throw exchangeError;
        } else if (tokenHash) {
          const type = params.get("type");

          if (!isEmailOtpType(type)) {
            throw new Error("Jenis verifikasi email tidak valid.");
          }

          const { error: verifyError } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type,
          });

          if (verifyError) throw verifyError;
        } else {
          throw new Error("Tautan verifikasi tidak lengkap atau sudah kedaluwarsa.");
        }

        const next = params.get("next");\n        window.location.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Verifikasi gagal. Silakan coba lagi."
        );
      }
    }

    void completeAuthentication();
  }, []);

  return (
    <main className="center-page">
      <section className="config-card">
        <h1>Verifikasi email</h1>
        {error ? (
          <>
            <div className="alert error" role="alert">
              {error}
            </div>
            <p>
              Periksa kembali tautan konfirmasi atau minta tautan baru, lalu
              coba lagi.
            </p>
            <Link className="primary-button" href="/">
              Kembali ke halaman masuk
            </Link>
          </>
        ) : (
          <p role="status">Memverifikasi akun Anda…</p>
        )}
      </section>
    </main>
  );
}
