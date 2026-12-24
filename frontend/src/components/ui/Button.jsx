const variants = {
    primary: "bg-(--color-primary-500) text-white shadow-xs hover:bg-(--color-primary-600)",
    secondary: "bg-(--color-surface) text-(--color-text) border border-(--color-border) shadow-xs hover:border-(--color-border-strong) hover:bg-(--color-surface-muted)",
    ghost: "bg-transparent text-(--color-text-soft) hover:bg-(--color-bg-soft) hover:text-(--color-text)",
    danger: "bg-(--color-danger-bg) text-(--color-danger-text) border border-(--color-danger-border) hover:opacity-90",
};

const sizes = {
    sm: "h-9 px-3.5 text-[13px] rounded-sm",
    md: "h-10.5 px-4 text-sm rounded-sm",
    lg: "h-11 px-5 text-sm rounded-sm",
};

const Spinner = () => (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
        <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" className="opacity-80" />
    </svg>
);

const Button = ({
    children,
    type = "button",
    variant = "primary",
    size = "md",
    loading = false,
    disabled = false,
    icon = null,
    fullWidth = false,
    className = "",
    ...props
}) => (
    <button
        type={type}
        disabled={disabled || loading}
        className={[
            "focus-ring inline-flex items-center justify-center gap-2 font-semibold transition-[transform,background-color,border-color,box-shadow,opacity] duration-140 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
            "disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100",
            variants[variant],
            sizes[size],
            fullWidth ? "w-full" : "",
            className,
        ].join(" ")}
        {...props}
    >
        {loading ? <Spinner /> : icon}
        {children}
    </button>
);

export default Button;
