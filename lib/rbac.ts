/** Position-based role access control for the console and POS terminal. */
import type { AccessLevel, ConsoleAccessArea, PositionRole } from "./console-data";

export type StructuredAccessLevel = "none" | "view" | "full";
export type StructuredConsolePermissions = Partial<Record<ConsoleAccessArea, StructuredAccessLevel>>;

export const CONSOLE_ACCESS_AREAS: ConsoleAccessArea[] = [
  "reports",
  "finances",
  "menu",
  "inventory",
  "marketing",
  "accessSettings",
  "accountSettings",
  "securitySettings",
];

const STRUCTURED_TO_ACCESS: Record<StructuredAccessLevel, AccessLevel> = {
  none: "Without access",
  view: "View only",
  full: "Full access",
};

const ACCESS_TO_STRUCTURED: Record<AccessLevel, StructuredAccessLevel> = {
  "Without access": "none",
  "View only": "view",
  "Full access": "full",
};

/** Convert a persisted `consolePermissions` matrix into the console's AccessLevel map. */
export function consoleAccessFromStructured(
  structured: StructuredConsolePermissions | null | undefined,
): Record<ConsoleAccessArea, AccessLevel> {
  return Object.fromEntries(
    CONSOLE_ACCESS_AREAS.map((area) => [area, STRUCTURED_TO_ACCESS[structured?.[area] ?? "none"]]),
  ) as Record<ConsoleAccessArea, AccessLevel>;
}

/** Convert the console's AccessLevel map into the persisted `consolePermissions` matrix. */
export function structuredFromConsoleAccess(
  access: Record<ConsoleAccessArea, AccessLevel>,
): Record<ConsoleAccessArea, StructuredAccessLevel> {
  return Object.fromEntries(
    CONSOLE_ACCESS_AREAS.map((area) => [area, ACCESS_TO_STRUCTURED[access[area] ?? "Without access"]]),
  ) as Record<ConsoleAccessArea, StructuredAccessLevel>;
}

/** Derive the flat server permission flags from a structured console matrix. */
export function permissionsFromStructuredConsole(
  structured: StructuredConsolePermissions | null | undefined,
): PermissionSet {
  const level = (area: ConsoleAccessArea) => structured?.[area] ?? "none";
  const granted = (area: ConsoleAccessArea) => level(area) === "full" || level(area) === "view";
  return {
    canViewReports: granted("reports"),
    canViewFinances: granted("finances"),
    canEditMenu: level("menu") === "full",
    canManageInventory: level("inventory") === "full",
    canManageMarketing: level("marketing") === "full",
    canManageAccess: level("accessSettings") === "full",
    canEditSettings: level("accountSettings") === "full" || level("securitySettings") === "full",
    canRefundOrders: false,
    canApplyDiscounts: false,
  };
}

/** Section → position console area used by the route guard and sidebar. */
export const SECTION_CONSOLE_AREA: Record<string, ConsoleAccessArea | undefined> = {
  reports: "reports",
  finances: "finances",
  menu: "menu",
  calculations: "inventory",
  marketing: "marketing",
  access: "accessSettings",
  settings: "accountSettings",
};

export type PermissionFlag =
  | "canViewReports"
  | "canViewFinances"
  | "canEditMenu"
  | "canManageInventory"
  | "canManageMarketing"
  | "canManageAccess"
  | "canEditSettings"
  | "canRefundOrders"
  | "canApplyDiscounts";

export type PermissionSet = Record<PermissionFlag, boolean>;

const ALL_FLAGS: PermissionFlag[] = [
  "canViewReports",
  "canViewFinances",
  "canEditMenu",
  "canManageInventory",
  "canManageMarketing",
  "canManageAccess",
  "canEditSettings",
  "canRefundOrders",
  "canApplyDiscounts",
];

function granted(level: AccessLevel | undefined): boolean {
  return level === "Full access" || level === "View only";
}

export function permissionsForPosition(position: PositionRole | null | undefined): PermissionSet {
  const full: PermissionSet = Object.fromEntries(ALL_FLAGS.map((flag) => [flag, true])) as PermissionSet;
  if (!position) return full;
  if (position.systemRole || position.title === "Owner") return full;

  const access = position.consoleAccess;
  return {
    canViewReports: granted(access.reports),
    canViewFinances: granted(access.finances),
    canEditMenu: access.menu === "Full access",
    canManageInventory: access.inventory === "Full access",
    canManageMarketing: access.marketing === "Full access",
    canManageAccess: access.accessSettings === "Full access",
    canEditSettings: access.accountSettings === "Full access" || access.securitySettings === "Full access",
    canRefundOrders: position.orderAdministration || access.finances === "Full access",
    canApplyDiscounts: position.orderAdministration || position.editAllOrders || access.marketing === "Full access",
  };
}

export function hasPermission(position: PositionRole | null | undefined, flag: PermissionFlag): boolean {
  return permissionsForPosition(position)[flag];
}

/** Owners always keep every section, including Settings. */
export function canSeeSection(position: PositionRole | null | undefined, sectionId: string): boolean {
  if (!position) return true;
  if (position.systemRole || position.title === "Owner") return true;
  const permissions = permissionsForPosition(position);
  switch (sectionId) {
    case "reports":
      return permissions.canViewReports;
    case "finances":
      return permissions.canViewFinances;
    case "menu":
      return permissions.canEditMenu;
    case "calculations":
      return permissions.canManageInventory;
    case "marketing":
      return permissions.canManageMarketing;
    case "access":
      return permissions.canManageAccess;
    case "settings":
      return permissions.canEditSettings;
    default:
      return true;
  }
}

export function filterNavSections<T extends { id: string }>(
  sections: T[],
  position: PositionRole | null | undefined,
): T[] {
  return sections.filter((section) => canSeeSection(position, section.id));
}

/** Section visibility driven by the server-resolved role + permission flags. */
export function canSeeSectionWithPermissions(
  role: "admin" | "tenant_owner" | "employee",
  permissions: PermissionSet,
  sectionId: string,
): boolean {
  if (role === "admin" || role === "tenant_owner") return true;
  switch (sectionId) {
    case "reports":
      return permissions.canViewReports;
    case "finances":
      return permissions.canViewFinances;
    case "menu":
      return permissions.canEditMenu;
    case "calculations":
      return permissions.canManageInventory;
    case "marketing":
      return permissions.canManageMarketing;
    case "access":
      return permissions.canManageAccess;
    case "settings":
      return permissions.canEditSettings;
    default:
      return true;
  }
}

export function filterNavSectionsByPermissions<T extends { id: string }>(
  sections: T[],
  role: "admin" | "tenant_owner" | "employee",
  permissions: PermissionSet,
): T[] {
  return sections.filter((section) => canSeeSectionWithPermissions(role, permissions, section.id));
}

/** Resolve the persisted access level for a sidebar section id. */
export function structuredLevelForSection(
  consoleAccess: StructuredConsolePermissions | null | undefined,
  sectionId: string,
): StructuredAccessLevel | null {
  if (!consoleAccess) return null;
  const area = SECTION_CONSOLE_AREA[sectionId];
  if (!area) return null;
  const level = consoleAccess[area];
  if (level) return level;
  if (area === "accountSettings") return consoleAccess.securitySettings ?? "none";
  return "none";
}

/** Sidebar/route visibility: a section with any structured level except none shows. */
export function canSeeSectionWithAccess(
  role: "admin" | "tenant_owner" | "employee",
  permissions: PermissionSet,
  consoleAccess: StructuredConsolePermissions | null | undefined,
  sectionId: string,
): boolean {
  if (role === "admin" || role === "tenant_owner") return true;
  if (sectionId === "get-started" || sectionId === "applications") return true;
  const level = structuredLevelForSection(consoleAccess, sectionId);
  if (level) return level !== "none";
  return canSeeSectionWithPermissions(role, permissions, sectionId);
}

/** True when the position may see a section but must not create/edit/delete. */
export function isSectionViewOnly(
  role: "admin" | "tenant_owner" | "employee",
  consoleAccess: StructuredConsolePermissions | null | undefined,
  sectionId: string,
): boolean {
  if (role !== "employee") return false;
  return structuredLevelForSection(consoleAccess, sectionId) === "view";
}

export function filterNavSectionsByAccess<T extends { id: string }>(
  sections: T[],
  role: "admin" | "tenant_owner" | "employee",
  permissions: PermissionSet,
  consoleAccess: StructuredConsolePermissions | null | undefined,
): T[] {
  return sections.filter((section) => canSeeSectionWithAccess(role, permissions, consoleAccess, section.id));
}
