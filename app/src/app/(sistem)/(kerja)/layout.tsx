/** Lebar penuh untuk tabel kerja (RAB, jadwal, laporan). */
export default function WorkLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex w-full max-w-[1920px] flex-1 flex-col px-3 py-3 sm:px-4 lg:px-6 lg:py-4">
      {children}
    </div>
  );
}
