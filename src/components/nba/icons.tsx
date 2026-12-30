import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

function base(props: P, children: React.ReactNode) {
  const { size = 18, ...rest } = props;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconChart = (p: P) => base(p, <><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></>);
export const IconHistory = (p: P) => base(p, <><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></>);

export const IconMenu = (p: P) => base(p, <><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/></>);
export const IconX = (p: P) => base(p, <><path d="M18 6 6 18"/><path d="m6 6 12 12"/></>);
export const IconRefresh = (p: P) => base(p, <><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></>);
export const IconCalendar = (p: P) => base(p, <><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></>);
export const IconCalendarNext = (p: P) => base(p, <><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="m14 14 2 2-2 2"/><path d="M10 16h6"/></>);
export const IconTarget = (p: P) => base(p, <><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></>);
export const IconBarChart = (p: P) => base(p, <><path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M7 16h.01"/><rect x="7" y="13" width="3" height="7" rx="1"/><rect x="12" y="9" width="3" height="11" rx="1"/><rect x="17" y="5" width="3" height="15" rx="1"/></>);
export const IconFlame = (p: P) => base(p, <><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></>);
export const IconLive = (p: P) => base(p, <><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2a5 5 0 0 1 0-7.4"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a5 5 0 0 1 0 7.4"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/></>);
export const IconSettings = (p: P) => base(p, <><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 1-2.1-.27l-.13-.11a2 2 0 0 0-2.83 0l-.31.31a2 2 0 0 0 0 2.83l.11.13a2 2 0 0 1 .27 2.1l-.09.15a2 2 0 0 1-1.74 1H2a2 2 0 0 0-2 2v.44a2 2 0 0 0 2 2h.18a2 2 0 0 1 1.74 1l.09.15a2 2 0 0 1-.27 2.1l-.11.13a2 2 0 0 0 0 2.83l.31.31a2 2 0 0 0 2.83 0l.13-.11a2 2 0 0 1 2.1-.27l.15.09a2 2 0 0 1 1 1.74V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 1 2.1.27l.13.11a2 2 0 0 0 2.83 0l.31-.31a2 2 0 0 0 0-2.83l-.11-.13a2 2 0 0 1-.27-2.1l.09-.15a2 2 0 0 1 1.74-1H22a2 2 0 0 0 2-2v-.44a2 2 0 0 0-2-2h-.18a2 2 0 0 1-1.74-1l-.09-.15a2 2 0 0 1 .27-2.1l.11-.13a2 2 0 0 0 0-2.83l-.31-.31a2 2 0 0 0-2.83 0l-.13.11a2 2 0 0 1-2.1.27l-.15-.09a2 2 0 0 1-1-1.74V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></>);
export const IconChevronLeft = (p: P) => base(p, <path d="m15 18-6-6 6-6"/>);
export const IconChevronRight = (p: P) => base(p, <path d="m9 18 6-6-6-6"/>);
export const IconChevronDown = (p: P) => base(p, <path d="m6 9 6 6 6-6"/>);
export const IconArrowLeft = (p: P) => base(p, <><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></>);
export const IconExternalLink = (p: P) => base(p, <><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></>);
export const IconTrendUp = (p: P) => base(p, <><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></>);
export const IconTrendDown = (p: P) => base(p, <><polyline points="22 17 13.5 8.5 8.5 13.5 2 7"/><polyline points="16 17 22 17 22 11"/></>);
export const IconMinus = (p: P) => base(p, <><path d="M5 12h14"/></>);
export const IconAlert = (p: P) => base(p, <><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></>);
export const IconInfo = (p: P) => base(p, <><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></>);
export const IconClock = (p: P) => base(p, <><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></>);
export const IconBasketball = (p: P) => base(p, <><circle cx="12" cy="12" r="10"/><path d="M4.3 7.5h15.4"/><path d="M4.3 16.5h15.4"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/><path d="M2 12h20"/></>);
export const IconTrophy = (p: P) => base(p, <><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></>);
