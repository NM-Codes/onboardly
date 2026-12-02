/**
 * The company that receives the interns. Onboardly serves a single company (no multi-tenant), so the name and
 * logo live here. To rebrand: replace public/chas-logo.svg, or point logoSrc at another file in public/.
 */
export const brand = {
  name: "Chas Academy",
  logoSrc: "/chas-logo.svg",
} as const;

/** Prefilled when adding a student (the handler can change both). */
export const defaultEducation = { school: "Chas Academy", programme: "Fullstack JavaScript" } as const;

/** Credit line in the footer of every page. */
export const poweredBy = { name: "ENEM", href: "https://github.com/NM-Codes" } as const;
