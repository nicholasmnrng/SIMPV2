/** Lebar baca untuk halaman akun. */
export default function AccountLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-6 sm:py-10">
      {children}
    </div>
  );
}
