import { APP_LOGOS } from "@/lib/app-logos";
import { LOGO_FILES } from "@/lib/logo-files";
import { countryName, serviceInitial, serviceName } from "@/lib/catalog";

/**
 * An app’s official logo in its brand colour, inside the standard tile.
 * Apps without a logo (Amazon, “Any other app”, unknown senders) keep their letters.
 */
export function AppLogo({ slug, fallback, white, label }: { slug: string; fallback?: string; white?: boolean; label?: boolean }) {
  const logo = APP_LOGOS[slug];
  const cls = `tile${white ? " tile--white" : ""}`;
  const a11y = label ? { role: "img", "aria-label": serviceName(slug) } : { "aria-hidden": true as const };
  if (!logo && LOGO_FILES[slug]) {
    return (
      <span className={cls} {...a11y}>
        {/* A small static SVG from /public/logos; fixed size, so no layout shift. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/logos/${slug}.svg`} alt="" width={22} height={22} loading="lazy" decoding="async" />
      </span>
    );
  }
  if (!logo) {
    return (
      <span className={cls} {...a11y}>
        {fallback ?? serviceInitial(slug)}
      </span>
    );
  }
  return (
    <span className={cls} {...a11y}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill={logo.hex} aria-hidden="true" focusable="false">
        <path d={logo.path} />
      </svg>
    </span>
  );
}

/** A country’s flag inside the standard tile. Falls back to its two-letter code. */
export function CountryFlag({ code, white, label }: { code: string; white?: boolean; label?: boolean }) {
  const iso = code.toUpperCase();
  const cls = `tile tile--flag${white ? " tile--white" : ""}`;
  const a11y = label ? { role: "img", "aria-label": countryName(iso) } : { "aria-hidden": true as const };
  if (!/^[A-Z]{2}$/.test(iso)) {
    return (
      <span className={cls} {...a11y}>
        {iso}
      </span>
    );
  }
  return (
    <span className={cls} {...a11y}>
      {/* Plain img: a tiny static SVG needs no image optimiser. Fixed size, so no layout shift. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/flags/${iso}.svg`} alt="" width={27} height={18} loading="lazy" decoding="async" />
    </span>
  );
}
