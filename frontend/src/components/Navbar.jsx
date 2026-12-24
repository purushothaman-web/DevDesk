import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
    Building2,
    Clock,
    Inbox,
    LayoutDashboard,
    LogOut,
    Menu,
    Monitor,
    Moon,
    Sun,
    Ticket,
    User,
    Users,
    X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import Badge from "./ui/Badge";
import BrandMark from "./ui/BrandMark";

const Navbar = () => {
    const { user, logout } = useAuth();
    const { theme, setTheme } = useTheme();
    const navigate = useNavigate();
    const location = useLocation();
    const [drawerOpen, setDrawerOpen] = useState(false);

    const isAdminOrAgent = user?.role === "ADMIN" || user?.role === "AGENT";

    const links = useMemo(() => {
        const base = [];
        if (isAdminOrAgent || user?.role === "SUPER_ADMIN") {
            base.push({ to: "/dashboard", label: "Dashboard", icon: LayoutDashboard });
        }
        if (user?.role !== "ADMIN" && user?.role !== "SUPER_ADMIN") {
            base.push({ to: "/tickets", label: "My Tickets", icon: Ticket });
        }
        if (isAdminOrAgent || user?.role === "SUPER_ADMIN") {
            base.push({ to: "/tickets/all", label: "All Tickets", icon: Inbox });
        }
        if (user?.role === "ADMIN" || user?.role === "SUPER_ADMIN") {
            base.push({ to: "/users", label: "Users", icon: Users });
        }
        if (user?.role === "SUPER_ADMIN") {
            base.push({ to: "/organizations", label: "Organizations", icon: Building2 });
        }
        if (user?.role === "ADMIN") {
            base.push({ to: "/settings/sla", label: "SLA Settings", icon: Clock });
        }
        base.push({ to: "/profile", label: "Profile", icon: User });
        return base;
    }, [isAdminOrAgent, user?.role]);

    const linkClass = (path) => {
        const active = location.pathname === path;
        return active
            ? "bg-(--color-primary-50) text-(--color-primary-700) font-semibold"
            : "text-(--color-text-soft) font-medium hover:bg-(--color-bg-soft) hover:text-(--color-text)";
    };

    const handleLogout = () => {
        setDrawerOpen(false);
        logout();
        navigate("/login");
    };

    const homeRoute = user?.role === "USER" ? "/tickets" : "/dashboard";

    const themeOptions = [
        { value: "system", label: "System", icon: Monitor },
        { value: "light", label: "Light", icon: Sun },
        { value: "dark", label: "Dark", icon: Moon },
    ];

    const sidebarFooter = (
        <div className="space-y-3 border-t border-(--color-border) pt-4">
            <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-xs font-medium text-(--color-text-soft)">Theme</span>
                <div
                    role="group"
                    aria-label="Theme"
                    className="inline-flex items-center rounded-md border border-(--color-border) bg-(--color-surface-muted) p-0.5"
                >
                    {themeOptions.map((opt) => {
                        const Icon = opt.icon;
                        const active = theme === opt.value;
                        return (
                            <button
                                key={opt.value}
                                type="button"
                                onClick={() => setTheme(opt.value)}
                                aria-label={`${opt.label} theme`}
                                aria-pressed={active}
                                title={`${opt.label} theme`}
                                className={`focus-ring inline-flex h-7 w-7 items-center justify-center rounded-sm transition-[background-color,color,box-shadow] duration-140 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                                    active
                                        ? "bg-(--color-surface) text-(--color-text) shadow-(--shadow-xs)"
                                        : "text-(--color-text-muted) hover:text-(--color-text)"
                                }`}
                            >
                                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="flex items-center justify-between gap-2.5 rounded-md border border-(--color-border) bg-(--color-surface-muted) p-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--color-primary-50) text-xs font-bold text-(--color-primary-700)">
                        {user?.name?.charAt(0).toUpperCase() || "U"}
                    </span>
                    <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-(--color-text)">{user?.name}</p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                            <Badge
                                label={user?.role}
                                tone={user?.role === "ADMIN" ? "primary" : user?.role === "AGENT" ? "info" : "neutral"}
                                size="sm"
                            />
                        </div>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={handleLogout}
                    aria-label="Logout"
                    title="Sign out"
                    className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-(--color-text-soft) transition-[background-color,color,transform] duration-140 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-(--color-danger-bg) hover:text-(--color-danger-text) active:scale-95"
                >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
            </div>
        </div>
    );

    return (
        <>
            {/* Desktop Left Sidebar */}
            <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col justify-between border-r border-(--color-border) bg-(--color-surface) px-3.5 py-4 lg:flex">
                <div className="space-y-6">
                    <Link
                        to={homeRoute}
                        className="focus-ring flex items-center gap-2.5 rounded-md px-2 py-1.5 transition-opacity hover:opacity-85"
                    >
                        <BrandMark className="h-7 w-7 shrink-0" />
                        <div className="min-w-0">
                            <span className="block text-[15px] font-bold tracking-tight text-(--color-text) leading-tight">
                                DevDesk
                            </span>
                            {user?.organizationName ? (
                                <span className="block truncate text-[11px] font-medium text-(--color-text-muted)">
                                    {user.organizationName}
                                </span>
                            ) : null}
                        </div>
                    </Link>

                    <nav aria-label="Primary navigation" className="space-y-1">
                        {links.map((link) => {
                            const Icon = link.icon;
                            return (
                                <Link
                                    key={link.to}
                                    to={link.to}
                                    className={`focus-ring flex min-h-10 items-center gap-2.5 rounded-sm px-3 py-2 text-[13.5px] transition-[background-color,color] duration-140 ease-[cubic-bezier(0.23,1,0.32,1)] ${linkClass(link.to)}`}
                                >
                                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span className="truncate">{link.label}</span>
                                </Link>
                            );
                        })}
                    </nav>
                </div>

                {sidebarFooter}
            </aside>

            {/* Mobile Top Bar */}
            <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-(--color-border) bg-(--color-surface)/95 px-4 backdrop-blur-md lg:hidden">
                <Link to={homeRoute} className="focus-ring inline-flex items-center gap-2 rounded-sm px-1 py-1">
                    <BrandMark className="h-7 w-7 shrink-0" />
                    <span className="text-[15px] font-bold tracking-tight text-(--color-text)">DevDesk</span>
                </Link>
                <button
                    type="button"
                    onClick={() => setDrawerOpen((prev) => !prev)}
                    className="focus-ring inline-flex h-10 w-10 items-center justify-center rounded-sm border border-(--color-border) bg-(--color-surface-muted) text-(--color-text) transition-colors hover:bg-(--color-bg-soft)"
                    aria-label="Toggle navigation menu"
                >
                    {drawerOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
                </button>
            </header>

            {/* Mobile Slide-Over Drawer */}
            {drawerOpen && (
                <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
                    <button
                        type="button"
                        className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs"
                        onClick={() => setDrawerOpen(false)}
                        aria-label="Close menu overlay"
                    />
                    <div className="absolute right-0 top-0 flex h-full w-70 flex-col justify-between border-l border-(--color-border) bg-(--color-surface) p-5 shadow-(--shadow-md)">
                        <div>
                            <div className="mb-5 flex items-center justify-between border-b border-(--color-border) pb-3.5">
                                <div className="flex items-center gap-2">
                                    <BrandMark className="h-7 w-7 shrink-0" />
                                    <span className="text-[15px] font-bold text-(--color-text)">DevDesk</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setDrawerOpen(false)}
                                    aria-label="Close navigation menu"
                                    className="focus-ring rounded-sm p-1.5 text-(--color-text-soft) hover:bg-(--color-bg-soft) hover:text-(--color-text)"
                                >
                                    <X className="h-5 w-5" aria-hidden="true" />
                                </button>
                            </div>

                            <nav className="space-y-1">
                                {links.map((link) => {
                                    const Icon = link.icon;
                                    return (
                                        <Link
                                            key={link.to}
                                            to={link.to}
                                            onClick={() => setDrawerOpen(false)}
                                            className={`focus-ring flex min-h-11 items-center gap-2.5 rounded-sm px-3 py-2.5 text-sm ${linkClass(link.to)}`}
                                        >
                                            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                            <span>{link.label}</span>
                                        </Link>
                                    );
                                })}
                            </nav>
                        </div>

                        {sidebarFooter}
                    </div>
                </div>
            )}
        </>
    );
};

export default Navbar;
