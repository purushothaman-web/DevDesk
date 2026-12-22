import { useEffect, useState, useCallback } from "react";
import PageShell from "../components/layout/PageShell";
import { getOrganizations, deleteOrganization } from "../api/organizations";
import toast from "react-hot-toast";
import { Alert, LoadingRows } from "../components/ui/Feedback";
import { EmptyState, Table, TableElement, TableHead, TableRow, Th, Td } from "../components/ui/DataTable";
import Button from "../components/ui/Button";

const OrganizationsPage = () => {
    const [organizations, setOrganizations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [pendingDelete, setPendingDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const fetchOrgs = useCallback(async () => {
        setLoading(true);
        try {
            const res = await getOrganizations();
            setOrganizations(res.data.data);
        } catch (err) {
            setError(err?.response?.data?.message || "Failed to load organizations.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { fetchOrgs(); }, [fetchOrgs]);

    const confirmDelete = async () => {
        if (!pendingDelete) return;
        setDeleting(true);
        try {
            await deleteOrganization(pendingDelete.id);
            setOrganizations((prev) => prev.filter((org) => org.id !== pendingDelete.id));
            toast.success(`Organization "${pendingDelete.name}" deleted.`);
            setPendingDelete(null);
        } catch (err) {
            toast.error(err?.response?.data?.message || "Delete failed.");
        } finally {
            setDeleting(false);
        }
    };

    return (
        <PageShell
            title="Organizations"
            subtitle="Manage registered tenants and workspaces on the platform."
        >
            {error && <Alert tone="danger">{error}</Alert>}

            {loading ? (
                <LoadingRows rows={5} />
            ) : organizations.length === 0 ? (
                <EmptyState
                    title="No Organizations Found"
                    description="There are currently no organizations registered."
                />
            ) : (
                <Table>
                    <TableElement>
                        <TableHead>
                            <tr>
                                <Th>Organization</Th>
                                <Th className="text-center">Members</Th>
                                <Th className="text-center">Tickets</Th>
                                <Th className="hidden sm:table-cell">Created</Th>
                                <Th className="text-right">Actions</Th>
                            </tr>
                        </TableHead>
                        <tbody>
                            {organizations.map((org) => (
                                <TableRow key={org.id}>
                                    <Td>
                                        <p className="font-bold text-(--color-text) tracking-tight">{org.name}</p>
                                    </Td>
                                    <Td className="text-center font-bold tabular-nums text-(--color-text)">{org.userCount}</Td>
                                    <Td className="text-center font-bold tabular-nums text-(--color-text)">{org.ticketCount}</Td>
                                    <Td className="hidden sm:table-cell font-medium text-soft text-[13px] tabular-nums">
                                        {new Date(org.createdAt).toLocaleDateString()}
                                    </Td>
                                    <Td>
                                        <div className="flex justify-end">
                                            <Button
                                                variant="danger"
                                                size="sm"
                                                onClick={() => setPendingDelete(org)}
                                            >
                                                Delete
                                            </Button>
                                        </div>
                                    </Td>
                                </TableRow>
                            ))}
                        </tbody>
                    </TableElement>
                    <div className="border-t border-(--color-border) bg-(--color-surface-muted) px-5 py-3">
                        <p className="text-[11px] font-extrabold uppercase tracking-widest text-soft tabular-nums">
                            {organizations.length} organization{organizations.length !== 1 ? "s" : ""} total
                        </p>
                    </div>
                </Table>
            )}

            {pendingDelete ? (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="delete-org-title"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
                    onKeyDown={(e) => {
                        if (e.key === "Escape") setPendingDelete(null);
                    }}
                >
                    <div className="w-full max-w-md rounded-lg border border-(--color-border) bg-(--color-surface) p-6 shadow-(--shadow-md) space-y-4">
                        <h2 id="delete-org-title" className="text-lg font-bold text-(--color-text)">
                            Delete {pendingDelete.name}?
                        </h2>
                        <p className="text-sm text-(--color-text-soft)">
                            This action permanently deletes <strong>{pendingDelete.name}</strong> and impacts{" "}
                            <strong className="tabular-nums">{pendingDelete.userCount}</strong> member(s) and{" "}
                            <strong className="tabular-nums">{pendingDelete.ticketCount}</strong> ticket(s).
                        </p>
                        <div className="flex justify-end gap-3 pt-2">
                            <Button variant="secondary" onClick={() => setPendingDelete(null)} disabled={deleting}>
                                Cancel
                            </Button>
                            <Button variant="danger" onClick={confirmDelete} loading={deleting}>
                                Confirm Delete
                            </Button>
                        </div>
                    </div>
                </div>
            ) : null}
        </PageShell>
    );
};

export default OrganizationsPage;
