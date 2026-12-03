// Sub-pages of the student view that are not onboarding steps. They live in the same URL slot as
// step ids (/s/:token/:stepId), so they start with "_", which generated step ids never do.
export const PAGE = {
  internship: "_internship",
  notes: "_notes",
  reference: "_reference",
  done: "_done",
} as const;

export const PAGE_TITLE: Record<string, string> = {
  [PAGE.internship]: "Your internship",
  [PAGE.notes]: "My notes",
  [PAGE.reference]: "Reference",
  [PAGE.done]: "You're all set",
};

/** Title of a page id, or undefined. Guarded so ids like "constructor" never hit Object.prototype. */
export const pageTitle = (id: string): string | undefined => (Object.hasOwn(PAGE_TITLE, id) ? PAGE_TITLE[id] : undefined);

export const pagePath = (basePath: string, id: string | null) => (id ? `${basePath}/${id}` : basePath);
