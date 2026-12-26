/** Re-mounts on every navigation inside the staff area: a short, smooth fade-in between pages. */
export default function Template({ children }: { children: React.ReactNode }) { return <div className="page-enter">{children}</div>; }
