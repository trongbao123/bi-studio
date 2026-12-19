/**
 * Khung xương trang một video khi đang tải: đầu trang, dải bước, hai cột.
 * @returns khung xương
 */
export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-[1680px] animate-pulse space-y-6 px-4 py-6 lg:px-8" aria-busy>
      <div className="h-11 w-48 rounded-xl bg-white/10" />
      <div className="h-8 w-2/3 rounded-lg bg-white/10" />
      <div className="h-14 rounded-xl bg-white/10" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_460px]">
        <div className="aspect-video rounded-2xl bg-white/10" />
        <div className="h-72 rounded-2xl bg-white/10" />
      </div>
    </div>
  );
}
