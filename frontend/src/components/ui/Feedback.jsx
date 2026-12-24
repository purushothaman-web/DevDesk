export const Alert = ({ tone = "info", children, className = "" }) => (
    <div className={`rounded-md px-4 py-3 text-sm font-medium ${tone === "danger" ? "tone-danger" : tone === "success" ? "tone-success" : tone === "warning" ? "tone-warning" : "tone-info"} ${className}`}>
        {children}
    </div>
);

export const LoadingRows = ({ rows = 4 }) => (
    <div className="overflow-hidden rounded-lg border border-(--color-border) bg-(--color-surface) divide-y divide-(--color-border)" aria-busy="true" aria-label="Loading">
        {Array.from({ length: rows }).map((_, index) => (
            <div key={index} className="flex items-center justify-between gap-4 px-5 py-4 animate-pulse">
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <div className="h-2.5 w-2.5 shrink-0 rounded-full bg-(--color-border)" />
                    <div className="min-w-0 flex-1 space-y-2">
                        <div className="h-3.5 w-2/5 max-w-60 rounded-sm bg-(--color-bg-soft)" />
                        <div className="h-2.5 w-1/4 max-w-32 rounded-sm bg-(--color-bg-soft)" />
                    </div>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                    <div className="h-5 w-16 rounded-full bg-(--color-bg-soft)" />
                    <div className="hidden h-5 w-16 rounded-full bg-(--color-bg-soft) sm:block" />
                </div>
            </div>
        ))}
    </div>
);

export const DashboardSkeleton = () => (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading dashboard">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="rounded-lg border border-(--color-border) bg-(--color-surface) p-5 space-y-3">
                    <div className="h-3 w-24 rounded-sm bg-(--color-bg-soft)" />
                    <div className="h-7 w-14 rounded-sm bg-(--color-bg-soft)" />
                    <div className="h-2.5 w-20 rounded-sm bg-(--color-bg-soft)" />
                </div>
            ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="h-72 rounded-lg border border-(--color-border) bg-(--color-surface) p-6 lg:col-span-2" />
            <div className="h-72 rounded-lg border border-(--color-border) bg-(--color-surface) p-6" />
        </div>
    </div>
);
