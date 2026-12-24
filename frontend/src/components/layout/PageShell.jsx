import Navbar from "../Navbar";

const PageShell = ({ children, title, subtitle, actions = null, className = "max-w-7xl" }) => (
    <div className="surface-page flex min-h-screen flex-col text-default lg:flex-row">
        <Navbar />
        <main className={`min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-7`}>
            <div className={`mx-auto w-full ${className}`}>
                {(title || actions) && (
                    <header className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-(--color-border) pb-5">
                        <div className="min-w-0">
                            {title ? <h1 className="break-words text-2xl font-bold tracking-tight text-(--color-text)">{title}</h1> : null}
                            {subtitle ? <p className="mt-1 text-sm text-(--color-text-soft)">{subtitle}</p> : null}
                        </div>
                        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div> : null}
                    </header>
                )}
                <div className="space-y-6">{children}</div>
            </div>
        </main>
    </div>
);

export default PageShell;
