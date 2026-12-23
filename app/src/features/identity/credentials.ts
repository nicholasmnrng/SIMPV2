/** Validasi isian masuk. Input luar diterima sebagai unknown lalu diperiksa (CODE_QUALITY 1). */
export interface Credentials {
  email: string;
  password: string;
}

export type CredentialErrors = Partial<Record<keyof Credentials, string>>;

export type ParsedCredentials =
  | { ok: true; value: Credentials }
  | { ok: false; errors: CredentialErrors; email: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmail(email: string): boolean {
  return email.length <= 254 && EMAIL.test(email);
}

export function parseCredentials(input: {
  email: unknown;
  password: unknown;
}): ParsedCredentials {
  const email = typeof input.email === "string" ? input.email.trim() : "";
  const password = typeof input.password === "string" ? input.password : "";
  const errors: CredentialErrors = {};
  if (!email) errors.email = "Isi email.";
  else if (!isEmail(email)) errors.email = "Format email tidak valid.";
  if (!password) errors.password = "Isi kata sandi.";
  else if (password.length > 128)
    errors.password = "Kata sandi terlalu panjang.";
  return Object.keys(errors).length
    ? { ok: false, errors, email }
    : { ok: true, value: { email: email.toLowerCase(), password } };
}
