import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { brand } from "../brand";
import { Brand } from "./Brand";

describe("Brand", () => {
  it("shows the company logo with the company name as alt text", () => {
    render(<Brand />);
    const img = screen.getByRole("img", { name: brand.name });
    expect(img.getAttribute("src")).toBe(brand.logoSrc);
  });

  it("falls back to the company name as text if the logo cannot be loaded", () => {
    render(<Brand />);
    fireEvent.error(screen.getByRole("img", { name: brand.name }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText(brand.name)).toBeTruthy();
  });
});
