import { useEffect, useState } from "react";
import PageShell from "../components/layout/PageShell";
import { updateProfile, getSessions, revokeSession, revokeAllSessions } from "../api/auth";
import { useAuth } from "../context/AuthContext";
import toast from "react-hot-toast";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Badge from "../components/ui/Badge";
import { Input } from "../components/ui/Field";
import { Alert } from "../components/ui/Feedback";

const Profile = () => {
    const { user } = useAuth();
    const [formData, setFormData] = useState({
        name: user?.name || "",
        password: "",
        confirmPassword: "",
    });
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [sessions, setSessions] = useState([]);

    useEffect(() => {
        getSessions()
            .then((res) => setSessions(res.data.data || []))
            .catch(() => {});
    }, []);

    const handleRevokeOne = async (sessionId) => {
        try {
            await revokeSession(sessionId);
            setSessions((prev) => prev.filter((s) => s.id !== sessionId));
            toast.success("Session revoked.");
        } catch {
            toast.error("Failed to revoke session.");
        }
    };

    const handleRevokeAll = async () => {
        try {
            await revokeAllSessions();
            setSessions([]);
            toast.success("All sessions revoked.");
        } catch {
            toast.error("Failed to revoke sessions.");
        }
    };

    const handleChange = (e) => {
        setError("");
        setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        if (formData.password && formData.password !== formData.confirmPassword) {
            return setError("Passwords do not match.");
        }
        setLoading(true);
        try {
            const updateData = { name: formData.name };
            if (formData.password) updateData.password = formData.password;
            await updateProfile(updateData);
            toast.success("Profile updated successfully.");
            setFormData((prev) => ({ ...prev, password: "", confirmPassword: "" }));
        } catch (err) {
            setError(err?.response?.data?.message || "Failed to update profile.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <PageShell title="My Profile" subtitle="Account identity and editable security details." className="max-w-4xl mx-auto">
            <div className="space-y-6">
                {/* Read-only Account Identity */}
                <Card className="p-6">
                    <h2 className="text-[13px] font-extrabold uppercase tracking-wider text-(--color-text-soft) mb-4">Verified Identity</h2>
                    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-sm">
                        <div>
                            <dt className="text-xs font-semibold text-(--color-text-soft)">Email</dt>
                            <dd className="mt-1 font-bold text-(--color-text)">{user?.email || "—"}</dd>
                        </div>
                        <div>
                            <dt className="text-xs font-semibold text-(--color-text-soft)">Role</dt>
                            <dd className="mt-1"><Badge label={user?.role || "USER"} tone="primary" size="sm" /></dd>
                        </div>
                        <div>
                            <dt className="text-xs font-semibold text-(--color-text-soft)">Organization</dt>
                            <dd className="mt-1 font-bold text-(--color-text)">{user?.organizationName || user?.organizationId || "Platform"}</dd>
                        </div>
                    </dl>
                </Card>

                {/* Editable Fields */}
                <Card className="p-6 sm:p-8">
                    <form onSubmit={handleSubmit} className="space-y-6">
                        {error ? <Alert tone="danger">{error}</Alert> : null}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pb-6 border-b border-(--color-border)">
                            <div>
                                <h3 className="text-[14px] font-extrabold text-(--color-text) tracking-wider uppercase mb-1">Display Name</h3>
                                <p className="text-[13px] text-(--color-text-soft)">Visible to your team and requesters.</p>
                            </div>
                            <div className="md:col-span-2 space-y-4">
                                <Input label="Email Address" type="email" value={user?.email || ""} disabled className="bg-(--color-bg-soft) text-(--color-text-muted) border-dashed" />
                                <Input label="Full Name" name="name" value={formData.name} onChange={handleChange} required />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <div>
                                <h3 className="text-[14px] font-extrabold text-(--color-text) tracking-wider uppercase mb-1">Password</h3>
                                <p className="text-[13px] text-(--color-text-soft)">Leave blank to keep your current password.</p>
                            </div>
                            <div className="md:col-span-2 space-y-4">
                                <Input label="New Password" type="password" name="password" value={formData.password} onChange={handleChange} placeholder="Leave blank to keep current password" />
                                <Input label="Confirm New Password" type="password" name="confirmPassword" value={formData.confirmPassword} onChange={handleChange} placeholder="Re-enter new password" />
                            </div>
                        </div>

                        <div className="flex justify-end pt-4 border-t border-(--color-border)">
                            <Button type="submit" loading={loading} size="lg">Save Changes</Button>
                        </div>
                    </form>
                </Card>

                {/* Active Sessions (AUTH1) */}
                <Card className="p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-[13px] font-extrabold uppercase tracking-wider text-(--color-text-soft)">Active Sessions</h2>
                        {sessions.length > 0 && (
                            <Button size="sm" variant="danger" onClick={handleRevokeAll}>Revoke All</Button>
                        )}
                    </div>
                    {sessions.length === 0 ? (
                        <p className="text-sm text-(--color-text-soft)">No active session records found.</p>
                    ) : (
                        <ul className="divide-y divide-(--color-border) text-sm">
                            {sessions.map((s) => (
                                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                                    <div>
                                        <p className="font-semibold text-(--color-text)">
                                            {s.userAgent || "Browser session"} {s.isCurrent ? "(Current)" : ""}
                                        </p>
                                        <p className="text-xs tabular-nums text-(--color-text-soft)">
                                            Created {new Date(s.createdAt).toLocaleString()}
                                        </p>
                                    </div>
                                    <Button size="sm" variant="secondary" onClick={() => handleRevokeOne(s.id)}>Revoke</Button>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            </div>
        </PageShell>
    );
};

export default Profile;
