import { redirect } from "next/navigation";

/** Pintu masuk aplikasi. Tanpa sesi, proxy mengarahkan /akun ke /masuk. */
export default function Home() {
  redirect("/akun");
}
