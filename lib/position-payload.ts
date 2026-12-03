/**
 * Shared mapping between the Access → Position editor payload and the
 * normalized columns on `positions`.
 */
import type {
  PositionConsolePermissions,
  PositionIntegrationsPermissions,
  PositionPosPermissions,
} from "@/db/schema";
import {
  structuredFromConsoleAccess,
  permissionsFromStructuredConsole,
  type StructuredConsolePermissions,
} from "@/lib/rbac";
import type { AccessLevel, ConsoleAccessArea } from "@/lib/console-data";

export type PositionPayload = {
  id?: string;
  tenantId?: string;
  title?: string;
  color?: string;
  systemRole?: boolean;
  posAccess?: boolean;
  editAllOrders?: boolean;
  orderAdministration?: boolean;
  consoleAccess?: Record<ConsoleAccessArea, AccessLevel>;
  appInstallation?: boolean;
  courier?: boolean;
};

export function positionColumnsFromPayload(input: PositionPayload): {
  title: string;
  color: string;
  posPermissions: PositionPosPermissions;
  consolePermissions: PositionConsolePermissions;
  integrationsPermissions: PositionIntegrationsPermissions;
  permissions: Record<string, boolean>;
} {
  const consolePermissions = input.consoleAccess
    ? (structuredFromConsoleAccess(input.consoleAccess) as PositionConsolePermissions)
    : ({} as PositionConsolePermissions);
  const posPermissions: PositionPosPermissions = {
    posAccess: Boolean(input.posAccess),
    editAllOrders: Boolean(input.editAllOrders),
    orderAdministration: Boolean(input.orderAdministration),
  };
  return {
    title: (input.title ?? "").trim(),
    color: input.color || "#0077FF",
    posPermissions,
    consolePermissions,
    integrationsPermissions: {
      appInstallation: Boolean(input.appInstallation),
      courier: Boolean(input.courier),
    },
    permissions: {
      ...permissionsFromStructuredConsole(consolePermissions as StructuredConsolePermissions),
      posAccess: posPermissions.posAccess,
      editAllOrders: posPermissions.editAllOrders,
      orderAdministration: posPermissions.orderAdministration,
    },
  };
}
