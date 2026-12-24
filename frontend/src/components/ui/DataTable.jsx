export const Table = ({ children }) => (
    <div className="overflow-hidden rounded-lg border border-(--color-border) bg-(--color-surface) shadow-(--shadow-xs)">
        <div className="overflow-x-auto">{children}</div>
    </div>
);

export const TableElement = ({ children }) => <table className="min-w-full text-left text-sm">{children}</table>;

export const TableHead = ({ children }) => (
    <thead className="border-b border-(--color-border) bg-(--color-surface-muted) text-(--color-text-soft)">{children}</thead>
);

export const TableRow = ({ children, className = "", ...props }) => (
    <tr
        className={`border-b border-(--color-border) last:border-0 transition-colors duration-140 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-(--color-bg-soft) ${className}`}
        {...props}
    >
        {children}
    </tr>
);

export const Th = ({ children, className = "" }) => (
    <th className={`px-4 py-3 text-xs font-semibold tracking-wide text-(--color-text-soft) ${className}`}>{children}</th>
);

export const Td = ({ children, className = "" }) => (
    <td className={`px-4 py-3.5 text-sm font-medium text-(--color-text) ${className}`}>{children}</td>
);

export const EmptyState = ({ title, description, action = null }) => (
    <div className="rounded-lg border border-dashed border-(--color-border-strong) bg-(--color-surface) p-10 text-center">
        <h3 className="text-base font-semibold text-(--color-text)">{title}</h3>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-(--color-text-soft)">{description}</p>
        {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
);
