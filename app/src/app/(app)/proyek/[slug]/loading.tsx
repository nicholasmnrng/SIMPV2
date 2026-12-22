export default function Loading() {
  return (
    <div
      className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 px-3 py-4 sm:px-4 lg:px-6"
      aria-busy="true"
    >
      <p className="sr-only" role="status">
        Memuat dashboard…
      </p>
      <div className="h-8 w-2/3 animate-pulse rounded-md bg-muted" />
      <div className="h-32 animate-pulse rounded-lg border bg-card" />
      <div className="h-96 animate-pulse rounded-lg border bg-card" />
    </div>
  );
}
