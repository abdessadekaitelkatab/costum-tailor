/** Skeleton while a staff page loads. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="skeleton h-3 w-28" /><div className="skeleton h-12 w-72 mt-3" />
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mt-8">{Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-28" />)}</div>
      <div className="skeleton h-12 mt-8" />
      <div className="space-y-2 mt-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-14" />)}</div>
    </div>
  );
}
