import { poweredBy } from "../brand";

export function Footer() {
  return (
    <footer className="mx-auto max-w-6xl px-4 pb-8 pt-2 text-center text-sm text-muted-foreground">
      Powered by{" "}
      <a
        href={poweredBy.href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium underline underline-offset-4 hover:text-foreground"
      >
        {poweredBy.name}
      </a>
    </footer>
  );
}
