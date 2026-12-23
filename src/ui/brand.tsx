/** Brand mark: two converging road edges with a saffron centre line. */
export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden>
      <rect width="32" height="32" rx="7" fill="#15302A" />
      <path d="M9 24 L14 8 M23 24 L18 8" stroke="#F6F5F1" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M16 11v2.5M16 16.5v2.5M16 22v2" stroke="#E2A93B" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
