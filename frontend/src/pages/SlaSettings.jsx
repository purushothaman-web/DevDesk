import { useEffect, useState } from "react";
import PageShell from "../components/layout/PageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import { Input, Select } from "../components/ui/Field";
import { Alert, LoadingRows } from "../components/ui/Feedback";
import { getOrganizationSla, updateOrganizationSla, previewOrganizationSla } from "../api/organizations";
import toast from "react-hot-toast";

const TIMEZONES = ["UTC", "America/New_York", "Europe/London", "Asia/Kolkata", "Asia/Singapore"];

const SlaField = ({ label, description, name, value, onChange }) => (
    <div className="grid grid-cols-1 md:grid-cols-3 items-start gap-4 py-5 border-b border-(--color-border) last:border-0">
        <div className="md:col-span-2">
            <p className="text-[14px] font-extrabold text-(--color-text) tracking-wide">{label}</p>
            <p className="mt-0.5 text-[13px] font-medium text-(--color-text-soft)">{description}</p>
        </div>
        <div className="flex items-center gap-2">
            <Input
                name={name}
                aria-label={label}
                type="number"
                min={1}
                max={720}
                value={value}
                onChange={onChange}
                required
                className="text-center font-bold text-lg w-28 tabular-nums"
            />
            <span className="text-[13px] font-bold text-(--color-text-soft) shrink-0">hours</span>
        </div>
    </div>
);

const SlaSettings = () => {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [previewing, setPreviewing] = useState(false);
    const [error, setError] = useState("");
    const [preview, setPreview] = useState(null);
    const [policyVersion, setPolicyVersion] = useState(1);
    const [form, setForm] = useState({
        slaLowHours: 72,
        slaMediumHours: 24,
        slaHighHours: 4,
        slaTimezone: "UTC",
        holidaysText: "",
    });

    useEffect(() => {
        const fetchSla = async () => {
            setLoading(true);
            try {
                const res = await getOrganizationSla();
                const d = res.data.data;
                setPolicyVersion(d.slaPolicyVersion || 1);
                setForm({
                    slaLowHours: d.slaLowHours,
                    slaMediumHours: d.slaMediumHours,
                    slaHighHours: d.slaHighHours,
                    slaTimezone: d.slaTimezone || "UTC",
                    holidaysText: Array.isArray(d.holidays) ? d.holidays.join(", ") : "",
                });
            } catch (err) {
                setError(err?.response?.data?.message || "Failed to load SLA settings.");
            } finally {
                setLoading(false);
            }
        };
        fetchSla();
    }, []);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm((prev) => ({
            ...prev,
            [name]: name.startsWith("sla") && name !== "slaTimezone" ? Number.parseInt(value || "0", 10) : value,
        }));
    };

    const parseHolidays = () =>
        form.holidaysText
            .split(",")
            .map((s) => s.trim())
            .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));

    const handlePreview = async () => {
        setPreviewing(true);
        setError("");
        try {
            const res = await previewOrganizationSla({
                slaLowHours: form.slaLowHours,
                slaMediumHours: form.slaMediumHours,
                slaHighHours: form.slaHighHours,
                slaTimezone: form.slaTimezone,
                holidays: parseHolidays(),
            });
            setPreview(res.data.data);
        } catch (err) {
            setError(err?.response?.data?.message || "Failed to run SLA preview.");
        } finally {
            setPreviewing(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);
        setError("");
        try {
            const res = await updateOrganizationSla({
                slaLowHours: form.slaLowHours,
                slaMediumHours: form.slaMediumHours,
                slaHighHours: form.slaHighHours,
                slaTimezone: form.slaTimezone,
                holidays: parseHolidays(),
                expectedVersion: policyVersion,
            });
            setPolicyVersion(res.data.data.slaPolicyVersion || policyVersion + 1);
            toast.success("SLA settings updated successfully.");
        } catch (err) {
            setError(err?.response?.data?.message || "Failed to update SLA settings.");
            toast.error(err?.response?.data?.message || "Failed to update SLA settings.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <PageShell
            title="SLA Settings"
            subtitle="Configure timezone, holiday closures, and resolution targets (applies to future tickets)."
        >
            {error && <Alert tone="danger">{error}</Alert>}

            {loading ? (
                <LoadingRows rows={3} />
            ) : (
                <div className="max-w-4xl space-y-6">
                    <div className="rounded-lg bg-(--color-primary-50) border border-dashed border-(--color-primary-200) px-5 py-4 text-[13px] font-medium text-(--color-primary-700)">
                        Policy version <strong className="tabular-nums">v{policyVersion}</strong>. Updates affect <strong>future tickets</strong> only; existing ticket deadlines and history stay unchanged.
                    </div>

                    <Card className="p-6">
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pb-4 border-b border-(--color-border)">
                                <Select
                                    label="Organization Timezone"
                                    name="slaTimezone"
                                    value={form.slaTimezone}
                                    onChange={handleChange}
                                >
                                    {TIMEZONES.map((tz) => (
                                        <option key={tz} value={tz}>{tz}</option>
                                    ))}
                                </Select>
                                <Input
                                    label="Holiday Closures (YYYY-MM-DD, comma-separated)"
                                    name="holidaysText"
                                    value={form.holidaysText}
                                    onChange={handleChange}
                                    placeholder="e.g. 2026-12-25, 2027-01-01"
                                />
                            </div>

                            <SlaField
                                label="High Priority"
                                description="Urgent issues — critical bugs, outages, security concerns."
                                name="slaHighHours"
                                value={form.slaHighHours}
                                onChange={handleChange}
                            />
                            <SlaField
                                label="Medium Priority"
                                description="Important issues impacting productivity with a workaround."
                                name="slaMediumHours"
                                value={form.slaMediumHours}
                                onChange={handleChange}
                            />
                            <SlaField
                                label="Low Priority"
                                description="General inquiries and non-blocking requests."
                                name="slaLowHours"
                                value={form.slaLowHours}
                                onChange={handleChange}
                            />

                            <div className="flex flex-wrap justify-end gap-3 pt-4">
                                <Button type="button" variant="secondary" loading={previewing} onClick={handlePreview}>
                                    Preview Impact
                                </Button>
                                <Button type="submit" loading={saving} size="lg">
                                    Save Settings
                                </Button>
                            </div>
                        </form>
                    </Card>

                    {preview ? (
                        <Card className="p-6 space-y-4" aria-live="polite">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2 className="text-sm font-extrabold uppercase tracking-wider text-(--color-text)">
                                    Before / After SLA Policy Preview
                                </h2>
                                <span className="text-xs font-semibold tabular-nums text-(--color-text-soft)">
                                    Simulated at {new Date(preview.asOf).toLocaleString()}
                                </span>
                            </div>
                            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 tabular-nums">
                                <div className="rounded-sm bg-(--color-surface-muted) p-4">
                                    <p className="text-xs font-semibold text-(--color-text-soft)">Current Breached</p>
                                    <p className="mt-1 text-2xl font-extrabold text-(--color-text)">{preview.currentBreachedCount}</p>
                                </div>
                                <div className="rounded-sm bg-(--color-warning-bg) p-4">
                                    <p className="text-xs font-semibold text-(--color-warning-text)">Proposed Breached</p>
                                    <p className="mt-1 text-2xl font-extrabold text-(--color-warning-text)">{preview.proposedBreachedCount}</p>
                                </div>
                                <div className="rounded-sm bg-(--color-surface-muted) p-4">
                                    <p className="text-xs font-semibold text-(--color-text-soft)">Excluded</p>
                                    <p className="mt-1 text-2xl font-extrabold text-(--color-text)">{preview.excludedCount}</p>
                                </div>
                            </div>
                            <table className="w-full text-left text-sm">
                                <thead className="border-b border-(--color-border) text-xs uppercase text-(--color-text-soft)">
                                    <tr>
                                        <th className="py-2">Priority</th>
                                        <th className="py-2 text-right">Open</th>
                                        <th className="py-2 text-right">Current Breached</th>
                                        <th className="py-2 text-right">Proposed Breached</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-(--color-border) tabular-nums">
                                    {["HIGH", "MEDIUM", "LOW"].map((p) => (
                                        <tr key={p}>
                                            <td className="py-2 font-bold">{p}</td>
                                            <td className="py-2 text-right">{preview.byPriority[p].total}</td>
                                            <td className="py-2 text-right">{preview.byPriority[p].currentBreached}</td>
                                            <td className="py-2 text-right font-bold">{preview.byPriority[p].proposedBreached}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </Card>
                    ) : null}
                </div>
            )}
        </PageShell>
    );
};

export default SlaSettings;
