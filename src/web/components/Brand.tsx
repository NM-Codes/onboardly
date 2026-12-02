import { useState } from "react";
import { brand } from "../brand";

/** The company logo. Falls back to the company name as text if the image is missing or broken. */
export function Brand({ className = "h-8" }: { className?: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <span className="text-lg font-semibold">{brand.name}</span>
  ) : (
    <img
      src={brand.logoSrc}
      alt={brand.name}
      className={`${className} w-auto`}
      onError={() => setFailed(true)}
    />
  );
}
