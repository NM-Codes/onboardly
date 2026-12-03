import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CopyLink, studentLinkMailto } from "./CopyLink";

const LINK = "https://onboardly.example.com/s/AbCdEfGhIjKlMnOpQrStUv";

describe("CopyLink", () => {
  it("offers an Email link that opens the mail program with the student's address, a subject and the link", () => {
    render(<CopyLink link={LINK} email="maja@example.com" studentName="Maja Lindqvist" />);
    const a = screen.getByRole("link", { name: /email link to maja lindqvist/i });
    const href = a.getAttribute("href") ?? "";
    expect(href.startsWith("mailto:maja@example.com?subject=")).toBe(true);
    const params = new URLSearchParams(href.slice(href.indexOf("?") + 1));
    expect(params.get("subject")).toBe("Your onboarding at Chas Academy");
    expect(params.get("body")).toContain("Hi Maja,");
    expect(params.get("body")).toContain(LINK);
  });

  it("has no Email link when the address is missing or malformed", () => {
    const { rerender } = render(<CopyLink link={LINK} email="" studentName="Maja" />);
    expect(screen.queryByRole("link", { name: /email link/i })).toBeNull();
    rerender(<CopyLink link={LINK} email="maja@example.com?cc=evil@example.com" studentName="Maja" />);
    expect(screen.queryByRole("link", { name: /email link/i })).toBeNull();
    rerender(<CopyLink link={LINK} />);
    expect(screen.queryByRole("link", { name: /email link/i })).toBeNull();
  });

  it("encodes the subject and body so they cannot add mail headers", () => {
    const href = studentLinkMailto("a@example.com", "Eve&cc=x@example.com", LINK) ?? "";
    const params = new URLSearchParams(href.slice(href.indexOf("?") + 1));
    expect([...params.keys()]).toEqual(["subject", "body"]);
    expect(params.get("body")).toContain("Hi Eve&cc=x@example.com,");
  });
});
