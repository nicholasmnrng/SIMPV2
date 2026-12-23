/** Validasi akun baru yang dibuat Administrator. */
import { type Parsed, text } from "@/shared/form-state";
import { isEmail } from "./credentials";

export interface NewAccount {
  fullName: string;
  email: string;
  password: string;
  isAdmin: boolean;
}

/** Sesuai config Supabase lokal (minimal 8) dan batas bcrypt (72 byte). */
export const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;

export function parseNewAccount(input: {
  fullName?: unknown;
  email?: unknown;
  password?: unknown;
  isAdmin?: unknown;
}): Parsed<NewAccount> {
  const fullName = text(input.fullName);
  const email = text(input.email).toLowerCase();
  const password = typeof input.password === "string" ? input.password : "";
  const errors: Record<string, string> = {};
  if (!fullName) errors.fullName = "Isi nama lengkap.";
  else if (fullName.length > 120)
    errors.fullName = "Nama maksimal 120 karakter.";
  if (!email) errors.email = "Isi email.";
  else if (!isEmail(email)) errors.email = "Format email tidak valid.";
  if (password.length < PASSWORD_MIN)
    errors.password = `Kata sandi awal minimal ${PASSWORD_MIN} karakter.`;
  else if (new TextEncoder().encode(password).length > PASSWORD_MAX)
    errors.password = "Kata sandi terlalu panjang.";
  return Object.keys(errors).length
    ? { ok: false, errors }
    : {
        ok: true,
        value: { fullName, email, password, isAdmin: input.isAdmin === "on" },
      };
}
