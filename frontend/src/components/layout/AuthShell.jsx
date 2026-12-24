import { Link } from "react-router-dom";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import BrandMark from "../ui/BrandMark";
import Card from "../ui/Card";

const themeOptions = [
    { value: "system", label: "System", icon: Monitor },
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
];

const AuthShell = ({ title, subtitle, children, footer }) => {
    const { theme, setTheme } = useTheme();

    return (
        <div className="flex min-h-screen flex-col justify-between bg-(--color-bg) px-4 py-6 sm:px-6">
            <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
                <Link to="/login" className="focus-ring inline-flex items-center gap-2 rounded-sm px-1 py-1 text-lg font-bold tracking-tight text-(--color-text)">
                    <BrandMark className="h-7 w-7 shrink-0" />
                    <span>DevDesk</span>
                </Link>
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
            </header>

            <main className="mx-auto my-auto w-full max-w-105 py-8">
                <Card className="p-6 sm:p-8 shadow-(--shadow-sm)">
                    <div className="mb-6">
                        <h1 className="text-xl font-bold tracking-tight text-(--color-text)">{title}</h1>
                        {subtitle ? <p className="mt-1 text-sm text-(--color-text-soft)">{subtitle}</p> : null}
                    </div>
                    {children}
                    {footer ? (
                        <div className="mt-6 border-t border-(--color-border) pt-5 text-center text-sm text-(--color-text-soft)">
                            {footer}
                        </div>
                    ) : null}
                </Card>
            </main>

            <footer className="mx-auto w-full max-w-5xl text-center text-xs text-(--color-text-soft)">
                DevDesk · Multi-tenant support dispatch
            </footer>
        </div>
    );
};

export default AuthShell;
