"use client";

/**
 * app/[slug]/ClaimNameLink.tsx
 *
 * "Claim this name" on the not-found page. A not-found boundary receives no
 * props, so the slug that failed is read from the route params and handed to
 * onboarding as ?slug=, where the claim step picks it up.
 */

import { useParams } from "next/navigation";
import { LinkButton } from "@/components/ui/LinkButton";
import { isValidSlug, normalizeSlug } from "@/lib/slug";

export function ClaimNameLink() {
  const params = useParams<{ slug?: string }>();
  const raw = typeof params?.slug === "string" ? params.slug : "";
  const slug = normalizeSlug(raw);
  const href = isValidSlug(slug) ? `/onboarding?slug=${encodeURIComponent(slug)}` : "/onboarding";

  return (
    <LinkButton href={href} size="lg" variant="ghost" className="w-full">
      Claim this name for yourself
    </LinkButton>
  );
}
