import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { forgotPassword } from "../api/auth";
import toast from "react-hot-toast";
import AuthShell from "../components/layout/AuthShell";
import Button from "../components/ui/Button";
import { Input } from "../components/ui/Field";

const ForgotPassword = () => {
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [cooldown, setCooldown] = useState(0);

    useEffect(() => {
        if (cooldown <= 0) return;
        const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
        return () => clearTimeout(t);
    }, [cooldown]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            await forgotPassword(email);
            setSubmitted(true);
            setCooldown(30);
            toast.success("Reset request processed.");
        } catch (err) {
            toast.error(err?.response?.data?.message || "Failed to send reset link.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthShell
            title="Reset Password"
            subtitle="Enter your email and we'll send a recovery link if an account exists."
            icon={<svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" /></svg>}
            footer={<Link to="/login" className="focus-ring rounded font-bold text-(--color-primary-700) hover:underline underline-offset-4">← Back to Login</Link>}
        >
            {submitted ? (
                <div className="space-y-4 rounded-lg border border-dashed border-(--color-success-border) bg-(--color-success-bg) p-5 text-center">
                    <p className="text-[15px] font-bold text-(--color-text)">Check your inbox</p>
                    <p className="text-[13px] font-medium text-(--color-text-soft)">
                        If an account exists for <strong>{email}</strong>, you&apos;ll receive a reset link shortly.
                    </p>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={cooldown > 0 || loading}
                        onClick={handleSubmit}
                    >
                        {cooldown > 0 ? `Resend available in ${cooldown}s` : "Resend Reset Link"}
                    </Button>
                </div>
            ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                    <Input
                        label="Email Address"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        required
                    />
                    <div className="pt-2">
                        <Button type="submit" className="w-full" size="lg" loading={loading}>
                            Send Reset Link
                        </Button>
                    </div>
                </form>
            )}
        </AuthShell>
    );
};

export default ForgotPassword;
