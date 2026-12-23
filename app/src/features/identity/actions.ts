"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { type CredentialErrors, parseCredentials } from "./credentials";

export interface SignInState {
  email?: string;
  errors?: CredentialErrors;
  message?: string;
}

/** Masuk dengan email dan kata sandi (akun dibuat Administrator). */
export async function signIn(
  _prev: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const parsed = parseCredentials({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.ok) return { email: parsed.email, errors: parsed.errors };

  const email = parsed.value.email;
  const supabase = await createSupabaseServerClient();
  if (!supabase)
    return { email, message: "Layanan masuk belum dikonfigurasi." };

  const { error } = await supabase.auth.signInWithPassword(parsed.value);
  if (error) {
    if (error.code === "invalid_credentials")
      return { email, message: "Email atau kata sandi salah." };
    // Catat kode saja, tanpa email atau kata sandi (CODE_QUALITY 4).
    console.error("identity.signIn", error.code ?? error.status);
    return { email, message: "Belum dapat masuk. Coba lagi." };
  }
  redirect("/akun");
}

/** Keluar: sesi dicabut di server Auth dan cookie dihapus. */
export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    const { error } = await supabase.auth.signOut();
    if (error) console.error("identity.signOut", error.code ?? error.status);
  }
  redirect("/masuk");
}
