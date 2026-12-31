import type { Metadata } from "next";
import { LoginForm } from "@/features/identity/components/login-form";

export const metadata: Metadata = { title: "Masuk" };

export default function SignInPage() {
  return (
    <section
      aria-labelledby="judul-masuk"
      className="mx-auto w-full max-w-sm rounded-lg border bg-card p-5 sm:p-6"
    >
      <h1 id="judul-masuk" className="text-xl font-semibold tracking-tight">
        Masuk
      </h1>
      <p className="mt-1 mb-5 text-sm text-muted-foreground">
        Gunakan akun yang dibuat Administrator.
      </p>
      <LoginForm />
    </section>
  );
}
