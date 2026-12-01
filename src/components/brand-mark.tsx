/** Logo Bi-Studio: chữ "Bi" trong ô gradient violet → cyan (SVG inline, không tải ảnh). Thay mọi chỗ ấn "魔" cũ. */
export function BrandMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" role="img" aria-label="Bi-Studio" className={className}>
      <defs>
        <linearGradient id="bi-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7c5cff" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#bi-mark)" />
      <rect x="1" y="1" width="38" height="38" rx="10" fill="none" stroke="rgba(255,255,255,.25)" />
      <text x="20" y="26.5" textAnchor="middle" fontFamily="var(--font-be-vietnam), system-ui, sans-serif" fontWeight="800" fontSize="17" fill="#fff" letterSpacing="-0.5">
        Bi
      </text>
    </svg>
  );
}
