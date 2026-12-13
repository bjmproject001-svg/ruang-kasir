import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token || token === authorization) return json({ error: "Unauthorized" }, 401);

    const url = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("ATTENDANCE_EMAIL_FROM");
    if (!resendKey || !from) return json({ error: "Email belum dikonfigurasi oleh administrator." }, 503);

    const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Sesi pengguna tidak valid." }, 401);
    const actor = authData.user;

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { event_type, record_id } = await req.json();
    if (!["attendance_check_in", "attendance_check_out", "leave_requested", "leave_reviewed"].includes(event_type) || typeof record_id !== "string") {
      return json({ error: "Permintaan notifikasi tidak valid." }, 400);
    }

    let businessId = "";
    let subject = "";
    let rows: string[] = [];
    let photoUrl: string | null = null;
    let employeeId = "";

    if (event_type.startsWith("attendance_")) {
      const { data: record, error } = await admin.from("attendance_records")
        .select("id,business_id,user_id,branch_id,attendance_date,check_in_at,check_out_at,note,latitude,longitude,photo_path")
        .eq("id", record_id).single();
      if (error || !record || record.user_id !== actor.id) return json({ error: "Data absensi tidak ditemukan atau akses ditolak." }, 403);
      businessId = record.business_id;
      employeeId = record.user_id;
      const [{ data: business }, { data: branch }, { data: membership }] = await Promise.all([
        admin.from("businesses").select("name").eq("id", businessId).single(),
        admin.from("branches").select("name").eq("id", record.branch_id).eq("business_id", businessId).single(),
        admin.from("business_members").select("id").eq("business_id", businessId).eq("user_id", actor.id).eq("status", "active").maybeSingle(),
      ]);
      if (!membership) return json({ error: "Keanggotaan bisnis tidak aktif." }, 403);
      const employee = actor.user_metadata?.display_name || actor.email || "Pegawai";
      if (record.photo_path) {
        const { data } = await admin.storage.from("ruang-kasir-attendance").createSignedUrl(record.photo_path, 86400);
        photoUrl = data?.signedUrl ?? null;
      }
      subject = event_type === "attendance_check_in" ? `Absensi masuk: ${employee}` : `Absensi pulang: ${employee}`;
      rows = [
        `<p><b>Bisnis:</b> ${esc(business?.name)}</p>`,
        `<p><b>Pegawai:</b> ${esc(employee)} (${esc(actor.email)})</p>`,
        `<p><b>Cabang:</b> ${esc(branch?.name)}</p>`,
        `<p><b>Tanggal:</b> ${esc(record.attendance_date)}</p>`,
        `<p><b>Waktu masuk:</b> ${esc(new Date(record.check_in_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }))}</p>`,
        `<p><b>Waktu pulang:</b> ${record.check_out_at ? esc(new Date(record.check_out_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })) : "Belum absen pulang"}</p>`,
        `<p><b>Catatan:</b> ${esc(record.note || "-")}</p>`,
        `<p><b>Koordinat GPS:</b> ${record.latitude ?? "-"}, ${record.longitude ?? "-"}</p>`,
        photoUrl ? `<p><a href="${esc(photoUrl)}">Lihat foto selfie (tautan berlaku 24 jam)</a></p>` : "",
      ];
    } else {
      const { data: leave, error } = await admin.from("leave_requests")
        .select("id,business_id,user_id,start_date,end_date,reason,status,review_note")
        .eq("id", record_id).single();
      if (error || !leave) return json({ error: "Pengajuan izin tidak ditemukan." }, 404);
      businessId = leave.business_id;
      employeeId = leave.user_id;
      const { data: membership } = await admin.from("business_members").select("role,status")
        .eq("business_id", businessId).eq("user_id", actor.id).eq("status", "active").maybeSingle();
      if (event_type === "leave_requested" && actor.id !== leave.user_id) return json({ error: "Akses ditolak." }, 403);
      if (event_type === "leave_reviewed" && (!membership || !["owner", "admin"].includes(String(membership.role).toLowerCase()))) {
        return json({ error: "Hanya Owner/Admin yang dapat mengirim status persetujuan." }, 403);
      }
      const [{ data: business }, { data: employeeAuth }] = await Promise.all([
        admin.from("businesses").select("name").eq("id", businessId).single(),
        admin.auth.admin.getUserById(leave.user_id),
      ]);
      const employeeEmail = employeeAuth.user?.email;
      const employeeName = employeeAuth.user?.user_metadata?.display_name || employeeEmail || "Pegawai";
      subject = event_type === "leave_requested" ? `Pengajuan izin baru: ${employeeName}` : `Status izin diperbarui: ${leave.status}`;
      rows = [
        `<p><b>Bisnis:</b> ${esc(business?.name)}</p>`,
        `<p><b>Pegawai:</b> ${esc(employeeName)} (${esc(employeeEmail)})</p>`,
        `<p><b>Periode:</b> ${esc(leave.start_date)} s.d. ${esc(leave.end_date)}</p>`,
        `<p><b>Alasan:</b> ${esc(leave.reason)}</p>`,
        `<p><b>Status:</b> ${esc(leave.status)}</p>`,
        leave.review_note ? `<p><b>Catatan:</b> ${esc(leave.review_note)}</p>` : "",
      ];
    }

    const recipients: string[] = [];
    if (event_type === "leave_reviewed") {
      const { data: employeeAuth } = await admin.auth.admin.getUserById(employeeId);
      if (employeeAuth.user?.email) recipients.push(employeeAuth.user.email);
    } else {
      const { data: owners, error } = await admin.from("business_members").select("user_id")
        .eq("business_id", businessId).eq("role", "owner").eq("status", "active");
      if (error) throw error;
      for (const owner of owners ?? []) {
        const { data } = await admin.auth.admin.getUserById(owner.user_id);
        if (data.user?.email && !recipients.includes(data.user.email)) recipients.push(data.user.email);
      }
    }
    if (!recipients.length) return json({ error: "Email Owner aktif tidak ditemukan untuk bisnis ini." }, 409);

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from, to: recipients, subject,
        html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033"><h2>Notifikasi Ruang Kasir</h2>${rows.join("")}<hr><small>Email otomatis dari Ruang Kasir.</small></div>`,
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("Resend delivery failed", response.status, result);
      return json({ error: "Data tersimpan, tetapi email notifikasi gagal dikirim." }, 502);
    }
    return json({ success: true, recipient_count: recipients.length });
  } catch (error) {
    console.error("attendance-owner-notify", error);
    return json({ error: "Notifikasi tidak berhasil diproses." }, 500);
  }
});
