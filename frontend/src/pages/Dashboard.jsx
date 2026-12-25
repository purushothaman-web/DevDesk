import { useEffect, useState, useMemo, useCallback } from "react";
import { Link } from "react-router-dom";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, CartesianGrid } from "recharts";
import { AlertTriangle, CheckCircle2, Inbox, Layers, RefreshCw, UserX } from "lucide-react";
import PageShell from "../components/layout/PageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import { Alert, DashboardSkeleton, LoadingRows } from "../components/ui/Feedback";
import Badge from "../components/ui/Badge";
import { Table, TableElement, TableHead, TableRow, Th, Td } from "../components/ui/DataTable";
import SlaCountdown from "../components/ui/SlaCountdown";
import { getDashboardStats, getWorkload, getDeliveries, retryDelivery } from "../api/dashboard";
import { getAllTickets } from "../api/tickets";
import { useAuth } from "../context/AuthContext";
import toast from "react-hot-toast";

const TrendTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    return (
        <div className="rounded-md border border-(--color-border) bg-(--color-surface) px-3 py-2 text-xs shadow-(--shadow-sm)">
            <p className="mb-1 font-semibold text-(--color-text)">{label}</p>
            {payload.map((entry) => (
                <p key={entry.dataKey} className="flex items-center justify-between gap-4 text-(--color-text-soft)">
                    <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
                        {entry.name}
                    </span>
                    <span className="font-semibold tabular-nums text-(--color-text)">{entry.value}</span>
                </p>
            ))}
        </div>
    );
};

const toneForPriority = (priority) => (priority === "HIGH" ? "danger" : priority === "MEDIUM" ? "warning" : "info");
const toneForStatus = (status) => (status === "OPEN" ? "info" : status === "IN_PROGRESS" ? "warning" : status === "RESOLVED" ? "success" : "neutral");
const toneForDelivery = (status) => (status === "ACCEPTED" ? "success" : status === "FAILED" ? "danger" : status === "UNCERTAIN" ? "warning" : "info");

const KpiCard = ({ title, value, hint, icon: Icon, tone = "neutral", to = null }) => {
    const iconTone =
        tone === "danger"
            ? "bg-(--color-danger-bg) text-(--color-danger-text)"
            : tone === "warning"
              ? "bg-(--color-warning-bg) text-(--color-warning-text)"
              : tone === "success"
                ? "bg-(--color-success-bg) text-(--color-success-text)"
                : "bg-(--color-primary-50) text-(--color-primary-700)";

    const valueColor =
        tone === "danger"
            ? "text-(--color-danger-text)"
            : tone === "warning"
              ? "text-(--color-warning-text)"
              : "text-(--color-text)";

    const inner = (
        <Card className={`h-full p-5 ${to ? "transition-[border-color,background-color] duration-140 hover:border-(--color-border-strong) hover:bg-(--color-surface-muted)" : ""}`}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-xs font-medium text-(--color-text-soft)">{title}</p>
                    <p className={`mt-1.5 text-2xl font-bold tabular-nums tracking-tight ${valueColor}`}>{value}</p>
                </div>
                {Icon ? (
                    <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${iconTone}`}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                ) : null}
            </div>
            {hint ? <p className="mt-2.5 truncate text-xs font-medium text-(--color-text-muted)">{hint}</p> : null}
        </Card>
    );

    return to ? (
        <Link to={to} className="focus-ring block rounded-lg">
            {inner}
        </Link>
    ) : (
        inner
    );
};

const AgentDashboard = ({ user }) => {
    const [myTickets, setMyTickets] = useState([]);
    const [loading, setLoading] = useState(true);
    const [nowMs] = useState(() => Date.now());

    useEffect(() => {
        getAllTickets({ assignedToId: user?.id, limit: 10 })
            .then((res) => setMyTickets(res.data.data?.tickets || []))
            .catch(() => {})
            .finally(() => setLoading(false));
    }, [user?.id]);

    const myOpen = myTickets.filter((t) => t.status === "OPEN" || t.status === "IN_PROGRESS").length;
    const myAtRisk = myTickets.filter((t) => {
        if (!t.slaDueAt || t.status === "RESOLVED" || t.status === "CLOSED") return false;
        const msLeft = new Date(t.slaDueAt) - nowMs;
        return msLeft > 0 && msLeft < 2 * 60 * 60 * 1000;
    }).length;
    const myBreached = myTickets.filter((t) => {
        if (!t.slaDueAt || t.status === "RESOLVED" || t.status === "CLOSED") return false;
        return new Date(t.slaDueAt) < nowMs;
    }).length;

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <KpiCard title="SLA Breached" value={loading ? "–" : myBreached} hint="Requires immediate action" icon={AlertTriangle} tone="danger" to="/tickets/all?view=at-risk" />
                <KpiCard title="SLA At Risk" value={loading ? "–" : myAtRisk} hint="Due within 2 hours" icon={Inbox} tone="warning" to="/tickets/all?view=at-risk" />
                <KpiCard title="My Open" value={loading ? "–" : myOpen} hint="Open or in progress" icon={Layers} />
                <KpiCard title="Total Assigned" value={loading ? "–" : myTickets.length} hint="All assigned tickets" icon={CheckCircle2} tone="success" />
            </div>

            <Card className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-(--color-border) bg-(--color-surface-muted) px-5 py-3.5">
                    <h2 className="text-sm font-semibold text-(--color-text)">My Assigned Queue</h2>
                    <Link to="/tickets/all" className="text-xs font-semibold text-(--color-primary-700) hover:underline">
                        Open Dispatch Workbench →
                    </Link>
                </div>
                {loading ? (
                    <div className="p-5"><LoadingRows rows={4} /></div>
                ) : myTickets.length === 0 ? (
                    <div className="px-6 py-12 text-center">
                        <p className="text-sm font-semibold text-(--color-text)">Queue is clear</p>
                        <p className="mt-1 text-xs text-(--color-text-soft)">No tickets assigned to you yet.</p>
                    </div>
                ) : (
                    <ul className="divide-y divide-(--color-border)">
                        {myTickets.map((t) => (
                            <li key={t.id}>
                                <Link to={`/tickets/${t.id}`} className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-(--color-bg-soft)">
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-semibold text-(--color-text)">{t.title}</p>
                                        <div className="mt-1.5 flex items-center gap-2">
                                            <Badge label={t.priority} tone={toneForPriority(t.priority)} size="sm" />
                                            <Badge label={t.status.replace("_", " ")} tone={toneForStatus(t.status)} size="sm" />
                                        </div>
                                    </div>
                                    <div className="shrink-0 text-right tabular-nums">
                                        {t.slaDueAt && t.status !== "RESOLVED" && t.status !== "CLOSED" ? (
                                            <SlaCountdown slaDueAt={t.slaDueAt} compact />
                                        ) : (
                                            <span className="text-xs font-medium text-(--color-text-soft)">{t.status}</span>
                                        )}
                                    </div>
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </Card>
        </div>
    );
};

const AdminDashboard = ({ stats, workload, deliveries, retryingId, onRetryDelivery, trendData, priorityData }) => {
    const activeCount = (stats.open ?? 0) + (stats.inProgress ?? 0);
    const resolvedCount = (stats.resolved ?? 0) + (stats.closed ?? 0);
    const resolutionRate = stats.total > 0 ? Math.round((resolvedCount / stats.total) * 100) : 0;
    const categoryRows = stats.categoryBreakdown || [];
    const maxAgentLoad = Math.max(1, ...workload.map((a) => a.total || 0));

    return (
        <div className="space-y-6">
            {/* Real-Data KPI Row */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <KpiCard
                    title="SLA Breached"
                    value={stats.breached ?? 0}
                    hint={`${stats.atRisk ?? 0} at risk · ${stats.dueToday ?? 0} due today`}
                    icon={AlertTriangle}
                    tone="danger"
                    to="/tickets/all?view=at-risk"
                />
                <KpiCard
                    title="Unassigned Queue"
                    value={stats.unassigned ?? 0}
                    hint="Needs agent triage"
                    icon={UserX}
                    tone="warning"
                    to="/tickets/all?view=unassigned"
                />
                <KpiCard
                    title="Active Tickets"
                    value={activeCount}
                    hint={`${stats.open ?? 0} open · ${stats.inProgress ?? 0} in progress`}
                    icon={Inbox}
                />
                <KpiCard
                    title="Resolved & Closed"
                    value={resolvedCount}
                    hint={`${resolutionRate}% resolution rate (${stats.total ?? 0} total)`}
                    icon={CheckCircle2}
                    tone="success"
                />
            </div>

            {/* Real 7-Day Activity & Priority Split */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <Card className="flex flex-col p-5 lg:col-span-2">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-sm font-semibold text-(--color-text)">7-Day Ticket Activity</h2>
                            <p className="text-xs text-(--color-text-muted)">Actual tickets created vs. resolved over the last 7 days</p>
                        </div>
                        <div className="flex items-center gap-4 text-xs font-medium text-(--color-text-soft)">
                            <span className="flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-[#4f46e5]" />
                                Created
                            </span>
                            <span className="flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-[#10b981]" />
                                Resolved
                            </span>
                        </div>
                    </div>
                    <div className="h-55 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
                                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "var(--color-text-muted)" }} />
                                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "var(--color-text-muted)" }} />
                                <Tooltip content={<TrendTooltip />} />
                                <Area type="monotone" name="Created" dataKey="created" stroke="#4f46e5" strokeWidth={2} fill="#4f46e5" fillOpacity={0.12} />
                                <Area type="monotone" name="Resolved" dataKey="resolved" stroke="#10b981" strokeWidth={2} fill="#10b981" fillOpacity={0.1} />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </Card>

                <Card className="flex flex-col justify-between p-5">
                    <div>
                        <h2 className="text-sm font-semibold text-(--color-text)">Priority Split</h2>
                        <p className="text-xs text-(--color-text-muted)">Distribution across {stats.total ?? 0} tickets</p>
                    </div>
                    {priorityData.length === 0 ? (
                        <div className="flex h-52 items-center justify-center text-sm text-(--color-text-soft)">
                            No priority data yet.
                        </div>
                    ) : (
                        <>
                            <div className="h-44 w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie data={priorityData} cx="50%" cy="50%" innerRadius={44} outerRadius={68} paddingAngle={4} dataKey="value">
                                            {priorityData.map((entry, idx) => (
                                                <Cell key={`cell-${idx}`} fill={entry.color} stroke="none" />
                                            ))}
                                        </Pie>
                                        <Tooltip />
                                    </PieChart>
                                </ResponsiveContainer>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center justify-center gap-4 border-t border-(--color-border) pt-3">
                                {priorityData.map((item) => (
                                    <div key={item.name} className="flex items-center gap-1.5 text-xs font-medium text-(--color-text-soft)">
                                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
                                        <span>{item.name}</span>
                                        <span className="font-semibold tabular-nums text-(--color-text)">{item.value}</span>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                </Card>
            </div>

            {/* Real Analytics Table: Category & Queue Health */}
            <div className="space-y-3">
                <div className="flex items-center justify-between">
                    <div>
                        <h2 className="text-sm font-semibold text-(--color-text)">Queue Analytics by Category</h2>
                        <p className="text-xs text-(--color-text-muted)">Live breakdown of volume, SLA breaches, and resolution rate</p>
                    </div>
                    <Link to="/tickets/all" className="text-xs font-semibold text-(--color-primary-700) hover:underline">
                        View All Tickets →
                    </Link>
                </div>
                <Table>
                    <TableElement>
                        <TableHead>
                            <tr>
                                <Th>Category</Th>
                                <Th className="text-right">Total</Th>
                                <Th className="text-right">Open</Th>
                                <Th className="hidden sm:table-cell text-right">In Progress</Th>
                                <Th className="hidden sm:table-cell text-right">Resolved</Th>
                                <Th className="text-right">Breached</Th>
                                <Th className="hidden md:table-cell text-right">Resolution Rate</Th>
                            </tr>
                        </TableHead>
                        <tbody>
                            {categoryRows.length === 0 ? (
                                <TableRow>
                                    <Td colSpan={7} className="py-8 text-center text-sm text-(--color-text-soft)">
                                        No tickets recorded yet.
                                    </Td>
                                </TableRow>
                            ) : (
                                categoryRows.map((row) => {
                                    const rate = row.total > 0 ? Math.round((row.resolved / row.total) * 100) : 0;
                                    return (
                                        <TableRow key={row.category}>
                                            <Td className="font-semibold text-(--color-text)">{row.category}</Td>
                                            <Td className="text-right tabular-nums font-semibold">{row.total}</Td>
                                            <Td className="text-right tabular-nums text-(--color-info-text)">{row.open}</Td>
                                            <Td className="hidden sm:table-cell text-right tabular-nums text-(--color-warning-text)">{row.inProgress}</Td>
                                            <Td className="hidden sm:table-cell text-right tabular-nums text-(--color-success-text)">{row.resolved}</Td>
                                            <Td className="text-right tabular-nums">
                                                {row.breached > 0 ? (
                                                    <Badge label={row.breached} tone="danger" size="sm" />
                                                ) : (
                                                    <span className="text-xs text-(--color-text-muted)">0</span>
                                                )}
                                            </Td>
                                            <Td className="hidden md:table-cell">
                                                <div className="flex items-center justify-end gap-2.5">
                                                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-(--color-bg-soft)">
                                                        <div
                                                            className="h-full rounded-full bg-(--color-primary-500)"
                                                            style={{ width: `${rate}%` }}
                                                        />
                                                    </div>
                                                    <span className="w-9 text-right text-xs font-semibold tabular-nums text-(--color-text-soft)">{rate}%</span>
                                                </div>
                                            </Td>
                                        </TableRow>
                                    );
                                })
                            )}
                        </tbody>
                    </TableElement>
                </Table>
            </div>

            {/* Agent Workload & Escalation Deliveries */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card className="flex flex-col overflow-hidden">
                    <div className="flex items-center justify-between border-b border-(--color-border) bg-(--color-surface-muted) px-5 py-3.5">
                        <h2 className="text-sm font-semibold text-(--color-text)">Agent Workload</h2>
                        <span className="text-xs font-medium tabular-nums text-(--color-text-muted)">{workload.length} agents</span>
                    </div>
                    {workload.length === 0 ? (
                        <p className="p-5 text-sm text-(--color-text-soft)">No agents configured in this organization yet.</p>
                    ) : (
                        <div className="max-h-72 overflow-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="sticky top-0 z-10 border-b border-(--color-border) bg-(--color-surface) text-xs font-semibold text-(--color-text-soft)">
                                    <tr>
                                        <th className="px-4 py-2.5">Agent</th>
                                        <th className="px-4 py-2.5 text-right">Open</th>
                                        <th className="px-4 py-2.5 text-right">In Prog</th>
                                        <th className="px-4 py-2.5 text-right">Total</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-(--color-border)">
                                    {workload.map((agent) => {
                                        const pct = Math.round(((agent.total || 0) / maxAgentLoad) * 100);
                                        return (
                                            <tr key={agent.id} className="hover:bg-(--color-bg-soft)">
                                                <td className="px-4 py-2.5">
                                                    <p className="max-w-44 truncate font-semibold text-(--color-text)">{agent.name}</p>
                                                    <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-(--color-bg-soft)">
                                                        <div className="h-full rounded-full bg-(--color-primary-400)" style={{ width: `${pct}%` }} />
                                                    </div>
                                                </td>
                                                <td className="px-4 py-2.5 text-right tabular-nums text-(--color-text-soft)">{agent.open}</td>
                                                <td className="px-4 py-2.5 text-right tabular-nums text-(--color-text-soft)">{agent.inProgress}</td>
                                                <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-(--color-text)">{agent.total}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>

                <Card className="flex flex-col overflow-hidden">
                    <div className="flex items-center justify-between border-b border-(--color-border) bg-(--color-surface-muted) px-5 py-3.5">
                        <h2 className="text-sm font-semibold text-(--color-text)">Escalation Deliveries (F5)</h2>
                        <span className="text-xs font-medium tabular-nums text-(--color-text-muted)">{deliveries.length} records</span>
                    </div>
                    {deliveries.length === 0 ? (
                        <p className="p-5 text-sm text-(--color-text-soft)">No SLA escalation deliveries recorded.</p>
                    ) : (
                        <div className="max-h-72 overflow-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="sticky top-0 z-10 border-b border-(--color-border) bg-(--color-surface) text-xs font-semibold text-(--color-text-soft)">
                                    <tr>
                                        <th className="px-4 py-2.5">Ticket</th>
                                        <th className="px-4 py-2.5">Status</th>
                                        <th className="px-4 py-2.5">Reason / Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-(--color-border)">
                                    {deliveries.map((d) => (
                                        <tr key={d.id} className="hover:bg-(--color-bg-soft)">
                                            <td className="px-4 py-2.5">
                                                <Link to={`/tickets/${d.ticketId}`} className="font-semibold text-(--color-primary-700) hover:underline">
                                                    TKT-{d.ticketId}
                                                </Link>
                                                <p className="max-w-44 truncate text-xs text-(--color-text-soft)">{d.ticket?.title || ""}</p>
                                            </td>
                                            <td className="px-4 py-2.5">
                                                <Badge label={d.status} tone={toneForDelivery(d.status)} size="sm" />
                                                <p className="mt-1 text-xs tabular-nums text-(--color-text-muted)">
                                                    Attempts: {d.attempts}
                                                </p>
                                            </td>
                                            <td className="px-4 py-2.5">
                                                {d.lastError && <p className="mb-1 max-w-44 truncate text-xs text-(--color-danger-text)" title={d.lastError}>{d.lastError}</p>}
                                                {(d.status === "FAILED" || d.status === "UNCERTAIN") ? (
                                                    <Button
                                                        size="sm"
                                                        variant="secondary"
                                                        loading={retryingId === d.id}
                                                        onClick={() => onRetryDelivery(d)}
                                                    >
                                                        Retry Delivery
                                                    </Button>
                                                ) : (
                                                    <span className="text-xs text-(--color-text-muted)">Delivered</span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>
            </div>
        </div>
    );
};

const Dashboard = () => {
    const { user } = useAuth();
    const [stats, setStats] = useState(null);
    const [workload, setWorkload] = useState([]);
    const [deliveries, setDeliveries] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [retryingId, setRetryingId] = useState(null);

    const isAgent = user?.role === "AGENT";

    const loadDashboard = useCallback(async ({ silent = false } = {}) => {
        if (!silent) setLoading(true);
        else setRefreshing(true);
        setError("");
        try {
            const res = await getDashboardStats();
            setStats(res.data.data);
            if (!isAgent) {
                const [wRes, dRes] = await Promise.all([getWorkload(), getDeliveries()]);
                setWorkload(wRes.data.data || []);
                setDeliveries(dRes.data.data || []);
            }
        } catch {
            setError("Failed to load dashboard statistics.");
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [isAgent]);

    useEffect(() => {
        loadDashboard();
    }, [loadDashboard]);

    const handleRetryDelivery = async (d) => {
        setRetryingId(d.id);
        try {
            await retryDelivery(d.id, {
                expectedAttempts: d.attempts,
                requestId: `retry-${d.id}-${Date.now()}`,
            });
            toast.success("Escalation delivery accepted.");
            await loadDashboard({ silent: true });
        } catch (err) {
            toast.error(err?.response?.data?.message || "Retry failed.");
            await loadDashboard({ silent: true });
        } finally {
            setRetryingId(null);
        }
    };

    const trendData = useMemo(() => stats?.weeklyTrend || [], [stats]);

    const priorityData = useMemo(() => {
        if (!stats) return [];
        return [
            { name: "High", value: stats.highPriority || 0, color: "#ef4444" },
            { name: "Medium", value: stats.mediumPriority || 0, color: "#f59e0b" },
            { name: "Low", value: stats.lowPriority || 0, color: "#10b981" },
        ].filter((d) => d.value > 0);
    }, [stats]);

    const greeting = (() => {
        const hour = new Date().getHours();
        if (hour < 12) return "Good morning";
        if (hour < 17) return "Good afternoon";
        return "Good evening";
    })();

    return (
        <PageShell
            title={`${greeting}, ${user?.name || "there"}`}
            subtitle={isAgent ? "Your personal dispatch queue and SLA status." : "Live operations overview, queue analytics, and escalation recovery."}
            className="max-w-350"
            actions={
                <Button variant="secondary" size="sm" onClick={() => loadDashboard({ silent: true })} loading={refreshing}>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Refresh</span>
                </Button>
            }
        >
            {error && <Alert tone="danger">{error}</Alert>}

            {loading ? (
                <DashboardSkeleton />
            ) : stats ? (
                isAgent ? (
                    <AgentDashboard user={user} />
                ) : (
                    <AdminDashboard
                        stats={stats}
                        workload={workload}
                        deliveries={deliveries}
                        retryingId={retryingId}
                        onRetryDelivery={handleRetryDelivery}
                        trendData={trendData}
                        priorityData={priorityData}
                    />
                )
            ) : null}
        </PageShell>
    );
};

export default Dashboard;
