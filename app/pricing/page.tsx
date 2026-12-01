import { auth } from "@clerk/nextjs/server";
import { PricingPage } from "@/components/pricing/PricingPage";

export const metadata = {
  title: "TanAwa POS subscription plans",
  description: "Mini, Business and Pro POS plans with a 15-day free trial.",
};

/** Public pricing page — no signed-in session required. */
export default async function PricingRoute() {
  let signedIn = false;
  try {
    signedIn = Boolean((await auth()).userId);
  } catch {
    // Clerk is optional in local/E2E mode; the page still renders publicly.
  }
  return <PricingPage signedIn={signedIn} />;
}
