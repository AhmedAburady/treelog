import type { SVGProps } from "react";

/** The Treelog spiral as an icon (currentColor, like a lucide icon). Small-size drawing of `Treelog.icon`. */
export function TreelogLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="65 71 110 110" fill="none" aria-hidden="true" {...props}>
      <path
        d="M120 120 A12 12 0 0 1 144 120 A24 24 0 0 1 96 120 A36 36 0 0 1 168 120 A48 48 0 0 1 72 120"
        stroke="currentColor"
        strokeWidth="14"
        strokeLinecap="round"
      />
    </svg>
  );
}
