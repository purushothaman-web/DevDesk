import { useId, useState } from "react";

const Wrapper = ({ htmlFor, label, hint, error, required, children }) => (
    <div className="space-y-1.5">
        {label && (
            <label htmlFor={htmlFor} className="block text-[13px] font-semibold text-(--color-text)">
                {label} {required ? <span className="text-(--color-danger-text)">*</span> : null}
            </label>
        )}
        {children}
        {error ? <p className="text-[13px] font-medium text-(--color-danger-text)">{error}</p> : null}
        {!error && hint ? <p className="text-[12px] text-(--color-text-muted)">{hint}</p> : null}
    </div>
);

const controlBase =
    "w-full rounded-sm border border-(--color-border) bg-(--color-surface-muted) px-3.5 py-2.5 text-[14px] font-medium text-(--color-text) placeholder:text-(--color-text-muted) placeholder:font-normal transition-[border-color,background-color,box-shadow] duration-140 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-(--color-border-strong) focus:bg-(--color-surface) focus:border-(--color-primary-400) focus:ring-3 focus:ring-(--color-primary-100) focus:outline-none";

const EyeIcon = ({ open }) =>
    open ? (
        <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18M10.584 10.587a2 2 0 002.828 2.829M9.363 5.365A9.466 9.466 0 0112 5c4.478 0 8.268 2.943 9.543 7a9.97 9.97 0 01-1.563 3.029m-5.858.908a3 3 0 01-4.243-4.243M6.228 6.228A10.45 10.45 0 002.458 12C3.732 16.057 7.523 19 12 19c1.55 0 3.024-.353 4.337-.983" />
        </svg>
    ) : (
        <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
    );

export const Input = ({
    id,
    label,
    hint,
    error,
    required,
    className = "",
    sensitive = false,
    sensitiveLabel = "password",
    allowReveal = true,
    type,
    ...props
}) => {
    const generatedId = useId();
    const controlId = id || generatedId;
    const [isVisible, setIsVisible] = useState(false);
    const isRevealable = allowReveal && (type === "password" || sensitive);
    const baseType = type ?? (sensitive ? "password" : "text");
    const resolvedType = isRevealable ? (isVisible ? "text" : baseType) : baseType;

    return (
        <Wrapper htmlFor={controlId} label={label} hint={hint} error={error} required={required}>
            <div className="relative flex items-center">
                <input
                    id={controlId}
                    required={required}
                    className={`${controlBase} ${isRevealable ? "pr-20" : ""} ${error ? "border-(--color-danger-border)! focus:border-(--color-danger-text)! focus:ring-(--color-danger-bg)!" : ""} ${className}`}
                    type={resolvedType}
                    {...props}
                />
                {isRevealable ? (
                    <button
                        type="button"
                        aria-label={`${isVisible ? "Hide" : "Show"} ${sensitiveLabel}`}
                        aria-pressed={isVisible}
                        className="absolute right-1.5 inline-flex h-8 min-w-16 items-center justify-center gap-1 rounded-sm px-2 text-xs font-medium text-(--color-text-soft) transition-[transform,background-color,color] duration-140 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-(--color-bg-soft) hover:text-(--color-text) active:scale-95 focus-visible:ring-2 focus-visible:ring-(--color-primary-300) focus:outline-none"
                        onClick={() => setIsVisible((prev) => !prev)}
                    >
                        <EyeIcon open={isVisible} />
                        <span>{isVisible ? "Hide" : "Show"}</span>
                    </button>
                ) : null}
            </div>
        </Wrapper>
    );
};

export const Select = ({ id, label, hint, error, required, className = "", children, ...props }) => {
    const generatedId = useId();
    const controlId = id || generatedId;
    return (
        <Wrapper htmlFor={controlId} label={label} hint={hint} error={error} required={required}>
            <div className="relative">
                <select id={controlId} required={required} className={`${controlBase} appearance-none pr-10 ${error ? "border-(--color-danger-border)!" : ""} ${className}`} {...props}>
                    {children}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3.5 text-(--color-text-muted)">
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                    </svg>
                </div>
            </div>
        </Wrapper>
    );
};

export const Textarea = ({ id, label, hint, error, required, className = "", ...props }) => {
    const generatedId = useId();
    const controlId = id || generatedId;
    return (
        <Wrapper htmlFor={controlId} label={label} hint={hint} error={error} required={required}>
            <textarea id={controlId} required={required} className={`${controlBase} resize-y min-h-30 ${error ? "border-(--color-danger-border)!" : ""} ${className}`} {...props} />
        </Wrapper>
    );
};
