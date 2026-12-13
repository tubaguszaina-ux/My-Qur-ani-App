import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonRes({ error: "Missing Authorization header" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false }
    });
    const { data: { user: caller }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !caller) {
      return jsonRes({ error: "Sesi tidak valid." }, 401);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const { data: callerProfile, error: profErr } = await admin
      .from("profiles")
      .select("id, role, status")
      .eq("id", caller.id)
      .single();

    if (profErr || !callerProfile || callerProfile.role !== "KETUA_QURANI" || callerProfile.status !== "ACTIVE") {
      return jsonRes({ error: "Hanya Ketua Qurani aktif yang memiliki izin." }, 403);
    }

    const body = await req.json();
    const action = String(body?.action || "");

    if (action === "createUser") {
      const username = String(body.username || "").trim().toLowerCase();
      const fullName = String(body.full_name || "").trim();
      const role = body.role === "KETUA_QURANI" ? "KETUA_QURANI" : "MUHAFFIDZ";
      const tempPassword = String(body.temporary_password || "");

      if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
        return jsonRes({ error: "Username hanya boleh huruf kecil, angka, titik, garis bawah, atau strip (3-30 karakter)." }, 400);
      }
      if (!fullName) {
        return jsonRes({ error: "Nama lengkap wajib diisi." }, 400);
      }
      if (tempPassword.length < 8 || tempPassword.length > 128) {
        return jsonRes({ error: "Password sementara harus 8-128 karakter." }, 400);
      }

      const { data: existing } = await admin
        .from("profiles")
        .select("id")
        .eq("username", username)
        .maybeSingle();

      if (existing) {
        return jsonRes({ error: `Username "${username}" sudah digunakan.` }, 400);
      }

      const email = `${username}@myqurani.local`;
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password: tempPassword,
        email_confirm: true,
        app_metadata: { role },
        user_metadata: { full_name: fullName, username }
      });

      if (createErr || !created.user) {
        return jsonRes({ error: createErr?.message || "Gagal membuat akun auth." }, 400);
      }

      const { data: profile, error: insErr } = await admin
        .from("profiles")
        .insert({
          id: created.user.id,
          username,
          full_name: fullName,
          role,
          status: "ACTIVE",
          must_change_password: true
        })
        .select()
        .single();

      if (insErr) {
        await admin.auth.admin.deleteUser(created.user.id);
        return jsonRes({ error: insErr.message }, 400);
      }

      await admin.from("audit_logs").insert({
        actor_id: caller.id,
        action_type: "CREATE_USER",
        entity_type: "USER",
        entity_id: profile.id,
        new_data: { username, full_name: fullName, role },
        reason: "Created by Ketua Qurani"
      });

      return jsonRes({ data: profile });
    }

    if (action === "resetPassword") {
      const targetUserId = String(body.target_user_id || "");
      const tempPassword = String(body.temporary_password || "");
      if (!targetUserId || tempPassword.length < 8) {
        return jsonRes({ error: "User ID dan password sementara minimal 8 karakter wajib diisi." }, 400);
      }

      const { data: target, error: tErr } = await admin
        .from("profiles")
        .select("id, role, username")
        .eq("id", targetUserId)
        .single();

      if (tErr || !target || target.role !== "MUHAFFIDZ") {
        return jsonRes({ error: "Akun Muhaffidz tidak ditemukan." }, 404);
      }

      const { error: updAuthErr } = await admin.auth.admin.updateUserById(targetUserId, {
        password: tempPassword
      });
      if (updAuthErr) {
        return jsonRes({ error: updAuthErr.message }, 400);
      }

      await admin
        .from("profiles")
        .update({ must_change_password: true })
        .eq("id", targetUserId);

      await admin.from("audit_logs").insert({
        actor_id: caller.id,
        action_type: "RESET_MUHAFFIDZ_PASSWORD",
        entity_type: "USER",
        entity_id: targetUserId,
        reason: "Password reset by Ketua Qurani"
      });

      return jsonRes({ data: { password_reset: true, target_user_id: targetUserId } });
    }

    if (action === "toggleStatus") {
      const targetUserId = String(body.target_user_id || "");
      const newStatus = body.status === "INACTIVE" ? "INACTIVE" : "ACTIVE";
      if (!targetUserId) {
        return jsonRes({ error: "User ID wajib diisi." }, 400);
      }
      if (targetUserId === caller.id && newStatus === "INACTIVE") {
        return jsonRes({ error: "Kamu tidak dapat menonaktifkan akunmu sendiri." }, 400);
      }

      const { error: updAuthErr } = await admin.auth.admin.updateUserById(targetUserId, {
        ban_duration: newStatus === "INACTIVE" ? "876000h" : "none"
      });
      if (updAuthErr) {
        return jsonRes({ error: updAuthErr.message }, 400);
      }

      const { data: updated, error: updProfErr } = await admin
        .from("profiles")
        .update({ status: newStatus })
        .eq("id", targetUserId)
        .select()
        .single();

      if (updProfErr) {
        return jsonRes({ error: updProfErr.message }, 400);
      }

      await admin.from("audit_logs").insert({
        actor_id: caller.id,
        action_type: "TOGGLE_USER_STATUS",
        entity_type: "USER",
        entity_id: targetUserId,
        new_data: { status: newStatus },
        reason: "Status updated by Ketua Qurani"
      });

      return jsonRes({ data: updated });
    }

    return jsonRes({ error: "Aksi tidak dikenali." }, 400);
  } catch (err) {
    return jsonRes({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
