/**
 * Standard position presets and idempotent backfill.
 *
 * Tenants created before the permission matrix shipped (or via the admin
 * console / demo seed) can be missing the six standard positions, and the
 * Owner row may still carry the legacy flat `permissions` payload that
 * evaluates to "Without access". `ensureDefaultPositions` repairs both on
 * every workspace bootstrap so Access → Positions and the Add Employee form
 * always see the full preset list.
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database } from "@/db";
import { schema } from "@/db";
import type { AccessLevel, ConsoleAccessArea } from "./console-data";
import { CONSOLE_ACCESS_AREAS } from "./rbac";
import { positionColumnsFromPayload } from "./position-payload";

const FULL: AccessLevel = "Full access";
const VIEW: AccessLevel = "View only";
const NONE: AccessLevel = "Without access";

export type DefaultPositionPreset = {
  title: string;
  color: string;
  isSystem: boolean;
  posAccess: boolean;
  editAllOrders: boolean;
  orderAdministration: boolean;
  consoleAccess: Partial<Record<ConsoleAccessArea, AccessLevel>>;
  appInstallation: boolean;
  courier: boolean;
};

function consoleMap(entries: Partial<Record<ConsoleAccessArea, AccessLevel>>): Record<ConsoleAccessArea, AccessLevel> {
  return Object.fromEntries(CONSOLE_ACCESS_AREAS.map((area) => [area, entries[area] ?? NONE])) as Record<
    ConsoleAccessArea,
    AccessLevel
  >;
}

const ALL_FULL = consoleMap(Object.fromEntries(CONSOLE_ACCESS_AREAS.map((area) => [area, FULL])) as Record<ConsoleAccessArea, AccessLevel>);
const ALL_NONE = consoleMap({});

/** The six standard positions every tenant should have, keyed by title. */
export const DEFAULT_POSITION_PRESETS: DefaultPositionPreset[] = [
  {
    title: "Owner",
    color: "#22C55E",
    isSystem: true,
    posAccess: true,
    editAllOrders: true,
    orderAdministration: true,
    consoleAccess: ALL_FULL,
    appInstallation: true,
    courier: true,
  },
  {
    title: "Manager",
    color: "#0077FF",
    isSystem: false,
    posAccess: true,
    editAllOrders: true,
    orderAdministration: true,
    consoleAccess: ALL_FULL,
    appInstallation: true,
    courier: true,
  },
  {
    title: "Marketer",
    color: "#0EA5E9",
    isSystem: false,
    posAccess: false,
    editAllOrders: false,
    orderAdministration: false,
    consoleAccess: consoleMap({ reports: VIEW, marketing: FULL }),
    appInstallation: false,
    courier: false,
  },
  {
    title: "Hall manager",
    color: "#22C55E",
    isSystem: false,
    posAccess: true,
    editAllOrders: true,
    orderAdministration: true,
    consoleAccess: ALL_NONE,
    appInstallation: false,
    courier: false,
  },
  {
    title: "Storekeeper",
    color: "#0EA5E9",
    isSystem: false,
    posAccess: false,
    editAllOrders: false,
    orderAdministration: false,
    consoleAccess: consoleMap({ menu: FULL, inventory: FULL }),
    appInstallation: false,
    courier: false,
  },
  {
    title: "Waiter",
    color: "#22C55E",
    isSystem: false,
    posAccess: true,
    editAllOrders: false,
    orderAdministration: false,
    consoleAccess: ALL_NONE,
    appInstallation: false,
    courier: false,
  },
];

type PositionRow = typeof schema.positions.$inferSelect;

/** True when the row lacks the full POS + console rights the Owner preset grants. */
function ownerNeedsUpgrade(row: PositionRow): boolean {
  const pos = row.posPermissions;
  if (pos?.posAccess !== true || pos.editAllOrders !== true || pos.orderAdministration !== true) return true;
  const consolePermissions = row.consolePermissions ?? {};
  return CONSOLE_ACCESS_AREAS.some((area) => consolePermissions[area] !== "full");
}

function presetColumns(preset: DefaultPositionPreset) {
  return positionColumnsFromPayload({
    title: preset.title,
    color: preset.color,
    posAccess: preset.posAccess,
    editAllOrders: preset.editAllOrders,
    orderAdministration: preset.orderAdministration,
    consoleAccess: consoleMap(preset.consoleAccess),
    appInstallation: preset.appInstallation,
    courier: preset.courier,
  });
}

/**
 * Insert any missing standard positions and repair an under-privileged Owner
 * row. Idempotent and tenant-scoped; never throws so bootstrap cannot fail
 * because of a positions backfill.
 */
export async function ensureDefaultPositions(db: Database, tenantId: string): Promise<void> {
  try {
    const rows = await db.select().from(schema.positions).where(eq(schema.positions.tenantId, tenantId));
    const byTitle = new Map(rows.map((row) => [row.title.trim().toLowerCase(), row]));

    for (const preset of DEFAULT_POSITION_PRESETS) {
      const existing = byTitle.get(preset.title.toLowerCase());
      const columns = presetColumns(preset);
      if (!existing) {
        await db.insert(schema.positions).values({
          id: randomUUID(),
          tenantId,
          title: columns.title,
          color: columns.color,
          isSystem: preset.isSystem,
          posPermissions: columns.posPermissions,
          consolePermissions: columns.consolePermissions,
          integrationsPermissions: columns.integrationsPermissions,
          permissions: columns.permissions,
        });
        continue;
      }
      if (preset.isSystem && ownerNeedsUpgrade(existing)) {
        await db
          .update(schema.positions)
          .set({
            isSystem: true,
            posPermissions: columns.posPermissions,
            consolePermissions: columns.consolePermissions,
            integrationsPermissions: columns.integrationsPermissions,
            permissions: columns.permissions,
          })
          .where(eq(schema.positions.id, existing.id));
      }
    }
  } catch {
    // Backfill is best-effort; bootstrap must still return tenant data.
  }
}
