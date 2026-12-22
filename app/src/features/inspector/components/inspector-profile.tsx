"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { findProject } from "@/features/projects/sim-data";
import {
  clearActiveUsers,
  setActiveUser,
  useActiveUser,
} from "@/features/reports/active-user";
import { resetSimulation } from "@/features/reports/store";
import { ChoiceGroup } from "./fields";

export function InspectorProfile({ slug }: { slug: string }) {
  const project = findProject(slug);
  const router = useRouter();
  const [done, setDone] = useState(false);
  const activeUser = useActiveUser(slug);
  if (!project) return null;
  return (
    <div className="flex flex-col gap-3 sm:gap-4 lg:max-w-2xl">
      <Panel title="Profil simulasi" titleId="judul-profil">
        <dl className="grid gap-3 p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Nama</dt>
            <dd className="font-medium">{activeUser}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Peran</dt>
            <dd className="font-medium">
              {activeUser === project.team.pic
                ? "Inspector PIC"
                : "Anggota tim"}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Anggota tim</dt>
            <dd className="font-medium">
              {project.team.members.join(", ") || "—"}
            </dd>
          </div>
        </dl>
        {project.team.members.length > 0 ? (
          <div className="border-t p-4">
            <ChoiceGroup
              name="pengguna-aktif"
              legend="Masuk sebagai (mode kolaborasi)"
              value={activeUser}
              options={[project.team.pic, ...project.team.members].map((n) => ({
                value: n,
                label: n,
              }))}
              onChange={(n) => setActiveUser(slug, n)}
            />
            <p className="mt-2 text-[13px] text-muted-foreground">
              Pekerjaan yang ditambahkan otomatis dicatat atas nama pengguna
              aktif.
            </p>
          </div>
        ) : null}
      </Panel>
      <Panel title="Peran dan data simulasi" titleId="judul-simulasi">
        <div className="flex flex-col gap-3 p-4">
          <p className="text-sm text-muted-foreground">
            Data laporan hanya tersimpan di perangkat ini. Team Leader dan
            Inspector memakai data yang sama.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="lg"
              className="h-11"
              onClick={() => router.push(`/proyek/${slug}`)}
            >
              Masuk sebagai Team Leader
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="h-11 text-danger"
              onClick={() => {
                resetSimulation();
                clearActiveUsers();
                setDone(true);
              }}
            >
              Atur ulang data simulasi
            </Button>
          </div>
          <p role="status" className="text-sm text-success">
            {done ? "Data simulasi kembali ke kondisi awal." : ""}
          </p>
        </div>
      </Panel>
    </div>
  );
}
