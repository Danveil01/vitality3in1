import Link from "next/link";

export default function Logo({ brand, logo, light = false }: { brand: string; logo: string; light?: boolean }) {
  return (
    <Link href="/" className={`logo ${light ? "logo--light" : ""}`} aria-label={`${brand} home`}>
      <span className="logo-mark">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="" />
      </span>
      <span className="brand">{brand}</span>
    </Link>
  );
}
