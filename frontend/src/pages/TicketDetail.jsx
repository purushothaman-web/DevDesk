import { useEffect, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import PageShell from "../components/layout/PageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Badge from "../components/ui/Badge";
import { Input, Select } from "../components/ui/Field";
import { Alert, LoadingRows } from "../components/ui/Feedback";
import SlaCountdown from "../components/ui/SlaCountdown";
import {
    getTicketById,
    updateTicketStatus,
    updateTicketPriority,
    assignTicket,
    autoAssignTicket,
    updateDueDate,
    addComment,
    deleteTicket,
    getActivityLog,
    updateTicket,
    deleteAttachment,
    getTicketNotes,
    createTicketNote,
    getTicketHandoffs,
    proposeHandoff,
    decideHandoff,
} from "../api/tickets";
import { getAgents } from "../api/auth";
import { useAuth } from "../context/AuthContext";
import toast from "react-hot-toast";

const STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];
const PRIORITIES = ["LOW", "MEDIUM", "HIGH"];
const CATEGORIES = ["Bug", "Feature Request", "Support", "Billing", "Account", "Other"];
const toneForPriority = (priority) => (priority === "HIGH" ? "danger" : priority === "MEDIUM" ? "warning" : "info");
const toneForStatus = (status) => (status === "OPEN" ? "info" : status === "IN_PROGRESS" ? "warning" : status === "RESOLVED" ? "success" : "neutral");

const TagChip = ({ label, onRemove }) => (
    <span className="inline-flex items-center gap-1 rounded-sm bg-(--color-primary-50) border border-(--color-primary-200) px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-(--color-primary-700)">
        #{label}
        {onRemove && (
            <button type="button" onClick={onRemove} aria-label={`Remove tag ${label}`} className="ml-0.5 text-(--color-primary-700) hover:text-(--color-danger-text) leading-none">×</button>
        )}
    </span>
);

const TicketDetail = () => {
    const { id } = useParams();
    const { user } = useAuth();
    const navigate = useNavigate();
    const [ticket, setTicket] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [conflictBanner, setConflictBanner] = useState("");

    // Separate drafts for customer thread vs private notes (never cross-pollinated)
    const [activeTab, setActiveTab] = useState("customer");
    const [comment, setComment] = useState("");
    const [commentLoading, setCommentLoading] = useState(false);

    const [notes, setNotes] = useState([]);
    const [privateNote, setPrivateNote] = useState("");
    const [mentionAgentId, setMentionAgentId] = useState("");
    const [noteLoading, setNoteLoading] = useState(false);

    const [handoffs, setHandoffs] = useState([]);
    const [handoffTargetId, setHandoffTargetId] = useState("");
    const [handoffNote, setHandoffNote] = useState("");
    const [handoffLoading, setHandoffLoading] = useState(false);

    const [assignId, setAssignId] = useState("");
    const [assignLoading, setAssignLoading] = useState(false);
    const [agents, setAgents] = useState([]);
    const [dueDateEdit, setDueDateEdit] = useState(false);
    const [dueDateVal, setDueDateVal] = useState("");
    const [dueDateLoading, setDueDateLoading] = useState(false);
    const [activityLogs, setActivityLogs] = useState([]);
    const [activityOpen, setActivityOpen] = useState(false);
    const [activityLoading, setActivityLoading] = useState(false);

    const [editMode, setEditMode] = useState(false);
    const [editForm, setEditForm] = useState({ title: "", description: "", tags: [], category: "" });
    const [tagInput, setTagInput] = useState("");
    const [editLoading, setEditLoading] = useState(false);

    const isAdmin = user?.role === "ADMIN" || user?.role === "SUPER_ADMIN";
    const isAdminOrAgent = isAdmin || user?.role === "AGENT";
    const isOwner = user?.id === ticket?.userId;
    const canEdit = isOwner || isAdmin;

    const loadTicket = useCallback(async () => {
        try {
            const res = await getTicketById(id);
            const t = res.data.data;
            setTicket(t);
            setConflictBanner("");
            if (t.dueDate) setDueDateVal(t.dueDate.split("T")[0]);
            setEditForm({ title: t.title, description: t.description, tags: t.tags || [], category: t.category || "" });
        } catch (err) {
            setError(err?.response?.data?.message || "Failed to load ticket.");
        } finally {
            setLoading(false);
        }
    }, [id]);

    const loadStaffExtras = useCallback(async () => {
        if (!isAdminOrAgent) return;
        try {
            const [aRes, nRes, hRes] = await Promise.all([
                getAgents(),
                getTicketNotes(id),
                getTicketHandoffs(id),
            ]);
            setAgents(aRes.data.data || []);
            setNotes(nRes.data.data || []);
            setHandoffs(hRes.data.data || []);
        } catch {
            // non-blocking
        }
    }, [id, isAdminOrAgent]);

    useEffect(() => {
        loadTicket();
        loadStaffExtras();
    }, [loadTicket, loadStaffExtras]);

    const handleConflictError = (err, fallbackMsg) => {
        if (err?.response?.status === 409) {
            setConflictBanner(err?.response?.data?.message || "Ticket changed concurrently. Reload while preserving your draft.");
        }
        toast.error(err?.response?.data?.message || fallbackMsg);
    };

    const handleStatusChange = async (status) => {
        try {
            const res = await updateTicketStatus(id, status, { expectedVersion: ticket?.version });
            setTicket((prev) => ({ ...prev, ...res.data.data, status }));
            toast.success(`Status updated to ${status.replace("_", " ")}.`);
        } catch (err) {
            handleConflictError(err, "Status update failed.");
        }
    };

    const handlePriorityChange = async (priority) => {
        try {
            await updateTicketPriority(id, priority);
            setTicket((prev) => ({ ...prev, priority }));
            toast.success(`Priority set to ${priority}.`);
        } catch (err) {
            toast.error(err?.response?.data?.message || "Priority update failed.");
        }
    };

    const handleAssign = async (e) => {
        e.preventDefault();
        if (!assignId) return;
        setAssignLoading(true);
        try {
            const res = await assignTicket(id, assignId, { expectedVersion: ticket?.version });
            setTicket((prev) => ({ ...prev, ...res.data.data }));
            setAssignId("");
            toast.success("Ticket assigned successfully.");
        } catch (err) {
            handleConflictError(err, "Assignment failed.");
        } finally {
            setAssignLoading(false);
        }
    };

    const handleAutoAssign = async () => {
        setAssignLoading(true);
        try {
            const res = await autoAssignTicket(id, {
                expectedVersion: ticket?.version,
                requestId: `auto-${id}-${Date.now()}`,
            });
            if (res.data.data?.queued) {
                toast.error("No eligible agent available; ticket remains queued.");
            } else {
                setTicket((prev) => ({ ...prev, ...res.data.data }));
                toast.success("Assigned via workload balance.");
            }
        } catch (err) {
            handleConflictError(err, "Auto-assignment failed.");
        } finally {
            setAssignLoading(false);
        }
    };

    const handleUnassign = async () => {
        setAssignLoading(true);
        try {
            const res = await assignTicket(id, null, { expectedVersion: ticket?.version });
            setTicket((prev) => ({ ...prev, ...res.data.data, assignedTo: null }));
            toast.success("Assignment cleared.");
        } catch (err) {
            handleConflictError(err, "Unassign failed.");
        } finally {
            setAssignLoading(false);
        }
    };

    const handleDueDateSave = async () => {
        setDueDateLoading(true);
        try {
            await updateDueDate(id, dueDateVal || null);
            setTicket((prev) => ({ ...prev, dueDate: dueDateVal ? new Date(dueDateVal).toISOString() : null }));
            setDueDateEdit(false);
            toast.success("Due date updated.");
        } catch (err) {
            toast.error(err?.response?.data?.message || "Failed to update due date.");
        } finally {
            setDueDateLoading(false);
        }
    };

    const handleComment = async (e) => {
        e.preventDefault();
        if (!comment.trim()) return;
        setCommentLoading(true);
        try {
            const res = await addComment(id, comment);
            setTicket((prev) => ({ ...prev, comments: [...(prev.comments || []), res.data.data] }));
            setComment("");
            toast.success("Customer reply added.");
        } catch (err) {
            toast.error(err?.response?.data?.message || "Failed to add reply.");
        } finally {
            setCommentLoading(false);
        }
    };

    const handleAddPrivateNote = async (e) => {
        e.preventDefault();
        if (!privateNote.trim()) return;
        setNoteLoading(true);
        try {
            const res = await createTicketNote(id, {
                body: privateNote,
                mentionedUserIds: mentionAgentId ? [mentionAgentId] : [],
            });
            setNotes((prev) => [...prev, res.data.data]);
            setPrivateNote("");
            setMentionAgentId("");
            toast.success("Private internal note saved.");
        } catch (err) {
            toast.error(err?.response?.data?.message || "Failed to save note.");
        } finally {
            setNoteLoading(false);
        }
    };

    const handleProposeHandoff = async (e) => {
        e.preventDefault();
        if (!handoffTargetId || !handoffNote.trim()) return;
        setHandoffLoading(true);
        try {
            const res = await proposeHandoff(id, {
                targetAgentId: handoffTargetId,
                note: handoffNote,
                expectedVersion: ticket?.version,
                requestId: `ho-${id}-${Date.now()}`,
            });
            setHandoffs((prev) => [res.data.data, ...prev]);
            setHandoffNote("");
            setHandoffTargetId("");
            toast.success("Shift handoff proposed.");
        } catch (err) {
            handleConflictError(err, "Handoff proposal failed.");
        } finally {
            setHandoffLoading(false);
        }
    };

    const handleDecideHandoff = async (handoffId, decision) => {
        setHandoffLoading(true);
        try {
            await decideHandoff(handoffId, {
                decision,
                requestId: `hodec-${handoffId}-${decision}`,
            });
            toast.success(`Handoff ${decision.toLowerCase()}ed.`);
            await Promise.all([loadTicket(), loadStaffExtras()]);
        } catch (err) {
            handleConflictError(err, "Handoff decision failed.");
        } finally {
            setHandoffLoading(false);
        }
    };

    const handleDelete = async () => {
        try {
            await deleteTicket(id);
            toast.success("Ticket deleted.");
            navigate(user?.role === "USER" ? "/tickets" : "/tickets/all");
        } catch (err) {
            toast.error(err?.response?.data?.message || "Delete failed.");
        }
    };

    const handleActivityToggle = async () => {
        if (!activityOpen && activityLogs.length === 0) {
            setActivityLoading(true);
            try {
                const res = await getActivityLog(id);
                setActivityLogs(res.data.data || []);
            } catch {
                toast.error("Failed to load activity log.");
            } finally {
                setActivityLoading(false);
            }
        }
        setActivityOpen((prev) => !prev);
    };

    const handleEditSave = async (e) => {
        e.preventDefault();
        setEditLoading(true);
        try {
            const res = await updateTicket(id, editForm);
            setTicket((prev) => ({ ...prev, ...res.data.data }));
            setEditMode(false);
            toast.success("Ticket updated.");
        } catch (err) {
            toast.error(err?.response?.data?.message || "Update failed.");
        } finally {
            setEditLoading(false);
        }
    };

    const handleTagAdd = (e) => {
        if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            const val = tagInput.trim().toLowerCase();
            if (val && !editForm.tags.includes(val) && editForm.tags.length < 5) {
                setEditForm((prev) => ({ ...prev, tags: [...prev.tags, val] }));
            }
            setTagInput("");
        }
    };

    const handleAttachmentDelete = async (attachmentId) => {
        try {
            await deleteAttachment(id, attachmentId);
            setTicket((prev) => ({ ...prev, attachments: prev.attachments.filter((a) => a.id !== attachmentId) }));
            toast.success("Attachment deleted.");
        } catch {
            toast.error("Failed to delete attachment.");
        }
    };

    if (loading) return <PageShell title="Loading Ticket..."><LoadingRows rows={5} /></PageShell>;
    if (error || !ticket) return <PageShell title="Ticket Not Found"><Alert tone="danger">{error || "Ticket not found."}</Alert></PageShell>;

    const pendingHandoff = handoffs.find((h) => h.status === "PENDING");

    return (
        <PageShell
            title={ticket.title}
            subtitle={`TKT-${ticket.id} · v${ticket.version ?? 0}`}
            className="max-w-350"
            actions={
                <div className="flex flex-wrap gap-2">
                    {canEdit && <Button variant="secondary" onClick={() => setEditMode((p) => !p)}>{editMode ? "Cancel Edit" : "Edit"}</Button>}
                    {(isAdmin || isOwner) && <Button variant="danger" onClick={handleDelete}>Delete</Button>}
                </div>
            }
        >
            {conflictBanner && (
                <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-(--color-warning-border) bg-(--color-warning-bg) px-4 py-3 text-sm text-(--color-warning-text)">
                    <span>{conflictBanner} (Your unsent draft is preserved.)</span>
                    <Button size="sm" variant="secondary" onClick={() => { loadTicket(); loadStaffExtras(); }}>
                        Reload Latest Ticket
                    </Button>
                </div>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Left Pane: Ticket Body + Labeled Audience Tabs */}
                <div className="lg:col-span-8 min-w-0 space-y-6">
                    <Card className="p-6 space-y-4">
                        {editMode ? (
                            <form onSubmit={handleEditSave} className="space-y-4">
                                <Input label="Title" value={editForm.title} onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))} required />
                                <textarea
                                    aria-label="Description"
                                    value={editForm.description}
                                    onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                                    className="w-full min-h-30 rounded-md border border-(--color-border) bg-(--color-surface-muted) p-3 text-sm"
                                    required
                                />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <Select label="Category" value={editForm.category} onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value }))}>
                                        <option value="">No Category</option>
                                        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                                    </Select>
                                    <Input label="Add Tag" value={tagInput} onChange={(e) => setTagInput(e.target.value)} onKeyDown={handleTagAdd} placeholder="Press Enter" />
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {editForm.tags.map((tag) => (
                                        <TagChip key={tag} label={tag} onRemove={() => setEditForm((p) => ({ ...p, tags: p.tags.filter((t) => t !== tag) }))} />
                                    ))}
                                </div>
                                <Button type="submit" loading={editLoading}>Save Changes</Button>
                            </form>
                        ) : (
                            <>
                                <div className="flex flex-wrap items-center gap-2">
                                    <Badge label={ticket.status.replace("_", " ")} tone={toneForStatus(ticket.status)} />
                                    <Badge label={ticket.priority} tone={toneForPriority(ticket.priority)} />
                                    {ticket.category && <Badge label={ticket.category} tone="neutral" />}
                                    {ticket.tags?.map((tag) => <TagChip key={tag} label={tag} />)}
                                </div>
                                <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[15px] leading-relaxed text-(--color-text)">{ticket.description}</p>
                            </>
                        )}

                        {ticket.attachments?.length > 0 && (
                            <div className="border-t border-(--color-border) pt-4 space-y-2">
                                <h3 className="text-xs font-extrabold uppercase tracking-wider text-(--color-text-soft)">Attachments</h3>
                                <ul className="flex flex-wrap gap-2">
                                    {ticket.attachments.map((att) => (
                                        <li key={att.id} className="inline-flex items-center gap-2 rounded-sm border border-(--color-border) px-3 py-1.5 text-xs">
                                            <span>{att.fileName}</span>
                                            {canEdit && (
                                                <button type="button" onClick={() => handleAttachmentDelete(att.id)} className="text-(--color-danger-text) font-bold">×</button>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </Card>

                    {/* Labeled Tabs: Customer Thread vs Private Notes */}
                    <Card className="overflow-hidden">
                        <div role="tablist" aria-label="Conversation audience" className="flex border-b border-(--color-border) bg-(--color-surface-muted)">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === "customer"}
                                onClick={() => setActiveTab("customer")}
                                className={`focus-ring min-h-11 px-5 text-xs font-extrabold uppercase tracking-wider ${
                                    activeTab === "customer"
                                        ? "border-b-2 border-(--color-primary-500) bg-(--color-surface) text-(--color-primary-700)"
                                        : "text-(--color-text-soft)"
                                }`}
                            >
                                Customer Thread ({ticket.comments?.length || 0})
                            </button>
                            {isAdminOrAgent && (
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === "private"}
                                    onClick={() => setActiveTab("private")}
                                    className={`focus-ring min-h-11 px-5 text-xs font-extrabold uppercase tracking-wider ${
                                        activeTab === "private"
                                            ? "border-b-2 border-(--color-warning-text) bg-(--color-surface) text-(--color-warning-text)"
                                            : "text-(--color-text-soft)"
                                    }`}
                                >
                                    Private Notes ({notes.length})
                                </button>
                            )}
                        </div>

                        {activeTab === "customer" ? (
                            <div className="p-6 space-y-5">
                                <p className="text-xs font-semibold text-(--color-info-text)">Audience: Customer-visible thread</p>
                                <div className="space-y-3">
                                    {(ticket.comments || []).length === 0 ? (
                                        <p className="text-sm text-(--color-text-soft)">No customer replies yet.</p>
                                    ) : (
                                        ticket.comments.map((c) => (
                                            <div key={c.id} className="rounded-sm border border-(--color-border) bg-(--color-surface-muted) p-4">
                                                <div className="flex justify-between text-xs font-bold text-(--color-text-soft) mb-1">
                                                    <span>{c.user?.name} ({c.user?.role})</span>
                                                    <span className="tabular-nums">{new Date(c.createdAt).toLocaleString()}</span>
                                                </div>
                                                <p className="text-sm text-(--color-text) whitespace-pre-wrap">{c.message}</p>
                                            </div>
                                        ))
                                    )}
                                </div>
                                <form onSubmit={handleComment} className="space-y-3 pt-3 border-t border-(--color-border)">
                                    <textarea
                                        aria-label="Customer reply"
                                        value={comment}
                                        onChange={(e) => setComment(e.target.value)}
                                        placeholder="Write a reply visible to the customer..."
                                        className="w-full min-h-24 rounded-md border border-(--color-border) bg-(--color-surface-muted) p-3 text-sm"
                                        required
                                    />
                                    <Button type="submit" loading={commentLoading}>Post Customer Reply</Button>
                                </form>
                            </div>
                        ) : (
                            <div className="p-6 space-y-5 bg-(--color-warning-bg)/20">
                                <p className="text-xs font-bold uppercase tracking-wider text-(--color-warning-text)">
                                    Audience: Staff-only private notes (hidden from customer & exports)
                                </p>
                                <div className="space-y-3">
                                    {notes.length === 0 ? (
                                        <p className="text-sm text-(--color-text-soft)">No private internal notes yet.</p>
                                    ) : (
                                        notes.map((n) => (
                                            <div key={n.id} id={`note-${n.id}`} className="rounded-sm border border-(--color-warning-border) bg-(--color-surface) p-4">
                                                <p className="text-sm text-(--color-text) whitespace-pre-wrap">{n.body}</p>
                                                <p className="mt-1 text-[11px] tabular-nums text-(--color-text-soft)">{new Date(n.createdAt).toLocaleString()}</p>
                                            </div>
                                        ))
                                    )}
                                </div>
                                <form onSubmit={handleAddPrivateNote} className="space-y-3 pt-3 border-t border-(--color-border)">
                                    <Select label="Mention Staff Member (Optional)" value={mentionAgentId} onChange={(e) => setMentionAgentId(e.target.value)}>
                                        <option value="">No mention</option>
                                        {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                                    </Select>
                                    <textarea
                                        aria-label="Private internal note"
                                        value={privateNote}
                                        onChange={(e) => setPrivateNote(e.target.value)}
                                        placeholder="Write a private staff note..."
                                        className="w-full min-h-24 rounded-md border border-(--color-warning-border) bg-(--color-surface) p-3 text-sm"
                                        required
                                    />
                                    <Button type="submit" loading={noteLoading}>Save Private Note</Button>
                                </form>
                            </div>
                        )}
                    </Card>

                    {/* Staff Activity Log */}
                    {isAdminOrAgent && (
                        <Card className="p-5">
                            <Button variant="secondary" onClick={handleActivityToggle} loading={activityLoading}>
                                {activityOpen ? "Hide Activity Log" : "Show Activity Log"}
                            </Button>
                            {activityOpen && (
                                <ul className="mt-4 space-y-2 border-t border-(--color-border) pt-4 text-xs">
                                    {activityLogs.map((log) => (
                                        <li key={log.id} className="flex justify-between gap-2 text-(--color-text-soft)">
                                            <span><strong className="text-(--color-text)">{log.action}</strong> — {log.detail}</span>
                                            <span className="tabular-nums shrink-0">{new Date(log.createdAt).toLocaleString()}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Card>
                    )}
                </div>

                {/* Right Pane: Ownership, SLA, Shift Handoff */}
                <div className="lg:col-span-4 space-y-6">
                    <Card className="p-6 space-y-5">
                        <h2 className="text-xs font-extrabold uppercase tracking-wider text-(--color-text-soft)">Ownership & SLA</h2>

                        {ticket.slaDueAt && ticket.status !== "RESOLVED" && ticket.status !== "CLOSED" && (
                            <SlaCountdown slaDueAt={ticket.slaDueAt} />
                        )}

                        {isAdminOrAgent && (
                            <Select label="Status" value={ticket.status} onChange={(e) => handleStatusChange(e.target.value)}>
                                {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
                            </Select>
                        )}

                        {isAdminOrAgent && (
                            <Select label="Priority" value={ticket.priority} onChange={(e) => handlePriorityChange(e.target.value)}>
                                {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                            </Select>
                        )}

                        <div className="border-t border-(--color-border) pt-4 space-y-3">
                            <p className="text-xs font-bold text-(--color-text-soft)">
                                Assigned To: <strong className="text-(--color-text)">{ticket.assignedTo?.name || "Unassigned"}</strong>
                            </p>
                            {isAdmin && (
                                <form onSubmit={handleAssign} className="space-y-2">
                                    <Select aria-label="Assign agent" value={assignId} onChange={(e) => setAssignId(e.target.value)}>
                                        <option value="">Select agent…</option>
                                        {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                                    </Select>
                                    <div className="flex flex-wrap gap-2">
                                        <Button type="submit" size="sm" loading={assignLoading} disabled={!assignId}>Assign</Button>
                                        <Button type="button" size="sm" variant="secondary" loading={assignLoading} onClick={handleAutoAssign}>Auto-Assign</Button>
                                        {ticket.assignedTo && (
                                            <Button type="button" size="sm" variant="ghost" loading={assignLoading} onClick={handleUnassign}>Unassign</Button>
                                        )}
                                    </div>
                                </form>
                            )}
                        </div>

                        {isAdmin && (
                            <div className="border-t border-(--color-border) pt-4 space-y-2">
                                {dueDateEdit ? (
                                    <div className="flex gap-2 items-end">
                                        <Input label="Due Date" type="date" value={dueDateVal} onChange={(e) => setDueDateVal(e.target.value)} />
                                        <Button size="sm" loading={dueDateLoading} onClick={handleDueDateSave}>Save</Button>
                                    </div>
                                ) : (
                                    <Button size="sm" variant="secondary" onClick={() => setDueDateEdit(true)}>
                                        {ticket.dueDate ? `Due: ${new Date(ticket.dueDate).toLocaleDateString()}` : "Set Due Date"}
                                    </Button>
                                )}
                            </div>
                        )}
                    </Card>

                    {/* F2 Shift Handoff Card */}
                    {isAdminOrAgent && (
                        <Card className="p-6 space-y-4">
                            <h2 className="text-xs font-extrabold uppercase tracking-wider text-(--color-text-soft)">Shift Handoff (F2)</h2>
                            {pendingHandoff ? (
                                <div className="space-y-3 rounded-sm border border-(--color-warning-border) bg-(--color-warning-bg) p-4 text-sm">
                                    <p className="font-bold text-(--color-warning-text)">Pending Handoff</p>
                                    <p className="text-(--color-text)">{pendingHandoff.note}</p>
                                    {user?.id === pendingHandoff.toAgentId && (
                                        <div className="flex gap-2">
                                            <Button size="sm" loading={handoffLoading} onClick={() => handleDecideHandoff(pendingHandoff.id, "ACCEPT")}>Accept</Button>
                                            <Button size="sm" variant="secondary" loading={handoffLoading} onClick={() => handleDecideHandoff(pendingHandoff.id, "DECLINE")}>Decline</Button>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <form onSubmit={handleProposeHandoff} className="space-y-3">
                                    <Select label="Handoff Target Agent" value={handoffTargetId} onChange={(e) => setHandoffTargetId(e.target.value)}>
                                        <option value="">Select target agent…</option>
                                        {agents.filter((a) => a.id !== user?.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                                    </Select>
                                    <Input label="Private Handoff Context" value={handoffNote} onChange={(e) => setHandoffNote(e.target.value)} placeholder="Next steps for incoming agent" />
                                    <Button type="submit" size="sm" variant="secondary" loading={handoffLoading} disabled={!handoffTargetId || !handoffNote.trim()}>
                                        Propose Handoff
                                    </Button>
                                </form>
                            )}
                        </Card>
                    )}
                </div>
            </div>
        </PageShell>
    );
};

export default TicketDetail;
