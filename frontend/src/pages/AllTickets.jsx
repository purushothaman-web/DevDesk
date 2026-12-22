import { useEffect, useState, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import PageShell from "../components/layout/PageShell";
import CreateTicketModal from "../components/CreateTicketModal";
import {
    getAllTickets,
    getAtRiskTickets,
    updateTicketStatus,
    assignTicket,
    autoAssignTicket,
    getTicketChanges,
} from "../api/tickets";
import { getAgents } from "../api/auth";
import { useAuth } from "../context/AuthContext";
import toast from "react-hot-toast";
import Button from "../components/ui/Button";
import Badge from "../components/ui/Badge";
import { Input, Select } from "../components/ui/Field";
import { Alert, LoadingRows } from "../components/ui/Feedback";
import { EmptyState, Table, TableElement, TableHead, TableRow, Th, Td } from "../components/ui/DataTable";
import { getSlaState, formatDateTime } from "../utils/sla";

const STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];
const PRIORITIES = ["LOW", "MEDIUM", "HIGH"];

const toneForPriority = (priority) => (priority === "HIGH" ? "danger" : priority === "MEDIUM" ? "warning" : "info");

const AllTickets = () => {
    const { user } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();
    const isAdmin = user?.role === "ADMIN" || user?.role === "SUPER_ADMIN";

    const initialView = searchParams.get("view") || "team";
    const [activeView, setActiveView] = useState(initialView);
    const [tickets, setTickets] = useState([]);
    const [selectedTicket, setSelectedTicket] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [agents, setAgents] = useState([]);
    const [filters, setFilters] = useState({ status: "", priority: "" });
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [searchTerm, setSearchTerm] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [selectedIds, setSelectedIds] = useState(new Set());
    const [bulkActionLoading, setBulkActionLoading] = useState(false);
    const [showModal, setShowModal] = useState(false);
    const [pendingUpdatesCount, setPendingUpdatesCount] = useState(0);
    const [cursor, setCursor] = useState(0);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(searchTerm), 400);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    const fetchTickets = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            if (activeView === "at-risk") {
                const res = await getAtRiskTickets({ limit: 25 });
                const items = (res.data.data?.items || []).map((i) => ({
                    ...i.ticket,
                    _atRiskReason: i.reason,
                }));
                setTickets(items);
                setTotalPages(1);
                setSelectedTicket((prev) => items.find((t) => t.id === prev?.id) || items[0] || null);
            } else {
                const params = { page, limit: 10 };
                if (filters.status) params.status = filters.status;
                if (filters.priority) params.priority = filters.priority;
                if (activeView === "mine" && user?.id) params.assignedToId = user.id;
                if (debouncedSearch) params.search = debouncedSearch;
                const res = await getAllTickets(params);
                let list = res.data.data.tickets || [];
                if (activeView === "unassigned") {
                    list = list.filter((t) => !t.assignedToId);
                }
                setTickets(list);
                setTotalPages(res.data.data.totalPages || 1);
                setSelectedTicket((prev) => list.find((t) => t.id === prev?.id) || list[0] || null);
            }
            setSelectedIds(new Set());
            setPendingUpdatesCount(0);
        } catch (err) {
            setError(err?.response?.data?.message || "Failed to load tickets.");
        } finally {
            setLoading(false);
        }
    }, [activeView, filters, page, debouncedSearch, user?.id]);

    useEffect(() => {
        fetchTickets();
    }, [fetchTickets]);

    useEffect(() => {
        if (isAdmin) getAgents().then((res) => setAgents(res.data.data || [])).catch(() => {});
    }, [isAdmin]);

    // F3: Poll changes cursor without jumping scroll position
    useEffect(() => {
        const interval = setInterval(async () => {
            try {
                const res = await getTicketChanges(cursor);
                const payload = res.data.data;
                if (payload?.snapshotRequired) {
                    setPendingUpdatesCount((c) => Math.max(c, 1));
                    if (payload.nextCursor) setCursor(payload.nextCursor);
                } else if (payload?.events?.length > 0) {
                    setPendingUpdatesCount((c) => c + payload.events.length);
                    setCursor(payload.nextCursor);
                }
            } catch {
                // silent fallback
            }
        }, 12_000);
        return () => clearInterval(interval);
    }, [cursor]);

    const switchView = (view) => {
        setActiveView(view);
        setPage(1);
        setSearchParams(view === "team" ? {} : { view });
    };

    const handleCreated = (newTicket) => {
        setTickets((prev) => [newTicket, ...prev]);
        setSelectedTicket(newTicket);
        setTotalPages((prev) => Math.max(prev, 1));
    };

    const handleStatusChange = async (ticket, status) => {
        try {
            const res = await updateTicketStatus(ticket.id, status, { expectedVersion: ticket.version });
            const updated = res.data.data;
            setTickets((prev) => prev.map((t) => (t.id === ticket.id ? { ...t, ...updated } : t)));
            if (selectedTicket?.id === ticket.id) setSelectedTicket((p) => ({ ...p, ...updated }));
            toast.success("Status updated.");
        } catch (err) {
            toast.error(err?.response?.data?.message || "Status update failed.");
        }
    };

    const handleAutoAssign = async (ticket) => {
        try {
            const res = await autoAssignTicket(ticket.id, {
                expectedVersion: ticket.version,
                requestId: `auto-${ticket.id}-${Date.now()}`,
            });
            if (res.data.data?.queued) {
                toast.error("No eligible agent available; ticket remains queued.");
                return;
            }
            toast.success("Assigned via workload balance.");
            fetchTickets();
        } catch (err) {
            toast.error(err?.response?.data?.message || "Auto-assignment failed.");
        }
    };

    const toggleSelectAll = () => {
        if (selectedIds.size === tickets.length) setSelectedIds(new Set());
        else setSelectedIds(new Set(tickets.map((ticket) => ticket.id)));
    };

    const toggleSelectOne = (id) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const handleBulkStatus = async (status) => {
        if (!status || selectedIds.size === 0) return;
        setBulkActionLoading(true);
        try {
            await Promise.all([...selectedIds].map((id) => updateTicketStatus(id, status)));
            toast.success("Bulk status update complete.");
            fetchTickets();
        } catch {
            toast.error("Some updates failed.");
        } finally {
            setBulkActionLoading(false);
        }
    };

    const handleBulkAssign = async (agentId) => {
        if (!agentId || selectedIds.size === 0) return;
        setBulkActionLoading(true);
        try {
            await Promise.all([...selectedIds].map((id) => assignTicket(id, agentId)));
            toast.success("Bulk assignment complete.");
            fetchTickets();
        } catch {
            toast.error("Some assignments failed.");
        } finally {
            setBulkActionLoading(false);
        }
    };

    const handleExportCSV = () => {
        const headers = ["ID", "Title", "Requester", "Priority", "Status", "Assigned To", "Due Date", "Created At"];
        const rows = tickets.map((ticket) => [
            ticket.id,
            `"${ticket.title.replace(/"/g, '""')}"`,
            ticket.user?.name || "Unknown",
            ticket.priority,
            ticket.status,
            ticket.assignedTo?.name || "Unassigned",
            ticket.dueDate ? new Date(ticket.dueDate).toLocaleDateString() : "",
            new Date(ticket.createdAt).toLocaleDateString(),
        ]);
        const csvContent = [headers.join(","), ...rows.map((row) => row.join(","))].join("\n");
        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `devdesk-tickets-${new Date().toISOString().split("T")[0]}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

    return (
        <PageShell
            title="Dispatch Workbench"
            subtitle="Dense queue triage, workload assignment, and live updates."
            className="max-w-400"
            actions={
                <div className="flex flex-wrap gap-2">
                    {pendingUpdatesCount > 0 && (
                        <Button variant="secondary" onClick={fetchTickets}>
                            {pendingUpdatesCount} new update{pendingUpdatesCount !== 1 ? "s" : ""} — Refresh
                        </Button>
                    )}
                    <Button onClick={() => setShowModal(true)}>New Ticket</Button>
                    <Button variant="secondary" onClick={handleExportCSV} disabled={tickets.length === 0}>Export CSV</Button>
                </div>
            }
        >
            {error && <Alert tone="danger">{error}</Alert>}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Left Rail: Queue Views */}
                <aside aria-label="Queue views" className="lg:col-span-2 flex flex-row lg:flex-col gap-1.5 overflow-x-auto pb-1">
                    {[
                        { id: "mine", label: "Mine" },
                        { id: "team", label: "Team" },
                        { id: "at-risk", label: "At risk" },
                        { id: "unassigned", label: "Unassigned" },
                    ].map((v) => (
                        <button
                            key={v.id}
                            type="button"
                            onClick={() => switchView(v.id)}
                            className={`focus-ring min-h-11 rounded-sm px-3.5 py-2 text-left text-xs font-extrabold uppercase tracking-wider transition-colors whitespace-nowrap ${
                                activeView === v.id
                                    ? "bg-(--color-primary-500) text-white"
                                    : "border border-(--color-border) bg-(--color-surface) text-(--color-text) hover:bg-(--color-bg-soft)"
                            }`}
                        >
                            {v.label}
                        </button>
                    ))}
                </aside>

                {/* Center Pane: Queue List */}
                <div className="lg:col-span-7 space-y-3 min-w-0">
                    <div className="flex flex-wrap gap-2.5 items-center rounded-md bg-(--color-surface) p-3 border border-(--color-border)">
                        <div className="flex-1 min-w-45">
                            <Input value={searchTerm} onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }} placeholder="Search tickets..." aria-label="Search tickets" />
                        </div>
                        <Select name="status" value={filters.status} onChange={(e) => { setFilters((prev) => ({ ...prev, status: e.target.value })); setPage(1); }} className="w-36" aria-label="Filter by status">
                            <option value="">All Statuses</option>
                            {STATUSES.map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}
                        </Select>
                        <Select name="priority" value={filters.priority} onChange={(e) => { setFilters((prev) => ({ ...prev, priority: e.target.value })); setPage(1); }} className="w-36" aria-label="Filter by priority">
                            <option value="">All Priorities</option>
                            {PRIORITIES.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
                        </Select>
                    </div>

                    {selectedIds.size > 0 && (
                        <div className="flex flex-wrap items-center gap-3 rounded-md border border-dashed border-(--color-primary-300) bg-(--color-primary-50) px-4 py-2.5">
                            <p className="text-xs font-extrabold uppercase tracking-wider text-(--color-primary-700) tabular-nums">{selectedIds.size} selected</p>
                            <Select aria-label="Bulk status" disabled={bulkActionLoading} onChange={(e) => { handleBulkStatus(e.target.value); e.target.value = ""; }} className="w-40">
                                <option value="">Change Status…</option>
                                {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
                            </Select>
                            {isAdmin && (
                                <Select aria-label="Bulk assign" disabled={bulkActionLoading} onChange={(e) => { handleBulkAssign(e.target.value); e.target.value = ""; }} className="w-40">
                                    <option value="">Assign To…</option>
                                    {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                                </Select>
                            )}
                        </div>
                    )}

                    {loading ? (
                        <LoadingRows rows={5} />
                    ) : tickets.length === 0 ? (
                        <EmptyState
                            title="No Tickets in View"
                            description="Adjust filters or create a new ticket to populate this queue."
                        />
                    ) : (
                        <Table>
                            <TableElement>
                                <TableHead>
                                    <tr>
                                        <Th className="w-8">
                                            <input type="checkbox" aria-label="Select all tickets" checked={selectedIds.size === tickets.length && tickets.length > 0} onChange={toggleSelectAll} />
                                        </Th>
                                        <Th>Title</Th>
                                        <Th className="hidden sm:table-cell">Priority</Th>
                                        <Th>Status</Th>
                                        <Th className="hidden md:table-cell">SLA</Th>
                                        <Th className="text-right">Actions</Th>
                                    </tr>
                                </TableHead>
                                <tbody>
                                    {tickets.map((ticket) => {
                                        const slaState = getSlaState(ticket);
                                        const isSelected = selectedTicket?.id === ticket.id;
                                        return (
                                            <TableRow
                                                key={ticket.id}
                                                onClick={() => setSelectedTicket(ticket)}
                                                className={`cursor-pointer ${isSelected ? "border-l-4 border-l-(--color-primary-500) bg-(--color-primary-50)/50" : ""}`}
                                            >
                                                <Td onClick={(e) => e.stopPropagation()}>
                                                    <input type="checkbox" aria-label={`Select ${ticket.title}`} checked={selectedIds.has(ticket.id)} onChange={() => toggleSelectOne(ticket.id)} />
                                                </Td>
                                                <Td className="font-bold text-(--color-text) max-w-55 truncate">
                                                    <div>{ticket.title}</div>
                                                    <div className="text-[11px] font-medium text-(--color-text-soft)">
                                                        {ticket.assignedTo?.name || "Unassigned"}
                                                    </div>
                                                </Td>
                                                <Td className="hidden sm:table-cell">
                                                    <Badge label={ticket.priority} tone={toneForPriority(ticket.priority)} />
                                                </Td>
                                                <Td onClick={(e) => e.stopPropagation()}>
                                                    <select
                                                        aria-label={`Status for ${ticket.title}`}
                                                        value={ticket.status}
                                                        onChange={(e) => handleStatusChange(ticket, e.target.value)}
                                                        className="focus-ring rounded-sm border border-(--color-border) bg-(--color-surface-muted) px-2 py-1 text-[11px] font-bold uppercase text-(--color-text)"
                                                    >
                                                        {STATUSES.map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}
                                                    </select>
                                                </Td>
                                                <Td className="hidden md:table-cell tabular-nums">
                                                    {slaState ? (
                                                        <div>
                                                            <Badge label={slaState.label} tone={slaState.tone} size="sm" />
                                                            <p className="text-[10px] text-(--color-text-soft) mt-0.5">{formatDateTime(ticket.slaDueAt)}</p>
                                                        </div>
                                                    ) : <span className="text-xs text-(--color-text-muted)">N/A</span>}
                                                </Td>
                                                <Td onClick={(e) => e.stopPropagation()}>
                                                    <div className="flex justify-end">
                                                        <Link
                                                            to={`/tickets/${ticket.id}`}
                                                            className="focus-ring inline-flex min-h-9 items-center rounded-sm border border-(--color-border) bg-(--color-surface-muted) px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-(--color-text) hover:bg-(--color-primary-50)"
                                                        >
                                                            View →
                                                        </Link>
                                                    </div>
                                                </Td>
                                            </TableRow>
                                        );
                                    })}
                                </tbody>
                            </TableElement>
                            {totalPages > 1 && (
                                <div className="flex items-center justify-between border-t border-(--color-border) bg-(--color-surface-muted) px-5 py-3">
                                    <p className="text-xs font-bold tabular-nums text-(--color-text-soft)">Page {page} of {totalPages}</p>
                                    <div className="flex gap-2">
                                        <Button size="sm" variant="secondary" disabled={page === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>← Prev</Button>
                                        <Button size="sm" variant="secondary" disabled={page === totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next →</Button>
                                    </div>
                                </div>
                            )}
                        </Table>
                    )}
                </div>

                {/* Right Pane: Selected Ticket & Next Action */}
                <aside aria-label="Selected conversation preview" className="hidden lg:block lg:col-span-3">
                    <div className="sticky top-20 rounded-md border border-(--color-border) bg-(--color-surface) p-5 space-y-4">
                        {selectedTicket ? (
                            <>
                                <div className="flex items-center justify-between gap-2 border-b border-(--color-border) pb-3">
                                    <span className="font-mono text-xs font-bold tabular-nums text-(--color-text-soft)">v{selectedTicket.version ?? 0}</span>
                                    <Badge label={selectedTicket.priority} tone={toneForPriority(selectedTicket.priority)} size="sm" />
                                </div>
                                <h2 className="text-base font-bold text-(--color-text)">{selectedTicket.title}</h2>
                                <p className="text-sm text-(--color-text-soft) line-clamp-4">{selectedTicket.description}</p>
                                <dl className="space-y-1.5 text-xs border-t border-(--color-border) pt-3">
                                    <div className="flex justify-between">
                                        <dt className="text-(--color-text-soft)">Owner</dt>
                                        <dd className="font-bold">{selectedTicket.assignedTo?.name || "Unassigned"}</dd>
                                    </div>
                                    <div className="flex justify-between">
                                        <dt className="text-(--color-text-soft)">Requester</dt>
                                        <dd className="font-bold">{selectedTicket.user?.name || "—"}</dd>
                                    </div>
                                </dl>
                                <div className="flex flex-col gap-2 pt-2">
                                    <Button variant="secondary" onClick={() => handleAutoAssign(selectedTicket)}>
                                        Auto-Assign (Workload)
                                    </Button>
                                    <Link
                                        to={`/tickets/${selectedTicket.id}`}
                                        className="focus-ring inline-flex min-h-11 items-center justify-center rounded-sm bg-(--color-primary-500) px-4 text-sm font-semibold text-white hover:bg-(--color-primary-600)"
                                    >
                                        Open Full Thread
                                    </Link>
                                </div>
                            </>
                        ) : (
                            <p className="text-sm text-(--color-text-soft)">Select a ticket row to inspect details and dispatch actions.</p>
                        )}
                    </div>
                </aside>
            </div>

            {showModal && (
                <CreateTicketModal
                    isOpen={showModal}
                    onClose={() => setShowModal(false)}
                    onCreated={handleCreated}
                />
            )}
        </PageShell>
    );
};

export default AllTickets;
