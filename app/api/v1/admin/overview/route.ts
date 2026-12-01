import { NextResponse } from "next/server";
import { adminError, guardAdmin } from "@/lib/admin-http";
import { getOverview } from "@/lib/admin-server";

/** GET /api/v1/admin/overview — SaaS KPIs, verticals, trials and audit feed. */
export async function GET(): Promise<NextResponse> {
  const guard = await guardAdmin();
  if (!guard.ok) return guard.response;

  try {
    return NextResponse.json(await getOverview());
  } catch (error) {
    return adminError(error);
  }
}
