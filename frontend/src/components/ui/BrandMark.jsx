const BrandMark = ({ className = "h-7 w-7" }) => (
    <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 256 256"
        fill="none"
        className={className}
        aria-hidden="true"
    >
        <rect width="256" height="256" rx="56" className="fill-(--color-primary-500)" />
        <path
            fill="#FFFFFF"
            fillRule="evenodd"
            clipRule="evenodd"
            d="M72 60C65.373 60 60 65.373 60 72V184C60 190.627 65.373 196 72 196H132C171.765 196 200 167.765 200 128C200 88.235 171.765 60 132 60H72ZM96 92H130C151.5 92 166 106.5 166 128C166 149.5 151.5 164 130 164H96V92Z"
        />
        <path fill="#C7D2FE" d="M114 112L144 128L114 144V112Z" />
    </svg>
);

export default BrandMark;
