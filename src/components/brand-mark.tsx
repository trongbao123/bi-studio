/** Logo Bi-Studio (public/brand-mark.png, 256px tròn nền trong suốt) — một ảnh cho thanh trên, trang đăng nhập, rail. */
export function BrandMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh 128px, không cần tối ưu qua /_next/image (bị cổng đăng nhập chặn).
  return <img src="/brand-mark.png" width={size} height={size} alt="Bi-Studio" className={`rounded-full ${className}`} decoding="async" />;
}
