type MascotKind = "flower" | "blob" | "spark";

/** Local vector artwork: decorative, no network requests or interactive layers. */
export default function Mascot({ kind = "flower", className = "" }: { kind?: MascotKind; className?: string }) {
  return (
    <svg className={`mascot ${className}`} viewBox="0 0 200 220" fill="none" aria-hidden="true" focusable="false">
      <g stroke="#343433" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
        {kind === "flower" ? <>
          <path d="M98 145v43m0-20c-26 1-36-13-35-23 20-3 32 7 35 23Zm1 9c24-1 36-13 34-24-19-2-31 9-34 24Z" fill="#00c978" />
          <path d="M67 65C32 28 78 9 96 43c13-41 56-23 38 13 42-9 49 34 12 43 34 26 5 61-23 35-2 44-45 43-48 4-36 24-62-13-31-36-39-12-21-51 23-37Z" fill="#64c6ff" />
          <rect x="69" y="69" width="57" height="57" rx="17" fill="#ffcd6c" transform="rotate(-8 97 97)" />
          <path d="m80 189-16 10m37-10 19 8" />
          <circle cx="86" cy="91" r="2.3" fill="#343433" /><circle cx="109" cy="88" r="2.3" fill="#343433" />
          <path d="M88 107q12 12 23-3" />
          <path d="m155 162 7-13 6 13 14 5-14 6-6 13-7-13-13-6Z" fill="#ff58ae" stroke="none" />
          <path d="m26 142 7 3m-2-12 3 5m125-105 4-9m9 16 9-3" />
        </> : kind === "blob" ? <>
          <path d="M43 133C16 113 37 85 52 79 40 39 94 28 107 55c30-27 65-1 53 27 40 20 22 64-2 62-9 39-49 43-66 17-27 24-59 2-49-28Z" fill="#00c978" />
          <path d="m80 170-3 27-17 3m67-32 8 27 18-2M39 110l-17-8m139 17 20-11" />
          <circle cx="86" cy="103" r="2.8" fill="#343433" /><circle cx="112" cy="106" r="2.8" fill="#343433" /><path d="M85 122q13 12 26-1" />
          <path d="m146 21 7-13 7 13 14 6-14 6-7 14-7-14-14-6Z" fill="#ffcd6c" stroke="none" />
          <path d="M33 44c-12-15-26 2-3 16 27-8 20-28 3-16Z" fill="#ff58ae" stroke="none" /><path d="m169 170 7 5m-12 5 3 9" />
        </> : <>
          <path d="M92 42c5-9 17-9 23 1l57 102c6 12 0 24-14 24H45c-15 0-20-11-13-24Z" fill="#ffcd6c" />
          <circle cx="86" cy="116" r="3" fill="#343433" /><circle cx="113" cy="116" r="3" fill="#343433" /><path d="M87 134q14 14 27 0M68 171l-6 26-15 1m83-27 9 24 16-2M44 114l-24-8m141 12 20-20" />
          <path d="m153 35 7-14 7 14 15 6-15 6-7 14-7-14-14-6Z" fill="#9f4fff" stroke="none" /><circle cx="40" cy="54" r="10" fill="#ff3e00" stroke="none" />
        </>}
      </g>
    </svg>
  );
}
