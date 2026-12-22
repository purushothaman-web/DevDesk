import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { resetPassword } from "../api/auth";
import toast from "react-hot-toast";
import AuthShell from "../components/layout/AuthShell";
import Button from "../components/ui/Button";
import { Input } from "../components/ui/Field";
import { Alert } from "../components/ui/Feedback";

const ResetPassword = () => {
    const [searchParams] = useSearchParams();
    const token = searchParams.get("token");
    const navigate = useNavigate();
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        if (!token) return setError("Invalid or missing reset token.");
        if (password !== confirmPassword) return setError("Passwords do not match.");
        if (password.length < 6) return setError("Password must be at least 6 characters.");
        setLoading(true);
        try {
            await resetPassword(token, password);
            toast.success("Password reset successfully.");
            navigate("/login");
        } catch (err) {
            setError(err?.response?.data?.message || "Reset link expired or invalid. Please request a fresh link.");
        } finally {
            setLoading(false);
        }
    };

    if (!token) {
        return (
            <AuthShell
                title="Invalid Link"
                subtitle="This reset link is invalid, expired, or missing a token."
                icon={<svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M5 19h14L12 5 5 19z" /></svg>}
                footer={<Link to="/login" className="focus-ring rounded font-bold text-(--color-primary-700) hover:underline underline-offset-4">Return to Login</Link>}
            >
                <div className="space-y-4 rounded-lg border border-dashed border-(--color-warning-border) bg-(--color-warning-bg) p-5 text-center">
                    <p className="text-[14px] font-semibold text-(--color-text-soft)">
                        Request a fresh password reset link and try again.
                    </p>
                    <Link
                        to="/forgot-password"
                        className="focus-ring inline-flex min-h-11 items-center justify-center rounded-sm bg-(--color-primary-500) px-4 text-sm font-semibold text-white hover:bg-(--color-primary-600)"
                    >
                        Request Fresh Reset Link
                    </Link>
                </div>
            </AuthShell>
        );
    }

    return (
        <AuthShell
            title="Create New Password"
            subtitle="Set a strong, unique password for your account."
            icon={<svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m6-6V9a6 6 0 10-12 0v2M5 11h14a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2z" /></svg>}
            footer={<Link to="/forgot-password" className="focus-ring rounded font-bold text-(--color-primary-700) hover:underline underline-offset-4">Request a fresh link</Link>}
        >
            <form onSubmit={handleSubmit} className="space-y-5">
                {error ? <Alert tone="danger">{error}</Alert> : null}
                <Input
                    label="New Password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min. 6 characters"
                    minLength={6}
                    required
                />
                <Input
                    label="Confirm New Password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    minLength={6}
                    required
                />
                <div className="pt-2">
                    <Button type="submit" className="w-full" size="lg" loading={loading}>
                        Set New Password
                    </Button>
                </div>
            </form>
        </AuthShell>
    );
};

export default ResetPassword;
