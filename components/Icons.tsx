type P = { size?: number; className?: string };
const base = (size = 24) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

export const TagIcon = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9Z" fill="currentColor" stroke="none" />
    <circle cx="7.5" cy="7.5" r="1.6" fill="#fff" stroke="none" />
    <path d="M13 10.5c-.6-.6-2.4-.6-2.4.7 0 1.4 2.8.9 2.8 2.3 0 1.3-1.9 1.3-2.6.6M12 9.2v1M12 14.2v1" stroke="#fff" />
  </svg>
);

export const TruckIcon = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M1 5h13v11H1zM14 9h4.5l3.5 3.5V16h-8z" fill="currentColor" />
    <circle cx="5.5" cy="17.5" r="2" fill="#fff" />
    <circle cx="17.5" cy="17.5" r="2" fill="#fff" />
  </svg>
);

export const ShieldIcon = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z" fill="currentColor" />
    <path d="m8.5 12 2.5 2.5 4.5-5" stroke="#fff" strokeWidth="2" />
  </svg>
);

export const SnowIcon = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <circle cx="12" cy="12" r="11" fill="currentColor" stroke="none" />
    <path d="M12 5v14M5.9 8.5l12.2 7M5.9 15.5l12.2-7M10 6.5l2 1.5 2-1.5M10 17.5l2-1.5 2 1.5" stroke="#fff" />
  </svg>
);

export const IceIcon = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5M3 10.5l3.6-1L6 6M18 18l-.6-3.5 3.6-1M21 10.5l-3.6-1L18 6M6 18l.6-3.5-3.6-1" strokeWidth="2.2" />
  </svg>
);

export const PhoneIcon = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path
      d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"
      fill="currentColor"
      stroke="none"
    />
  </svg>
);

export const MailIcon = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <rect x="2" y="4" width="20" height="16" rx="1.5" fill="currentColor" stroke="none" />
    <path d="m3 6 9 7 9-7" stroke="var(--icon-cut, #0e2d6e)" strokeWidth="2" />
  </svg>
);

export const PinIcon = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M12 22s7-6.3 7-12a7 7 0 1 0-14 0c0 5.7 7 12 7 12Z" />
    <circle cx="12" cy="10" r="2.6" />
    <path d="M7 20.5c-2 .4-3 1-3 1.5M17 20.5c2 .4 3 1 3 1.5" />
  </svg>
);

export const GlobeIcon = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20" />
  </svg>
);

export const ArrowIcon = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

export const ChevronDown = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M4 7h16L12 18Z" fill="currentColor" stroke="none" />
  </svg>
);

export const MenuIcon = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M3 6h18M3 12h18M3 18h18" />
  </svg>
);

export const CloseIcon = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const WhatsAppIcon = ({ size = 28, className }: P) => (
  <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
    <path
      fill="currentColor"
      d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3Zm0 23.6a10.6 10.6 0 0 1-5.4-1.5l-.4-.2-3.9 1 1-3.8-.2-.4A10.6 10.6 0 1 1 16 26.6Zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7 0a8.7 8.7 0 0 1-4.3-3.8c-.3-.6.3-.5.9-1.7.1-.2 0-.4 0-.5l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.9.4 3.6 3.6 0 0 0-1.1 2.7 6.3 6.3 0 0 0 1.3 3.3 14.4 14.4 0 0 0 5.5 4.9c2 .9 2.8.9 3.9.8a3.3 3.3 0 0 0 2.2-1.6 2.7 2.7 0 0 0 .2-1.6c-.1-.2-.3-.3-.6-.4Z"
    />
  </svg>
);

export const featureIcons: Record<string, (p: P) => React.ReactElement> = {
  tag: TagIcon,
  truck: TruckIcon,
  shield: ShieldIcon,
  snow: SnowIcon,
  ice: IceIcon,
};
