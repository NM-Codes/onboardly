import { poweredBy } from "../brand";

export function Footer() {
  return (
    <footer className="mx-auto max-w-6xl px-4 pb-8 pt-2 text-center text-sm text-muted-foreground">
      Powered by{" "}
      <a
        href={poweredBy.href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block py-1.5 font-medium underline underline-offset-4 hover:text-foreground"
      >
        {poweredBy.name}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </footer>
  );
}
