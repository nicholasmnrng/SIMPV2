import { redirect } from "next/navigation";
import { SIM_PROJECTS } from "@/features/projects/sim-data";

export default function Home() {
  const first = SIM_PROJECTS[0];
  if (!first) throw new Error("Data simulasi kosong");
  redirect(`/proyek/${first.slug}`);
}
