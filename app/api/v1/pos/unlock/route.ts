import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getRequestTenantContext } from "@/lib/tenant";

type UnlockBody = { pin?: string };

/**
 * POST /api/v1/pos/unlock — verify a 4-digit staff PIN, reject positions
 * without POS access, record the unlock in `user_sessions`, and return the
 * operator context for the register.
 */
export async function POST(request: Request) {
  let body: UnlockBody;
  try {
    body = (await request.json()) as UnlockBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const tenant = await getRequestTenantContext();
  if (!tenant) {
    // Local/CI mode: the client verifies the PIN against its hydrated state.
    return NextResponse.json({ ok: false, mode: "local" });
  }

  const pin = body.pin?.trim() ?? "";
  if (!/^\d{4}$/.test(pin)) {
    return NextResponse.json({ error: "Enter a 4-digit PIN" }, { status: 400 });
  }

  const db = getDb();
  if (!db) return NextResponse.json({ ok: false, mode: "local", tenantId: tenant.tenantId });

  const [employee] = await db
    .select()
    .from(schema.employees)
    .where(and(
      eq(schema.employees.tenantId, tenant.tenantId),
      eq(schema.employees.pin, pin),
    ))
    .limit(1);
  if (!employee || employee.status === "suspended") {
    return NextResponse.json({ error: "Invalid PIN or no POS access" }, { status: 401 });
  }

  let positionTitle: string | null = null;
  let posPermissions = { posAccess: false, editAllOrders: false, orderAdministration: false };
  if (employee.positionId) {
    const [position] = await db
      .select()
      .from(schema.positions)
      .where(and(
        eq(schema.positions.tenantId, tenant.tenantId),
        eq(schema.positions.id, employee.positionId),
      ))
      .limit(1);
    if (position) {
      positionTitle = position.title;
      posPermissions = {
        posAccess: position.posPermissions?.posAccess === true || position.permissions?.posAccess === true,
        editAllOrders: Boolean(position.posPermissions?.editAllOrders) || position.permissions?.editAllOrders === true,
        orderAdministration: Boolean(position.posPermissions?.orderAdministration) || position.permissions?.orderAdministration === true,
      };
    }
  }

  if (!posPermissions.posAccess) {
    return NextResponse.json(
      { error: "This position does not have POS access" },
      { status: 403 },
    );
  }

  const sessionId = randomUUID();
  const userAgent = request.headers.get("user-agent") ?? "";
  const device = /android/i.test(userAgent)
    ? "Android tablet"
    : /iphone|ipad/i.test(userAgent)
      ? "iOS tablet"
      : /windows/i.test(userAgent)
        ? "Windows PC"
        : /macintosh|mac os/i.test(userAgent)
          ? "macOS"
          : "POS terminal";
  const browser = /edg\//i.test(userAgent)
    ? "Edge"
    : /chrome\//i.test(userAgent)
      ? "Chrome"
      : /firefox\//i.test(userAgent)
        ? "Firefox"
        : /safari\//i.test(userAgent)
          ? "Safari"
          : "";
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || "";

  await db.insert(schema.userSessions).values({
    id: sessionId,
    tenantId: tenant.tenantId,
    employeeId: employee.id,
    user: employee.name,
    device,
    browser,
    ip,
  });

  return NextResponse.json({
    ok: true,
    mode: "postgres",
    tenantId: tenant.tenantId,
    sessionId,
    employee: {
      id: employee.id,
      name: employee.name,
      positionTitle,
      posPermissions,
    },
  });
}
