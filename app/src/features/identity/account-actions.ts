"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { type FormState, formValues } from "@/shared/form-state";
import { createSupabaseAdminClient } from "@/shared/supabase/admin";
import { parseNewAccount } from "./account-input";
import { requireAdmin } from "./accounts";

const DENIED: Record<string, string> = {
  unconfigured: "Layanan akun belum dikonfigurasi.",
  "signed-out": "Sesi berakhir. Masuk kembali.",
  forbidden: "Hanya Administrator yang dapat membuat akun.",
  unavailable: "Belum tersambung ke server. Coba lagi.",
};

/**
 * Administrator membuat akun dengan kata sandi awal (pendaftaran mandiri mati).
 * Kata sandi tidak pernah dikembalikan ke formulir atau dicatat.
 */
export async function createAccount(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data, ["fullName", "email", "isAdmin"]);
  const parsed = parseNewAccount({ ...values, password: data.get("password") });
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values };

  const gate = await requireAdmin();
  if (gate.kind !== "admin")
    return { status: "error", message: DENIED[gate.kind], values };
  const admin = createSupabaseAdminClient();
  if (!admin) return { status: "error", message: DENIED.unconfigured, values };

  const a = parsed.value;
  const created = await admin.auth.admin.createUser({
    email: a.email,
    password: a.password,
    email_confirm: true,
    user_metadata: { full_name: a.fullName },
  });
  if (created.error || !created.data.user) {
    const code = created.error?.code;
    console.error("identity.createAccount", code ?? created.error?.status);
    const message =
      code === "email_exists"
        ? "Email sudah terdaftar."
        : code === "weak_password"
          ? "Kata sandi awal terlalu lemah."
          : "Akun belum dapat dibuat. Coba lagi.";
    return {
      status: "error",
      message,
      errors: code === "email_exists" ? { email: message } : undefined,
      values,
    };
  }

  const userId = created.data.user.id;
  if (a.isAdmin) {
    const { error } = await admin
      .from("profiles")
      .update({ is_admin: true })
      .eq("id", userId);
    if (error) {
      console.error("identity.createAccount.admin", error.code);
      refresh();
      return {
        status: "error",
        message: "Akun dibuat, tetapi hak Administrator belum tersimpan.",
      };
    }
  }
  const audit = await admin.from("audit_events").insert({
    operation_id: randomUUID(),
    operation: "account.created",
    actor_id: gate.userId,
    changes: { user_id: userId, user_name: a.fullName, is_admin: a.isAdmin },
  });
  if (audit.error)
    console.error("identity.createAccount.audit", audit.error.code);

  refresh();
  return { status: "ok", message: `Akun ${a.fullName} dibuat.` };
}
