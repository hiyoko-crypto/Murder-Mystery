/** A judge's gavel: a round mallet head with banded ends on a short handle, coming down on a sound block. */
export default function GavelIcon({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      {/* the mallet: head (with two bands) and handle, tilted so the head's right end meets the block */}
      <g transform="rotate(36 12 8)">
        <rect x="4.5" y="2.5" width="15" height="7.6" rx="3" />
        <rect x="7.6" y="2.5" width="1.4" height="7.6" fill="#000" opacity="0.3" />
        <rect x="15" y="2.5" width="1.4" height="7.6" fill="#000" opacity="0.3" />
        <rect x="10.9" y="10" width="2.2" height="10.5" rx="1.1" />
      </g>
      {/* the sound block */}
      <rect x="11" y="17.2" width="12" height="3.6" rx="1.2" />
    </svg>
  )
}
