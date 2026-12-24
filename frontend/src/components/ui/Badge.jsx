const tones = {
    neutral: "bg-(--color-bg-soft) text-(--color-text-soft) border border-(--color-border)",
    info: "bg-(--color-info-bg) text-(--color-info-text) border border-(--color-info-border)",
    success: "bg-(--color-success-bg) text-(--color-success-text) border border-(--color-success-border)",
    warning: "bg-(--color-warning-bg) text-(--color-warning-text) border border-(--color-warning-border)",
    danger: "bg-(--color-danger-bg) text-(--color-danger-text) border border-(--color-danger-border)",
    primary: "bg-(--color-primary-50) text-(--color-primary-700) border border-(--color-primary-200)",
};

const dotColors = {
    neutral: "bg-(--color-text-muted)",
    info: "bg-(--color-info-text)",
    success: "bg-(--color-success-text)",
    warning: "bg-(--color-warning-text)",
    danger: "bg-(--color-danger-text)",
    primary: "bg-(--color-primary-500)",
};

const sizes = {
    sm: "text-[11px] px-2 py-0.5 rounded-full font-semibold gap-1.5",
    md: "text-xs px-2.5 py-0.5 rounded-full font-semibold gap-1.5",
};

const Badge = ({ label, tone = "neutral", size = "md", className = "" }) => (
    <span className={`inline-flex items-center justify-center whitespace-nowrap ${tones[tone] || tones.neutral} ${sizes[size] || sizes.md} ${className}`}>
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColors[tone] || dotColors.neutral}`} aria-hidden="true" />
        <span>{label}</span>
    </span>
);

export default Badge;
