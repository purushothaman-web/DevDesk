const Card = ({ children, className = "", elevated = false, interactive = false, minimal = false }) => (
    <section
        className={[
            minimal
                ? "bg-transparent p-4"
                : "bg-(--color-surface) rounded-lg p-6 transition-[border-color,box-shadow] duration-140 ease-[cubic-bezier(0.23,1,0.32,1)]",
            minimal
                ? ""
                : elevated
                ? "shadow-(--shadow-md) border border-(--color-border)"
                : "border border-(--color-border) shadow-xs",
            interactive ? "hover:shadow-(--shadow-sm) hover:border-(--color-border-strong) cursor-pointer" : "",
            className,
        ].join(" ")}
    >
        {children}
    </section>
);

export default Card;
