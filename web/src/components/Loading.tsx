export function Loading({ label = "Yükleniyor" }: { label?: string }) {
  return (
    <div className="space-y-4 enter">
      <div className="text-[11px] uppercase tracking-[0.22em] text-mute">{label}</div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="skeleton h-[72px]" />
        <div className="skeleton h-[72px]" />
        <div className="skeleton h-[72px]" />
        <div className="skeleton h-[72px]" />
      </div>
      <div className="skeleton h-56" />
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="skeleton h-40" />
        <div className="skeleton h-40" />
        <div className="skeleton h-40" />
      </div>
    </div>
  );
}
