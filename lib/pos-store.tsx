"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getPlanLimits, nextPlanForItemCap, planLimitReachedPayload } from "./entitlements";
import {
  INITIAL_CONSOLE_STATE,
  accountDisplayName,
  calcOrderTotals,
  floorTableName,
  getActivePromotions,
  getExcludedMenuItemIds,
  posPricingRules,
  type ConsoleModal,
  type ConsoleState,
  type Customer,
  type CustomerGroup,
  type LoyaltySettings,
  type Promotion,
  type Employee,
  type FinanceCategory,
  type FinanceCategoryFlag,
  type FinanceTransaction,
  type GuestFeedback,
  type KdsTicket,
  type LocationSettings,
  type MenuItem,
  type MenuItemType,
  type PaymentMethod,
  type PositionRole,
  type Register,
  type Receipt,
  type StockMovement,
  type SupplyLineItem,
  type ButcheryLineItem,
  type TransferLineItem,
  type StockDeductionLine,
  type InventoryCheckLine,
  type Supplier,
  type StorageLocation,
  type OrderingUnit,
  type BusinessLocation,
  type ToastKind,
  type AttachedCard,
  type BillingDetails,
  type PosPaymentType,
  type DeliverySettings,
  type SecuritySettings,
  type ReceiptSettings,
  type TenantProfile,
} from "./console-data";
import type { OnboardingPreset } from "./onboarding-presets";
import { tenantStorageKeys } from "./tenant-keys";
import { getPlanById } from "./plans";
import { createMutationId, enqueueMutation, flushQueue, readQueue } from "./offline-sync";
import { fetchBootstrap } from "./bootstrap";
import { KITCHEN_CHANNEL, nextTicketStatus, normalizeTicket, ticketSource } from "./kitchen";
import {
  customerGroupDiscountRate,
  inventoryDiscrepancy,
  maxCashBack,
  resolveLoyaltyGroup,
  weightedAverageCost,
} from "./business-math";
import { formatTime, formatTimestamp } from "./format";
import { permissionsForPosition, type PermissionSet } from "./rbac";
import { fullPermissions, LEAST_PRIVILEGE_PERMISSIONS } from "./auth-roles";

const LEGACY_STORAGE_KEY = "tanawastore_pos_v1";
const THEME_KEY = "tanawa-theme";
const DEFAULT_TENANT_ID = "personal_demo";

let uidCounter = 0;
function uid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${Date.now()}-${uidCounter}`;
}

function customerDiscountRate(state: ConsoleState, customer: Customer): number {
  return customerGroupDiscountRate(state.customerGroups, customer);
}

type NewMenuItem = {
  title: string;
  type: MenuItemType;
  category: string;
  station: string;
  cost: number;
  price: number;
  emoji?: string;
  imageUrl?: string;
  recipe?: { stockId?: string; prepId?: string; qty: number }[];
};

type NewCustomer = {
  name: string;
  profileNum?: string;
  phone?: string;
  email?: string;
  birthday?: string;
  address?: string;
  gender?: string;
  comment?: string;
  group?: string;
  discountPct?: number;
};

type CustomerGroupInput = Omit<CustomerGroup, "id" | "deleted">;
type PromotionInput = Omit<Promotion, "id">;
type PositionInput = Omit<PositionRole, "id" | "systemRole">;
type RegisterInput = Omit<Register, "id" | "number" | "login" | "type">;
type BusinessLocationInput = Omit<BusinessLocation, "id" | "number">;

type NewEmployee = {
  name: string;
  phone?: string;
  login?: string;
  email?: string;
  position: string;
  role?: "tenant_owner" | "employee";
  status?: "active" | "suspended";
  pin: string;
};

/**
 * Best-effort membership persistence for Access → Employees. The local store
 * stays authoritative offline; the server upserts `employees` +
 * `tenant_memberships` when a database is configured.
 */
function persistEmployeeMembership(input: {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  login?: string;
  position: string;
  positionId?: string;
  role?: "tenant_owner" | "employee";
  status?: "active" | "suspended";
  pin: string;
}) {
  if (typeof fetch !== "function") return;
  void fetch("/api/v1/employees", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  }).catch(() => {
    // Offline/local mode: the queued local state syncs on reconnect.
  });
}

/** Best-effort persistence of the position permission matrix to PostgreSQL. */
function persistPosition(id: string | null, input: PositionInput, localId: string) {
  if (typeof fetch !== "function") return;
  const body = JSON.stringify({ id: localId, ...input, systemRole: false });
  void fetch(id ? `/api/v1/positions/${encodeURIComponent(id)}` : "/api/v1/positions", {
    method: id ? "PATCH" : "POST",
    headers: { "content-type": "application/json" },
    body,
  }).catch(() => {
    // Offline/local mode: the local snapshot remains authoritative.
  });
}

type NewFinanceTx = {
  type: "income" | "expense";
  category: string;
  comment: string;
  sum: number;
  accountId: string;
};

type NewSupply = {
  supplier: string;
  storage: string;
  accountId: string;
  comment: string;
  status: "Paid" | "Unpaid";
  lines: SupplyLineItem[];
};

type NewButchery = {
  date: string;
  storage: string;
  comment: string;
  primary: ButcheryLineItem;
  finals: ButcheryLineItem[];
};

type NewTransfer = {
  date: string;
  name: string;
  comment: string;
  employee: string;
  fromStorage: string;
  toStorage: string;
  lines: TransferLineItem[];
};

type NewStockDeduction = {
  date: string;
  storage: string;
  employee: string;
  reason: string;
  lines: StockDeductionLine[];
};

type NewInventoryCheck = {
  storage: string;
  type: "Full" | "Partial";
  startingDate: string;
  completedDate: string;
  lines: InventoryCheckLine[];
};

type SupplierInput = Omit<Supplier, "id">;
type OrderSourceInput = { title: string; displayOnPos: boolean; serviceFeePct: number };
type PaymentMethodInput = { title: string; paymentType: PosPaymentType; serviceFeePct: number | null; displayedOnPos: boolean };
type DeliverySettingsInput = DeliverySettings;
type SecuritySettingsInput = SecuritySettings;
type ReceiptSettingsInput = ReceiptSettings;
type StorageLocationInput = Omit<StorageLocation, "id">;
type OrderingUnitInput = Omit<OrderingUnit, "id">;

type Actions = {
  toggleTheme: () => void;
  toggleSidebar: () => void;
  toggleAccordion: (sectionId: string) => void;
  setActiveEmployee: (id: string) => void;
  lockPosTerminal: () => void;
  unlockPosWithPin: (pin: string) => boolean;
  unlockPosWithEmployee: (employeeId: string) => boolean;
  unlockPosWithRegisterPassword: (password: string) => boolean;
  markReportsViewed: () => void;
  toggleNetworkMode: () => void;

  showToast: (message: string, kind?: ToastKind) => void;
  openModal: (modal: ConsoleModal) => void;
  closeModal: () => void;
  setReceiptPreview: (receipt: Receipt | null) => void;
  resetDemoData: () => void;

  createOrderTab: (tableId?: string) => void;
  selectOrderTab: (tabId: string) => void;
  closeOrderTab: (tabId: string) => void;
  assignTableToOrder: (tabId: string, tableId: string) => void;
  attachCustomerToOrder: (tabId: string, customerId: string) => void;
  setOrderPromotion: (tabId: string, promotionId: string) => void;
  setOrderDiscount: (tabId: string, pct: number) => void;
  addItemToOrder: (menuItemId: string) => void;
  updateOrderItemQty: (lineUid: string, delta: number) => void;
  removeOrderLines: (uids: string[]) => void;
  clearOrderItems: () => void;
  setOrderNote: (note: string) => void;
  refundReceipt: (receiptNum: number) => void;
  sendOrderToKitchen: (tabId: string) => void;
  bumpKdsTicket: (ticketId: string) => void;
  setKdsTickets: (tickets: KdsTicket[]) => void;
  refreshKitchenTickets: () => Promise<void>;
  setMenuItemImage: (id: string, imageUrl: string) => void;
  setPlan: (plan: ConsoleState["plan"], invoiceNumber?: string) => void;
  setPosPayMethod: (method: PaymentMethod) => void;
  completePosSale: (tabId: string, method: PaymentMethod, amountTendered: number, cashBackRedeemed?: number) => Receipt | null;

  createMenuItem: (
    input: NewMenuItem,
  ) => { ok: true } | ({ ok: false } & ReturnType<typeof planLimitReachedPayload>);
  deleteMenuItem: (id: string) => void;
  createMenuCategory: (name: string, emoji?: string) => void;
  updateMenuCategory: (id: string, name: string) => void;
  deleteMenuCategory: (id: string) => void;
  createIngredientCategory: (name: string) => void;
  updateIngredientCategory: (id: string, name: string) => void;
  deleteIngredientCategory: (id: string) => void;
  createStation: (title: string, printTickets: boolean) => void;
  updateStation: (id: string, title: string, printTickets: boolean) => void;
  deleteStation: (id: string) => void;
  createSupply: (stockId: string, qty: number, unitCost: number) => void;
  createSupplyDelivery: (input: NewSupply) => void;
  createButchery: (input: NewButchery) => void;
  createTransfer: (input: NewTransfer) => void;
  createStockDeductionRecord: (input: NewStockDeduction) => void;
  createInventoryCheck: (input: NewInventoryCheck) => void;
  saveSupplier: (id: string | null, input: SupplierInput) => string;
  deleteSupplier: (id: string) => void;
  saveStorageLocation: (id: string | null, input: StorageLocationInput) => string;
  deleteStorageLocation: (id: string) => void;
  saveOrderingUnit: (id: string | null, input: OrderingUnitInput) => string;
  deleteOrderingUnit: (id: string) => void;
  addWasteReason: (name: string) => void;
  createStockDeduction: (stockId: string, qty: number, reason: string) => void;
  createFinanceTx: (input: NewFinanceTx) => void;
  createAccount: (name: string, type: "Bank account" | "Cash" | "e-Wallet", balance: number) => void;
  createFinanceCategory: (
    name: string,
    allowed: FinanceCategory["allowed"],
    displayOnPos: boolean,
    includeInPnl: boolean,
  ) => void;
  toggleFinanceCategoryFlag: (id: string, field: FinanceCategoryFlag) => void;
  toggleFinanceCategoryExpand: (id: string) => void;
  deleteFinanceCategory: (id: string) => void;
  setCashFlowAccountFilter: (accountId: string) => void;
  toggleCashFlowRow: (key: "begin" | "end" | "net") => void;
  setPnlConnected: (connected: boolean) => void;
  enablePayrollTracking: () => void;
  createCustomerGroup: (input: CustomerGroupInput) => void;
  updateCustomerGroup: (id: string, input: CustomerGroupInput) => void;
  deleteCustomerGroup: (id: string) => void;
  restoreCustomerGroup: (id: string) => void;
  saveLoyaltySettings: (settings: LoyaltySettings) => void;
  savePromotion: (promotion: PromotionInput, id?: string) => void;
  deletePromotion: (id: string) => void;
  addExcludedCategory: (id: string) => void;
  removeExcludedCategory: (id: string) => void;
  addExcludedProduct: (id: string) => void;
  removeExcludedProduct: (id: string) => void;
  createCustomer: (input: NewCustomer) => string;
  updateCustomer: (id: string, input: NewCustomer) => void;
  createEmployee: (input: NewEmployee) => void;
  updateEmployee: (id: string, input: NewEmployee) => void;
  resendEmployeeInvitation: (id: string) => void;
  revokeEmployeeInvitation: (id: string) => void;
  terminateUserSession: (id: string) => void;
  createIntegrationToken: () => void;
  toggleIntegration: (id: string) => void;
  payPendingInvoice: () => void;
  attachPaymentCard: (card: AttachedCard) => void;
  saveBillingDetails: (details: BillingDetails) => void;
  setOrderSource: (tabId: string, source: string) => void;
  saveOrderSource: (id: string | null, input: OrderSourceInput) => void;
  toggleOrderSourcePos: (id: string) => void;
  savePaymentMethodConfig: (id: string | null, input: PaymentMethodInput) => void;
  togglePaymentMethodPos: (id: string) => void;
  setOrderDelivery: (tabId: string, area: string) => void;
  saveDeliverySettings: (settings: DeliverySettingsInput) => void;
  saveSecuritySettings: (settings: SecuritySettingsInput) => void;
  saveReceiptSettings: (settings: ReceiptSettingsInput) => void;
  verifyAdminPassword: (password: string) => boolean;
  savePosition: (id: string | null, input: PositionInput) => void;
  duplicatePosition: (id: string) => void;
  deletePosition: (id: string) => void;
  saveRegister: (id: string | null, input: RegisterInput) => void;
  deleteRegister: (id: string) => void;
  saveBusinessLocation: (id: string | null, input: BusinessLocationInput) => string;
  completeOnboarding: (profile: TenantProfile, preset: OnboardingPreset) => void;
  flushOfflineQueue: () => Promise<void>;
  updateSettings: (patch: Partial<LocationSettings>) => void;
  submitGuestFeedback: (stars: number, comment: string) => void;
  runPostieAiImport: () => void;
};

type PosStoreValue = { state: ConsoleState; actions: Actions };

const PosStoreContext = createContext<PosStoreValue | null>(null);

function persistable(state: ConsoleState): ConsoleState {
  return {
    ...state,
    toasts: [],
    activeModal: null,
    receiptPreview: null,
  };
}

export function PosStoreProvider({
  children,
  tenantId = DEFAULT_TENANT_ID,
}: {
  children: ReactNode;
  tenantId?: string;
}) {
  const [state, setState] = useState<ConsoleState>(INITIAL_CONSOLE_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [hydratedTenant, setHydratedTenant] = useState<string | null>(null);
  const stateRef = useRef(state);
  const storageKey = tenantStorageKeys(tenantId).state;

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const update = useCallback((mutate: (draft: ConsoleState) => void) => {
    setState((prev) => {
      const draft = structuredClone(prev);
      mutate(draft);
      stateRef.current = draft;
      return draft;
    });
  }, []);

  // Restore the saved tenant state after mount so server HTML stays deterministic.
  // Re-runs whenever the active Clerk Organization (tenant) changes.
  useEffect(() => {
    let merged: ConsoleState | null = null;
    let cancelled = false;
    // Note: hydratedTenant still holds the previous tenant here, so the persist
    // effect's `hydratedTenant !== tenantId` guard blocks stale writes until the
    // restore below completes.
    try {
      const raw =
        window.localStorage.getItem(storageKey) ??
        // One-time migration from the pre-Phase-3 single-workspace key.
        window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ConsoleState>;
        const savedPositions = Array.isArray(parsed.positions) && parsed.positions.length > 0 && typeof parsed.positions[0] === "string"
          ? structuredClone(INITIAL_CONSOLE_STATE.positions)
          : parsed.positions;
        merged = {
          ...structuredClone(INITIAL_CONSOLE_STATE),
          ...parsed,
          settings: { ...structuredClone(INITIAL_CONSOLE_STATE.settings), ...(parsed.settings ?? {}) },
          positions: savedPositions ?? structuredClone(INITIAL_CONSOLE_STATE.positions),
          toasts: [],
          activeModal: null,
          receiptPreview: null,
        };
        const highestReceiptNum = Math.max(
          0,
          ...(merged.posOrders ?? []).map((order) => order.receiptNum),
          ...(merged.receipts ?? []).map((receipt) => receipt.receiptNum),
        );
        if ((merged.nextReceiptNum ?? 0) <= highestReceiptNum) {
          merged.nextReceiptNum = highestReceiptNum + 1;
        }
      }
    } catch {
      // Corrupted demo data — fall back to the fresh seed.
    }
    queueMicrotask(() => {
      if (cancelled) return;
      const restored = merged ?? structuredClone(INITIAL_CONSOLE_STATE);
      setState(restored);
      stateRef.current = restored;
      // Persist the restored snapshot immediately: tests and a fast reload must
      // never observe an empty tenant namespace between hydration and the
      // persist effect.
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(persistable(restored)));
      } catch {
        // Quota/private mode.
      }
      setHydrated(true);
      setHydratedTenant(tenantId);
    });
    return () => {
      cancelled = true;
    };
  }, [storageKey, tenantId]);

  // Readiness marker for automation; set after the restored state has rendered.
  useEffect(() => {
    if (hydrated) document.documentElement.dataset.storeHydrated = "true";
  }, [hydrated]);

  // Hydrate live PostgreSQL tenants from /api/v1/bootstrap. Local/CI mode and
  // unreachable servers keep the tenant-namespaced localStorage snapshot.
  const remoteRef = useRef(false);
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void fetchBootstrap(tenantId, window.localStorage)
        .then((remote) => {
          if (!remote || cancelled) return;
          remoteRef.current = true;
          setState(remote);
          stateRef.current = remote;
        })
        .catch(() => {
          // Offline / unauthenticated: stay on the local snapshot.
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [hydrated, tenantId]);

  // Keep kitchen screens in sync across tabs, even without a database.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const storageKey = `tanawa_kitchen_tickets_${tenantId}`;
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(KITCHEN_CHANNEL) : null;
    const apply = (tickets: KdsTicket[] | undefined) => {
      if (!Array.isArray(tickets)) return;
      setState((prev) => ({ ...prev, kdsTickets: tickets }));
    };
    if (channel) channel.onmessage = (event: MessageEvent) => apply(event.data?.tickets);
    const onStorage = (event: StorageEvent) => {
      if (event.key !== storageKey || !event.newValue) return;
      try {
        apply(JSON.parse(event.newValue) as KdsTicket[]);
      } catch {
        // Ignore malformed cross-tab payloads.
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      channel?.close();
      window.removeEventListener("storage", onStorage);
    };
  }, [tenantId]);

  // Debounced console mutations → PostgreSQL (Settings, plan, onboarding).
  // Employees only send the slices their Position grants; POS-only roles
  // (Storekeeper, Waiter, …) skip the call entirely instead of earning a 403.
  useEffect(() => {
    if (!hydrated || !remoteRef.current) return;
    const timer = window.setTimeout(() => {
      const currentEmployee = state.employees.find((entry) => entry.id === state.currentStaffId);
      const permissions: PermissionSet = !currentEmployee || currentEmployee.role === "tenant_owner"
        ? fullPermissions()
        : (() => {
            const position = state.positions.find((entry) => entry.title === currentEmployee.position);
            return position ? permissionsForPosition(position) : { ...LEAST_PRIVILEGE_PERMISSIONS };
          })();
      const canManageSubscription = !currentEmployee || currentEmployee.role !== "employee";
      const payload: Record<string, unknown> = {};
      if (permissions.canEditSettings) {
        payload.general = {
          companyName: state.settings.companyName,
          currencySymbol: state.settings.currencySymbol,
          timezone: state.settings.timezone,
          logoUrl: state.settings.logoUrl ?? state.settings.logo,
          tin: state.settings.tin ?? "",
        };
        payload.receipt = state.receiptSettings;
        payload.delivery = state.deliverySettings;
        payload.security = state.securitySettings;
        payload.loyalty = state.loyaltySettings;
      }
      if (canManageSubscription) {
        payload.plan = state.plan;
        payload.onboardingCompleted = state.onboardingCompleted;
      }
      if (Object.keys(payload).length === 0) {
        setState((prev) => ({ ...prev, syncStatus: navigator.onLine ? "saved" : "offline" }));
        return;
      }
      setState((prev) => ({ ...prev, syncStatus: navigator.onLine ? "saving" : "offline" }));
      void fetch("/api/v1/state/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      })
        .then((response) => {
          const status = response.ok && navigator.onLine ? "saved" : "offline";
          setState((prev) => ({
            ...prev,
            syncStatus: status,
            ...(status === "saved" ? { lastSyncedAt: new Date().toISOString() } : {}),
          }));
        })
        .catch(() => {
          setState((prev) => ({ ...prev, syncStatus: "offline" }));
        });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    tenantId,
    state.settings,
    state.receiptSettings,
    state.deliverySettings,
    state.securitySettings,
    state.loyaltySettings,
    state.plan,
    state.onboardingCompleted,
    state.currentStaffId,
    state.employees,
    state.positions,
  ]);

  // Network changes flip the header pill between Saved and Offline.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onOffline = () => setState((prev) => ({ ...prev, isOnline: false, syncStatus: "offline" }));
    const onOnline = () => setState((prev) => ({ ...prev, isOnline: true, syncStatus: remoteRef.current ? "saved" : prev.syncStatus }));
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = state.theme;
    try {
      window.localStorage.setItem(THEME_KEY, state.theme);
    } catch {
      // Storage can be unavailable in private mode.
    }
  }, [state.theme]);

  useEffect(() => {
    if (hydratedTenant !== tenantId) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(persistable(state)));
    } catch {
      // Ignore quota errors; the UI stays usable in memory.
    }
  }, [state, storageKey, tenantId, hydratedTenant]);

  const toastTimers = useRef<number[]>([]);
  useEffect(() => {
    const timers = toastTimers.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  const showToast = useCallback((message: string, kind: ToastKind = "info") => {
    const id = Date.now() + Math.random();
    setState((prev) => ({ ...prev, toasts: [...prev.toasts, { id, message, kind }] }));
    const timer = window.setTimeout(() => {
      setState((prev) => ({ ...prev, toasts: prev.toasts.filter((toast) => toast.id !== id) }));
    }, 2900);
    toastTimers.current.push(timer);
  }, []);

  const openModal = useCallback((modal: ConsoleModal) => update((draft) => { draft.activeModal = modal; }), [update]);
  const closeModal = useCallback(() => update((draft) => { draft.activeModal = null; }), [update]);
  const setReceiptPreview = useCallback(
    (receipt: Receipt | null) => update((draft) => { draft.receiptPreview = receipt; }),
    [update],
  );

  const actions = useMemo<Actions>(() => {
    const getOrder = (s: ConsoleState, tabId?: string) =>
      s.posOrders.find((order) => order.id === (tabId ?? s.activePosOrderId)) ?? s.posOrders[0];

    const defaultSource = (s: ConsoleState) =>
      s.orderSources?.find((source) => source.displayOnPos)?.title ?? "Dine-in";

    const addMovement = (draft: ConsoleState, movement: StockMovement) => {
      draft.stockMovements.unshift(movement);
    };

    const changeStorageQty = (
      draft: ConsoleState,
      itemId: string,
      storage: string,
      delta: number,
      preferredLocations: string[] = [],
    ) => {
      const item = draft.stockItems.find((entry) => entry.id === itemId);
      if (!item) return;
      const defaultStorage = draft.storageLocations[0] ?? "Storage 1";
      if (!item.storageQuantities) item.storageQuantities = { [defaultStorage]: item.stock };
      if (delta >= 0) {
        const quantity = (item.storageQuantities[storage] ?? 0) + delta;
        delete item.storageQuantities[storage];
        item.storageQuantities[storage] = quantity;
        return;
      }
      let remaining = Math.abs(delta);
      const allLocations = Object.keys(item.storageQuantities);
      const selectedLocations = preferredLocations.length ? preferredLocations : [storage, ...allLocations];
      const mostRecentlyChanged = [...allLocations].reverse().filter((location) => selectedLocations.includes(location));
      const orderedLocations = preferredLocations.length
        ? [...new Set([...mostRecentlyChanged, ...selectedLocations.slice().reverse()])]
        : [...new Set([storage, ...allLocations])];
      for (const location of orderedLocations) {
        const available = item.storageQuantities[location] ?? 0;
        const deducted = Math.min(available, remaining);
        item.storageQuantities[location] = available - deducted;
        remaining -= deducted;
        if (remaining <= 0) break;
      }
    };

    /** Deduct a recipe line, expanding nested preparations. */
    const deductRecipe = (
      draft: ConsoleState,
      recipe: MenuItem["recipe"],
      qty: number,
      reason: string,
      time: string,
      preferredLocations: string[],
    ) => {
      recipe.forEach((line) => {
        if (line.prepId) {
          const prep = draft.preparations.find((entry) => entry.id === line.prepId);
          if (prep) deductRecipe(draft, prep.recipe, line.qty * qty, reason, time, preferredLocations);
          return;
        }
        if (!line.stockId) return;
        const stock = draft.stockItems.find((item) => item.id === line.stockId);
        if (!stock) return;
        const used = line.qty * qty;
        stock.stock = Math.max(0, stock.stock - used);
        const preferredStorage = preferredLocations[0] ?? draft.storageLocations[0] ?? "Storage 1";
        changeStorageQty(draft, stock.id, preferredStorage, -used, preferredLocations);
        addMovement(draft, {
          time,
          title: stock.title,
          reason,
          delta: -used,
          unit: stock.unit,
        });
      });
    };

    const restockRecipe = (
      draft: ConsoleState,
      recipe: MenuItem["recipe"],
      qty: number,
      reason: string,
      time: string,
      preferredLocations: string[],
    ) => {
      recipe.forEach((line) => {
        if (line.prepId) {
          const prep = draft.preparations.find((entry) => entry.id === line.prepId);
          if (prep) restockRecipe(draft, prep.recipe, line.qty * qty, reason, time, preferredLocations);
          return;
        }
        if (!line.stockId) return;
        const stock = draft.stockItems.find((item) => item.id === line.stockId);
        if (!stock) return;
        const restored = line.qty * qty;
        stock.stock += restored;
        const preferredStorage = preferredLocations[0] ?? draft.storageLocations[0] ?? "Storage 1";
        changeStorageQty(draft, stock.id, preferredStorage, restored, preferredLocations);
        addMovement(draft, {
          time,
          title: stock.title,
          reason,
          delta: restored,
          unit: stock.unit,
        });
      });
    };

    /** Cross-tab Kitchen Kit sync when PostgreSQL is not configured. */
    const broadcastKitchen = (tickets: KdsTicket[]) => {
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem(`tanawa_kitchen_tickets_${tenantId}`, JSON.stringify(tickets));
      } catch {
        // Quota/private mode: BroadcastChannel still reaches open tabs.
      }
      if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel(KITCHEN_CHANNEL);
        channel.postMessage({ type: "tickets", tickets });
        channel.close();
      }
    };

    const actionsObject: Actions = {
      toggleTheme: () =>
        update((draft) => { draft.theme = draft.theme === "light" ? "dark" : "light"; }),

      toggleSidebar: () => update((draft) => { draft.sidebarCollapsed = !draft.sidebarCollapsed; }),

      toggleAccordion: (sectionId) =>
        update((draft) => {
          draft.expandedAccordions[sectionId] = !draft.expandedAccordions[sectionId];
        }),

      setActiveEmployee: (id) => {
        const employee = stateRef.current.employees.find((entry) => entry.id === id);
        update((draft) => { draft.currentStaffId = id; });
        if (employee) showToast(`Switched active user to ${employee.name}`, "blue");
      },

      lockPosTerminal: () => update((draft) => { draft.posLocked = true; }),

      unlockPosWithPin: (pin) => {
        const snapshot = stateRef.current;
        const employee = snapshot.employees.find(
          (entry) => entry.pin === pin && entry.status !== "suspended",
        );
        if (!employee) return false;
        const position = snapshot.positions.find((entry) => entry.title === employee.position);
        if (position && !position.posAccess) return false;
        update((draft) => {
          draft.currentStaffId = employee.id;
          draft.posLocked = false;
        });
        showToast(`Unlocked — welcome, ${employee.name}!`, "success");
        return true;
      },

      unlockPosWithEmployee: (employeeId) => {
        const employee = stateRef.current.employees.find(
          (entry) => entry.id === employeeId && entry.status !== "suspended",
        );
        if (!employee) return false;
        update((draft) => {
          draft.currentStaffId = employee.id;
          draft.posLocked = false;
        });
        showToast(`Unlocked — welcome, ${employee.name}!`, "success");
        return true;
      },

      unlockPosWithRegisterPassword: (password) => {
        const register = stateRef.current.registers[0];
        if (!register || register.password !== password) return false;
        update((draft) => { draft.posLocked = false; });
        showToast(`Register ${register.login} unlocked.`, "success");
        return true;
      },

      markReportsViewed: () => {
        if (stateRef.current.onboarding.viewedReports) return;
        update((draft) => { draft.onboarding.viewedReports = true; });
      },

      toggleNetworkMode: () => {
        const wasOnline = stateRef.current.isOnline;
        const queued = stateRef.current.offlineQueued;
        if (wasOnline) {
          update((draft) => { draft.isOnline = false; });
          showToast("Offline mode: receipts will queue locally.", "info");
          return;
        }
        update((draft) => {
          draft.isOnline = true;
          draft.offlineQueued = 0;
        });
        if (queued > 0) {
          showToast(`Synced ${queued} offline receipt(s) to Management Console!`, "success");
        }
      },

      showToast,
      openModal,
      closeModal,
      setReceiptPreview,

      resetDemoData: () => {
        const fresh = structuredClone(INITIAL_CONSOLE_STATE);
        setState(fresh);
        stateRef.current = fresh;
        try {
          window.localStorage.removeItem(storageKey);
          window.localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
          // Ignore storage failures.
        }
        showToast("Demo data reset to the original tanawa seed.", "success");
      },

      createOrderTab: (tableId = "TAKEAWAY") => {
        update((draft) => {
          const num = draft.nextReceiptNum++;
          const order = {
            id: `ord-${num}`,
            receiptNum: num,
            tableId,
            source: defaultSource(draft),
            guests: 1,
            staffId: draft.currentStaffId,
            customerId: "",
            discountPct: 0,
            note: "",
            openedAt: formatTime(),
            items: [],
          };
          draft.posOrders.unshift(order);
          draft.activePosOrderId = order.id;
        });
      },

      selectOrderTab: (tabId) => update((draft) => { draft.activePosOrderId = tabId; }),

      closeOrderTab: (tabId) => {
        update((draft) => {
          draft.posOrders = draft.posOrders.filter((order) => order.id !== tabId);
          if (draft.activePosOrderId === tabId) {
            draft.activePosOrderId = draft.posOrders[0]?.id ?? "";
          }
          if (draft.posOrders.length === 0) {
            const num = draft.nextReceiptNum++;
            const fresh = {
              id: `ord-${num}`,
              receiptNum: num,
              tableId: "TAKEAWAY",
              source: defaultSource(draft),
              guests: 1,
              staffId: draft.currentStaffId,
              customerId: "",
              discountPct: 0,
              note: "",
              openedAt: formatTime(),
              items: [],
            };
            draft.posOrders.unshift(fresh);
            draft.activePosOrderId = fresh.id;
          }
        });
        showToast("Check closed.", "info");
      },

      assignTableToOrder: (tabId, tableId) =>
        update((draft) => {
          const order = draft.posOrders.find((entry) => entry.id === tabId);
          if (order) order.tableId = tableId;
        }),

      attachCustomerToOrder: (tabId, customerId) =>
        update((draft) => {
          const order = draft.posOrders.find((entry) => entry.id === tabId);
          if (!order) return;
          const customer = draft.customers.find((entry) => entry.id === customerId);
          order.customerId = customerId;
          if (customer) order.discountPct = customerDiscountRate(draft, customer);
          else order.discountPct = 0;
        }),

      setOrderPromotion: (tabId, promotionId) =>
        update((draft) => {
          const order = draft.posOrders.find((entry) => entry.id === tabId);
          if (!order) return;
          order.promotionId = promotionId;
        }),

      setOrderDiscount: (tabId, pct) =>
        update((draft) => {
          const order = draft.posOrders.find((entry) => entry.id === tabId);
          if (order) order.discountPct = Math.min(100, Math.max(0, pct));
        }),

      addItemToOrder: (menuItemId) =>
        update((draft) => {
          const order = getOrder(draft);
          const menuItem = draft.menuItems.find((entry) => entry.id === menuItemId);
          if (!order || !menuItem) return;
          const existing = order.items.find((line) => line.menuId === menuItemId && !line.sent);
          if (existing) {
            existing.qty += 1;
            return;
          }
          order.items.push({
            uid: uid("li"),
            menuId: menuItem.id,
            name: menuItem.title,
            unitPrice: menuItem.price,
            qty: 1,
            sent: false,
          });
        }),

      updateOrderItemQty: (lineUid, delta) =>
        update((draft) => {
          const order = getOrder(draft);
          if (!order) return;
          const index = order.items.findIndex((line) => line.uid === lineUid);
          if (index === -1) return;
          order.items[index].qty += delta;
          if (order.items[index].qty <= 0) order.items.splice(index, 1);
        }),

      removeOrderLines: (uids) =>
        update((draft) => {
          const order = getOrder(draft);
          if (!order) return;
          const remove = new Set(uids);
          order.items = order.items.filter((line) => !remove.has(line.uid));
        }),

      clearOrderItems: () =>
        update((draft) => {
          const order = getOrder(draft);
          if (order) order.items = [];
        }),

      setOrderNote: (note) =>
        update((draft) => {
          const order = getOrder(draft);
          if (order) order.note = note;
        }),

      refundReceipt: (receiptNum) => {
        const snapshot = stateRef.current;
        const receipt = snapshot.receipts.find((entry) => entry.receiptNum === receiptNum && !entry.refunded);
        if (!receipt) {
          showToast("Receipt not found or already refunded.", "info");
          return;
        }
        const time = formatTimestamp();
        const registerLocation = snapshot.registers[0]?.location;
        const saleLocation = snapshot.locations.find((entry) =>
          entry.id === registerLocation || entry.name === registerLocation,
        ) ?? snapshot.locations[0];
        const deductionStorages = saleLocation?.storageLocations ?? [];
        update((draft) => {
          const draftReceipt = draft.receipts.find((entry) => entry.receiptNum === receiptNum && !entry.refunded);
          if (!draftReceipt) return;
          draftReceipt.refunded = true;

          draftReceipt.items.forEach((line) => {
            const menuItem = draft.menuItems.find((entry) => entry.id === line.menuId);
            if (!menuItem) return;
            restockRecipe(
              draft,
              menuItem.recipe,
              line.qty,
              `Refund Receipt #${receiptNum} (${menuItem.title})`,
              time,
              deductionStorages,
            );
          });

          const accountId = draftReceipt.paymentMethod === "Cash" ? saleLocation?.cashAccountId : saleLocation?.bankAccountId;
          const account = draft.accounts.find((entry) => entry.id === accountId) ??
            (draftReceipt.paymentMethod === "Cash"
              ? draft.accounts.find((entry) => entry.isCashDrawer)
              : draft.accounts.find((entry) => entry.id === "acc-bank"));
          if (account) account.balance -= draftReceipt.total;

          draft.transactions.unshift({
            id: uid("tx-refund"),
            date: formatTimestamp(new Date()),
            type: "expense",
            category: "POS Refunds",
            comment: `Refund Receipt #${receiptNum} (${draftReceipt.tableName})`,
            sum: draftReceipt.total,
            account: accountDisplayName(account, draft.settings.companyName),
          });
        });
        if (typeof window !== "undefined") {
          enqueueMutation(window.localStorage, tenantId, {
            clientMutationId: createMutationId(),
            timestamp: new Date().toISOString(),
            tenantId,
            type: "refund",
            payload: {
              receiptNum,
              paymentMethod: receipt.paymentMethod,
              total: receipt.total,
              subtotal: receipt.subtotal,
              discountAmt: receipt.discountAmt,
              tax: receipt.tax,
              profit: receipt.profit,
              items: receipt.items,
            },
          });
        }
        showToast(`Receipt #${receiptNum} refunded — stock restored.`, "success");
      },

      sendOrderToKitchen: (tabId) => {
        const order = getOrder(stateRef.current, tabId);
        if (!order) return;
        const unsent = order.items.filter((line) => !line.sent);
        if (unsent.length === 0) {
          showToast("All items already sent to Kitchen Kit.", "info");
          return;
        }
        const tableName = floorTableName(order.tableId);
        const time = formatTime();
        const source = ticketSource(order);
        const comment = order.note?.trim() || undefined;
        const openedAtMs = Date.now();
        const itemsByStation = new Map<string, { name: string; qty: number }[]>();
        unsent.forEach((line) => {
          const station = stateRef.current.menuItems.find((entry) => entry.id === line.menuId)?.station ?? "Kitchen";
          const bucket = itemsByStation.get(station) ?? [];
          bucket.push({ name: line.name, qty: line.qty });
          itemsByStation.set(station, bucket);
        });
        const tickets: KdsTicket[] = [...itemsByStation.entries()].map(([station, items]) =>
          normalizeTicket({
            id: uid("kds"),
            receiptNum: order.receiptNum,
            tableName,
            station,
            source,
            comment,
            items,
            time,
            status: "queued",
            openedAtMs,
          }),
        );
        update((draft) => {
          const draftOrder = draft.posOrders.find((entry) => entry.id === order.id);
          if (!draftOrder) return;
          draft.kdsTickets.unshift(...tickets);
          draftOrder.items.forEach((line) => { line.sent = true; });
        });
        queueMicrotask(() => broadcastKitchen(stateRef.current.kdsTickets));
        if (typeof fetch === "function") {
          void fetch("/api/v1/kitchen/orders", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ tickets }),
          }).catch(() => undefined);
        }
        showToast(`Sent ${unsent.length} item(s) to Kitchen Kit!`, "success");
      },

      bumpKdsTicket: (ticketId) => {
        const ticket = stateRef.current.kdsTickets.find((entry) => entry.id === ticketId);
        if (!ticket) return;
        const status = nextTicketStatus(ticket.status ?? "queued");
        update((draft) => {
          if (status === "served") {
            draft.kdsTickets = draft.kdsTickets.filter((entry) => entry.id !== ticketId);
            return;
          }
          const current = draft.kdsTickets.find((entry) => entry.id === ticketId);
          if (current) {
            current.status = status;
            if (status === "preparing") current.startedAt = new Date().toISOString();
            if (status === "ready") current.completedAt = new Date().toISOString();
          }
        });
        queueMicrotask(() => broadcastKitchen(stateRef.current.kdsTickets));
        if (typeof fetch === "function") {
          void fetch(`/api/v1/kitchen/orders/${encodeURIComponent(ticketId)}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ status }),
          }).catch(() => undefined);
        }
        showToast(status === "served" ? "Kitchen ticket completed!" : `Ticket marked ${status}.`, "success");
      },

      setKdsTickets: (tickets) => {
        update((draft) => { draft.kdsTickets = tickets; });
      },

      refreshKitchenTickets: async () => {
        if (typeof fetch !== "function") return;
        try {
          const response = await fetch("/api/v1/kitchen/orders", { headers: { accept: "application/json" } });
          if (!response.ok) return;
          const payload = (await response.json()) as { mode?: string; tickets?: KdsTicket[] };
          if (payload.mode !== "postgres" || !Array.isArray(payload.tickets)) return;
          update((draft) => { draft.kdsTickets = payload.tickets as KdsTicket[]; });
        } catch {
          // Offline: the BroadcastChannel/local snapshot keeps the board alive.
        }
      },

      setPosPayMethod: (method) => update((draft) => { draft.posPayMethod = method; }),

      completePosSale: (tabId, method, amountTendered, requestedCashBack = 0) => {
        const snapshot = stateRef.current;
        const order = snapshot.posOrders.find((entry) => entry.id === tabId);
        if (!order || order.items.length === 0) return null;

        const activePromotions = getActivePromotions(snapshot.promotions);
        const promotion = order.promotionId === undefined
          ? activePromotions[0]
          : activePromotions.find((entry) => entry.id === order.promotionId);
        const totals = calcOrderTotals(
          order,
          snapshot.menuItems,
          snapshot.settings.vatRate,
          getExcludedMenuItemIds(snapshot.menuItems, snapshot.menuCategories, snapshot.excludedCategoryIds, snapshot.excludedProductIds),
          promotion,
          snapshot.menuCategories,
          posPricingRules(snapshot.settings),
        );
        const saleCustomer = snapshot.customers.find((entry) => entry.id === order.customerId);
        const cashBackLimit = saleCustomer
          ? maxCashBack(
              saleCustomer.bonusBalance ?? 0,
              totals.cashBackEligibleTotal,
              snapshot.loyaltySettings.maximumPct,
            )
          : 0;
        const cashBackRedeemed = Math.max(0, Math.min(requestedCashBack, cashBackLimit));
        const deliveryArea = order.deliveryArea
          ? snapshot.deliverySettings?.areas.find((area) => area.name === order.deliveryArea)
          : undefined;
        const deliveryFee = deliveryArea?.cost ?? 0;
        const grandTotal = totals.total + deliveryFee;
        const amountDue = Math.max(0, grandTotal - cashBackRedeemed);
        const employee = snapshot.employees.find((entry) => entry.id === snapshot.currentStaffId) ?? snapshot.employees[0];
        const tableName = floorTableName(order.tableId);
        const registerLocation = snapshot.registers[0]?.location;
        const saleLocation = snapshot.locations.find((entry) =>
          entry.id === registerLocation || entry.name === registerLocation,
        ) ?? snapshot.locations[0];
        const deductionStorages = saleLocation?.storageLocations ?? [];
        const now = new Date();
        const time = formatTime(now);
        const profit = Math.max(0, totals.subtotal - totals.discountAmt - totals.costTotal);

        const receipt: Receipt = {
          receiptNum: order.receiptNum,
          staffId: employee.id,
          staffName: employee.name,
          tableName,
          openedAt: order.openedAt || time,
          closedAt: time,
          closedDate: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`,
          paymentMethod: method,
          subtotal: totals.subtotal,
          discountAmt: totals.discountAmt,
          tax: totals.tax,
          profit,
          total: grandTotal,
          cashBackRedeemed,
          serviceCharge: totals.serviceCharge,
          deliveryArea: deliveryArea?.name,
          deliveryFee: deliveryFee || undefined,
          comment: order.note?.trim() || undefined,
          customerName: saleCustomer?.name,
          customerPhone: saleCustomer?.phone || undefined,
          customerAddress: saleCustomer?.address || undefined,
          promotionTitle: promotion?.title,
          promotionDiscountAmt: totals.promotionDiscountAmt,
          promotionBonus: totals.promotionBonus,
          items: order.items.map((line) => ({
            menuId: line.menuId,
            name: line.name,
            qty: line.qty,
            unitPrice: line.unitPrice,
          })),
          tendered: amountTendered,
          change: Math.max(0, amountTendered - amountDue),
        };

        update((draft) => {
          const draftOrder = draft.posOrders.find((entry) => entry.id === order.id);
          if (!draftOrder) return;

          draftOrder.items.forEach((line) => {
            const menuItem = draft.menuItems.find((entry) => entry.id === line.menuId);
            if (!menuItem) return;
            deductRecipe(
              draft,
              menuItem.recipe,
              line.qty,
              `Receipt #${draftOrder.receiptNum} (${menuItem.title})`,
              time,
              deductionStorages,
            );
          });

          if (draftOrder.customerId) {
            const customer = draft.customers.find((entry) => entry.id === draftOrder.customerId);
            if (customer) {
              customer.overallSum += grandTotal;
              if (method === "Cash") customer.cashSum += amountDue;
              else customer.cardSum += amountDue;
              customer.receiptCount += 1;
              customer.bonusBalance = Math.max(0, (customer.bonusBalance ?? 0) - cashBackRedeemed);
              const group = draft.customerGroups.find((entry) => !entry.deleted && entry.title === customer.group);
              if (group?.loyaltyProgram === "Bonus system") {
                customer.bonusBalance = (customer.bonusBalance ?? 0) +
                  Math.max(0, totals.subtotal - totals.discountAmt) * group.rate / 100;
              }
              customer.bonusBalance = (customer.bonusBalance ?? 0) + totals.promotionBonus;

              const eligibleConditions = [
                ...(draft.loyaltySettings.cashBackTransition === "yes" ? draft.loyaltySettings.cashBackConditions : []),
                ...(draft.loyaltySettings.discountTransition === "yes" ? draft.loyaltySettings.discountConditions : []),
              ];
              const transitionGroup = resolveLoyaltyGroup(
                customer.overallSum,
                draft.customerGroups,
                eligibleConditions,
              );
              if (transitionGroup) {
                customer.group = transitionGroup.title;
                draft.posOrders.forEach((activeOrder) => {
                  if (activeOrder.customerId === customer.id) {
                    activeOrder.discountPct = customerDiscountRate(draft, customer);
                  }
                });
              }
            }
          }

          draft.receipts.unshift(receipt);

          const accountId = method === "Cash" ? saleLocation?.cashAccountId : saleLocation?.bankAccountId;
          const account = draft.accounts.find((entry) => entry.id === accountId) ??
            (method === "Cash"
              ? draft.accounts.find((entry) => entry.isCashDrawer)
              : draft.accounts.find((entry) => entry.id === "acc-bank"));
          if (account) account.balance += amountDue;

          const transaction: FinanceTransaction = {
            id: uid("tx-sale"),
            date: formatTimestamp(now),
            type: "income",
            category: "POS Sales",
            comment: `Receipt #${draftOrder.receiptNum} (${tableName})`,
            sum: amountDue,
            account: accountDisplayName(account, draft.settings.companyName),
          };
          draft.transactions.unshift(transaction);

          if (!draft.isOnline) draft.offlineQueued += 1;
          draft.onboarding.madeSale = true;
          draft.receiptPreview = receipt;

          draft.posOrders = draft.posOrders.filter((entry) => entry.id !== draftOrder.id);
          if (draft.posOrders.length === 0 || !draft.settings.showFloorPlan) {
            const num = draft.nextReceiptNum++;
            const fresh = {
              id: `ord-${num}`,
              receiptNum: num,
              tableId: "TAKEAWAY",
              source: defaultSource(draft),
              guests: 1,
              staffId: draft.currentStaffId,
              customerId: "",
              discountPct: 0,
              note: "",
              openedAt: time,
              items: [],
            };
            draft.posOrders.unshift(fresh);
            draft.activePosOrderId = fresh.id;
          } else {
            draft.activePosOrderId = draft.posOrders[0].id;
          }
        });

        if (typeof window !== "undefined") {
          enqueueMutation(window.localStorage, tenantId, {
            clientMutationId: createMutationId(),
            timestamp: now.toISOString(),
            tenantId,
            type: "receipt",
            payload: {
              receiptNum: receipt.receiptNum,
              staffId: receipt.staffId,
              staffName: receipt.staffName,
              tableName: receipt.tableName,
              paymentMethod: receipt.paymentMethod,
              subtotal: receipt.subtotal,
              discountAmt: receipt.discountAmt,
              tax: receipt.tax,
              total: receipt.total,
              profit: receipt.profit,
              closedAt: receipt.closedAt,
              items: receipt.items,
            },
          });
        }
        showToast(`Check #${receipt.receiptNum} synced to Reports, Stock & Finances!`, "success");
        return receipt;
      },

      createMenuItem: (input) => {
        const currentCount = stateRef.current.menuItems.length;
        const plan = stateRef.current.plan ?? "mini";
        const limits = getPlanLimits(plan);
        if (currentCount >= limits.maxItems) {
          showToast(
            `Plan limit reached (${currentCount}/${limits.maxItems} items). Upgrade to add more.`,
            "info",
          );
          return {
            ok: false as const,
            ...planLimitReachedPayload(currentCount, limits.maxItems, nextPlanForItemCap(limits.plan)),
          };
        }
        update((draft) => {
          const menuItem: MenuItem = {
            id: uid("prod"),
            title: input.title,
            type: input.type,
            category: input.category,
            station: input.station,
            cost: input.cost,
            price: input.price,
            emoji: input.emoji ?? "🍽️",
            imageUrl: input.imageUrl,
            recipe: input.recipe ?? [],
          };
          draft.menuItems.push(menuItem);
          draft.onboarding.createdItem = true;
          if (!draft.menuCategories.some((category) => category.name === input.category)) {
            draft.menuCategories.push({
              id: uid("mc"),
              name: input.category,
              emoji: "🍽️",
              sales: 0,
            });
          }
        });
        showToast(`Added "${input.title}" to Menu & POS Register!`, "success");
        return { ok: true as const };
      },

      deleteMenuItem: (id) => {
        update((draft) => { draft.menuItems = draft.menuItems.filter((item) => item.id !== id); });
        showToast("Item removed from menu.", "info");
      },

      setMenuItemImage: (id, imageUrl) => {
        update((draft) => {
          const item = draft.menuItems.find((entry) => entry.id === id);
          if (item) item.imageUrl = imageUrl || undefined;
        });
        showToast(imageUrl ? "Product photo saved." : "Product photo removed.", "success");
      },

      setPlan: (plan, invoiceNumber) => {
        const amount = getPlanById(plan).monthlyPricePhp;
        update((draft) => {
          draft.plan = plan;
          draft.subscriptionStatus = "Paid";
          draft.trialEndsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
          draft.pendingInvoice = null;
          const now = new Date();
          draft.paidInvoices.unshift({
            id: `inv-${now.getTime()}`,
            number: invoiceNumber ?? String(now.getTime()).slice(-6),
            created: formatTimestamp(now),
            paid: formatTimestamp(now),
            amount,
          });
        });
        showToast(`Plan upgraded to ${plan}.`, "success");
      },

      createMenuCategory: (name, emoji = "🍽️") => {
        const cleanName = name.trim();
        if (!cleanName) return;
        if (stateRef.current.menuCategories.some((category) => category.name.toLowerCase() === cleanName.toLowerCase())) {
          showToast(`Category "${cleanName}" already exists.`, "info");
          return;
        }
        update((draft) => {
          draft.menuCategories.push({ id: uid("mc"), name: cleanName, emoji, sales: 0 });
        });
        showToast(`Added "${cleanName}" to Menu & POS Register!`, "success");
      },

      updateMenuCategory: (id, name) => {
        const cleanName = name.trim();
        if (!cleanName) return;
        const existing = stateRef.current.menuCategories.find((category) => category.id === id);
        if (!existing) return;
        if (stateRef.current.menuCategories.some((category) => category.id !== id && category.name.toLowerCase() === cleanName.toLowerCase())) {
          showToast(`Category "${cleanName}" already exists.`, "info");
          return;
        }
        update((draft) => {
          const category = draft.menuCategories.find((entry) => entry.id === id);
          if (!category) return;
          const previousName = category.name;
          category.name = cleanName;
          draft.menuItems.forEach((item) => {
            if (item.category === previousName) item.category = cleanName;
          });
        });
        showToast(`Renamed "${existing.name}" to "${cleanName}".`, "success");
      },

      deleteMenuCategory: (id) => {
        const existing = stateRef.current.menuCategories.find((category) => category.id === id);
        if (!existing) return;
        update((draft) => {
          draft.menuCategories = draft.menuCategories.filter((category) => category.id !== id);
          draft.menuItems.forEach((item) => {
            if (item.category === existing.name) item.category = "";
          });
        });
        showToast(`Deleted "${existing.name}" from Menu & POS Register.`, "info");
      },

      createIngredientCategory: (name) => {
        const cleanName = name.trim();
        if (!cleanName) return;
        if (stateRef.current.ingredientCategories.some((category) => category.name.toLowerCase() === cleanName.toLowerCase())) {
          showToast(`Ingredient category "${cleanName}" already exists.`, "info");
          return;
        }
        update((draft) => {
          draft.ingredientCategories.push({ id: uid("ic"), name: cleanName });
        });
        showToast(`Added ingredient category "${cleanName}".`, "success");
      },

      updateIngredientCategory: (id, name) => {
        const cleanName = name.trim();
        const existing = stateRef.current.ingredientCategories.find((category) => category.id === id);
        if (!cleanName || !existing) return;
        if (stateRef.current.ingredientCategories.some((category) => category.id !== id && category.name.toLowerCase() === cleanName.toLowerCase())) {
          showToast(`Ingredient category "${cleanName}" already exists.`, "info");
          return;
        }
        update((draft) => {
          const category = draft.ingredientCategories.find((entry) => entry.id === id);
          if (!category) return;
          const previousName = category.name;
          category.name = cleanName;
          draft.stockItems.forEach((item) => {
            if (item.category === previousName) item.category = cleanName;
          });
        });
        showToast(`Renamed "${existing.name}" to "${cleanName}".`, "success");
      },

      deleteIngredientCategory: (id) => {
        const existing = stateRef.current.ingredientCategories.find((category) => category.id === id);
        if (!existing) return;
        update((draft) => {
          draft.ingredientCategories = draft.ingredientCategories.filter((category) => category.id !== id);
          draft.stockItems.forEach((item) => {
            if (item.category === existing.name) item.category = "";
          });
        });
        showToast(`Deleted ingredient category "${existing.name}".`, "info");
      },

      createStation: (title, printTickets) => {
        const cleanTitle = title.trim();
        if (!cleanTitle) return;
        if (stateRef.current.stations.some((station) => station.title.toLowerCase() === cleanTitle.toLowerCase())) {
          showToast(`Station "${cleanTitle}" already exists.`, "info");
          return;
        }
        update((draft) => {
          draft.stations.push({ id: uid("station"), title: cleanTitle, printTickets });
        });
        showToast(`Added station "${cleanTitle}".`, "success");
      },

      updateStation: (id, title, printTickets) => {
        const cleanTitle = title.trim();
        const existing = stateRef.current.stations.find((station) => station.id === id);
        if (!cleanTitle || !existing) return;
        if (stateRef.current.stations.some((station) => station.id !== id && station.title.toLowerCase() === cleanTitle.toLowerCase())) {
          showToast(`Station "${cleanTitle}" already exists.`, "info");
          return;
        }
        update((draft) => {
          const station = draft.stations.find((entry) => entry.id === id);
          if (!station) return;
          const previousTitle = station.title;
          station.title = cleanTitle;
          station.printTickets = printTickets;
          draft.menuItems.forEach((item) => {
            if (item.station === previousTitle) item.station = cleanTitle;
          });
          draft.kdsTickets.forEach((ticket) => {
            if (ticket.station === previousTitle) ticket.station = cleanTitle;
          });
        });
        showToast(`Renamed "${existing.title}" to "${cleanTitle}".`, "success");
      },

      deleteStation: (id) => {
        const existing = stateRef.current.stations.find((station) => station.id === id);
        if (!existing) return;
        update((draft) => {
          draft.stations = draft.stations.filter((station) => station.id !== id);
          draft.menuItems.forEach((item) => {
            if (item.station === existing.title) item.station = "";
          });
          draft.kdsTickets = draft.kdsTickets.filter((ticket) => ticket.station !== existing.title);
        });
        showToast(`Deleted station "${existing.title}".`, "info");
      },

      createSupply: (stockId, qty, unitCost) => {
        const stock = stateRef.current.stockItems.find((item) => item.id === stockId);
        if (!stock || qty <= 0) return;
        update((draft) => {
          const draftStock = draft.stockItems.find((item) => item.id === stockId);
          if (!draftStock) return;
          changeStorageQty(draft, draftStock.id, draft.storageLocations[0] ?? "Storage 1", qty);
          draftStock.cost = weightedAverageCost(draftStock.stock, draftStock.cost, qty, unitCost);
          draftStock.stock += qty;
          addMovement(draft, {
            time: formatTime(),
            title: draftStock.title,
            reason: "Supply delivery",
            delta: qty,
            unit: draftStock.unit,
          });
          const cashDrawer = draft.accounts.find((entry) => entry.isCashDrawer);
          const sum = qty * unitCost;
          if (cashDrawer) cashDrawer.balance -= sum;
          draft.transactions.unshift({
            id: uid("tx"),
            date: formatTimestamp(),
            type: "expense",
            category: "Supplies",
            comment: `Supply: +${qty} ${draftStock.unit} ${draftStock.title}`,
            sum,
            account: accountDisplayName(cashDrawer, draft.settings.companyName),
          });
          draft.supplies.unshift({
            id: uid("supply"),
            number: draft.supplies.reduce((max, supply) => Math.max(max, supply.number), 0) + 1,
            date: formatTimestamp(),
            supplier: "Supplier",
            storage: "Storage 1",
            account: accountDisplayName(cashDrawer, draft.settings.companyName),
            comment: "",
            status: "Paid",
            sum,
            paymentDue: 0,
            lines: [{ stockId: draftStock.id, title: draftStock.title, quantity: qty, unit: draftStock.unit, cost: unitCost }],
          });
        });
        showToast(`Restocked ${stock.title} (+${qty} ${stock.unit})`, "success");
      },

      createSupplyDelivery: (input) => {
        const lines = input.lines.filter((line) => line.quantity > 0);
        if (!lines.length) return;
        update((draft) => {
          const total = lines.reduce((sum, line) => sum + line.quantity * line.cost, 0);
          const account = draft.accounts.find((entry) => entry.id === input.accountId);
          for (const line of lines) {
            const draftStock = draft.stockItems.find((item) => item.id === line.stockId);
            if (!draftStock) continue;
            changeStorageQty(draft, draftStock.id, input.storage || "Storage 1", line.quantity);
            draftStock.cost = weightedAverageCost(draftStock.stock, draftStock.cost, line.quantity, line.cost);
            draftStock.stock += line.quantity;
            addMovement(draft, {
              time: formatTime(),
              title: draftStock.title,
              reason: "Supply delivery",
              delta: line.quantity,
              unit: draftStock.unit,
            });
          }
          if (input.status === "Paid" && account) {
            account.balance -= total;
          }
          draft.supplies.unshift({
            id: uid("supply"),
            number: draft.supplies.reduce((max, supply) => Math.max(max, supply.number), 0) + 1,
            date: formatTimestamp(),
            supplier: input.supplier || "Supplier",
            storage: input.storage || "Storage 1",
            account: input.status === "Paid" ? accountDisplayName(account, draft.settings.companyName) : "",
            comment: input.comment,
            status: input.status,
            sum: total,
            paymentDue: input.status === "Unpaid" ? total : 0,
            lines,
          });
          if (input.status === "Paid") {
            draft.transactions.unshift({
              id: uid("tx"),
              date: formatTimestamp(),
              type: "expense",
              category: "Supplies",
              comment: `Supply #${draft.supplies[0].number}: ${lines.map((line) => line.title).join(", ")}`,
              sum: total,
              account: accountDisplayName(account, draft.settings.companyName),
            });
          }
        });
        showToast("Supply saved and inventory updated", "success");
      },

      createButchery: (input) => {
        const finals = input.finals.filter((line) => line.quantity > 0);
        if (!input.primary || input.primary.quantity <= 0 || !finals.length) return;
        update((draft) => {
          const primary = draft.stockItems.find((item) => item.id === input.primary.stockId);
          if (!primary || primary.stock < input.primary.quantity) {
            showToast("Not enough primary stock for this butchery", "info");
            return;
          }

          const primaryValue = input.primary.quantity * primary.cost;
          const finalTotalQty = finals.reduce((sum, line) => sum + line.quantity, 0);
          const allocatedUnitCost = finalTotalQty > 0 ? primaryValue / finalTotalQty : primary.cost;

          changeStorageQty(draft, primary.id, input.storage || "Storage 1", -input.primary.quantity);
          primary.stock = Math.max(0, primary.stock - input.primary.quantity);
          addMovement(draft, {
            time: formatTime(),
            title: primary.title,
            reason: "Butchery conversion",
            delta: -input.primary.quantity,
            unit: primary.unit,
          });

          for (const line of finals) {
            const target = draft.stockItems.find((item) => item.id === line.stockId);
            if (!target) continue;
            const previousValue = target.stock * target.cost;
            changeStorageQty(draft, target.id, input.storage || "Storage 1", line.quantity);
            target.stock += line.quantity;
            target.cost = target.stock > 0
              ? (previousValue + line.quantity * allocatedUnitCost) / target.stock
              : allocatedUnitCost;
            addMovement(draft, {
              time: formatTime(),
              title: target.title,
              reason: "Butchery conversion",
              delta: line.quantity,
              unit: target.unit,
            });
          }

          draft.butcheries.unshift({
            id: uid("butchery"),
            date: input.date || formatTimestamp(),
            storage: input.storage || "Storage 1",
            comment: input.comment,
            primary: input.primary,
            finals,
            sum: primaryValue,
          });
        });
        showToast("Butchery saved and stock converted", "success");
      },

      createTransfer: (input) => {
        const lines = input.lines.filter((line) => line.quantity > 0);
        if (!lines.length || input.fromStorage === input.toStorage) return;
        update((draft) => {
          const validLines: TransferLineItem[] = [];
          for (const line of lines) {
            const item = draft.stockItems.find((entry) => entry.id === line.stockId);
            if (!item) continue;
            item.storageQuantities = item.storageQuantities ?? {};
            if (!draft.storageLocations?.includes(input.fromStorage)) draft.storageLocations = [...(draft.storageLocations ?? []), input.fromStorage];
            if (!draft.storageLocations?.includes(input.toStorage)) draft.storageLocations = [...draft.storageLocations, input.toStorage];
            const sourceQty = item.storageQuantities[input.fromStorage] ?? (input.fromStorage === "Storage 1" ? item.stock : 0);
            if (sourceQty < line.quantity) continue;
            item.storageQuantities[input.fromStorage] = sourceQty - line.quantity;
            item.storageQuantities[input.toStorage] = (item.storageQuantities[input.toStorage] ?? 0) + line.quantity;
            validLines.push({ ...line, title: item.title, unit: item.unit, cost: item.cost });
            addMovement(draft, {
              time: formatTime(),
              title: item.title,
              reason: `Transfer: ${input.fromStorage} → ${input.toStorage}`,
              delta: line.quantity,
              unit: item.unit,
            });
          }
          if (!validLines.length) return;
          draft.transfers.unshift({
            id: uid("transfer"),
            date: input.date || formatTimestamp(),
            name: input.name || input.comment || "Transfer",
            sum: validLines.reduce((sum, line) => {
              const item = draft.stockItems.find((entry) => entry.id === line.stockId);
              return sum + line.quantity * (item?.cost ?? line.cost);
            }, 0),
            employee: input.employee,
            fromStorage: input.fromStorage,
            toStorage: input.toStorage,
            comment: input.comment,
            lines: validLines,
          });
        });
        showToast("Transfer saved and stock locations updated", "success");
      },

      createStockDeductionRecord: (input) => {
        const lines = input.lines.filter((line) => line.quantity > 0);
        if (!lines.length) return;
        update((draft) => {
          const validLines: StockDeductionLine[] = [];
          for (const line of lines) {
            const item = draft.stockItems.find((entry) => entry.id === line.stockId);
            if (!item || item.stock < line.quantity) continue;
            changeStorageQty(draft, item.id, input.storage || "Storage 1", -line.quantity);
            item.stock = Math.max(0, item.stock - line.quantity);
            const cost = item.cost;
            validLines.push({ ...line, title: item.title, unit: item.unit, cost });
            addMovement(draft, {
              time: formatTime(),
              title: item.title,
              reason: `Stock deduction: ${input.reason}`,
              delta: -line.quantity,
              unit: item.unit,
            });
          }
          if (!validLines.length) return;
          const sum = validLines.reduce((total, line) => total + line.quantity * line.cost, 0);
          draft.stockDeductions.unshift({
            id: uid("deduction"),
            date: input.date || formatTimestamp(),
            storage: input.storage || "Storage 1",
            products: validLines,
            sum,
            employee: input.employee,
            reason: input.reason,
          });
          draft.transactions.unshift({
            id: uid("tx-deduction"),
            date: formatTimestamp(),
            type: "expense",
            category: "Stock deductions",
            comment: `Stock deduction: ${validLines.map((line) => line.title).join(", ")}`,
            sum,
            account: "",
          });
        });
        showToast("Stock deduction saved and P&L updated", "success");
      },

      addWasteReason: (name) => {
        const cleanName = name.trim();
        if (!cleanName) return;
        update((draft) => {
          if (draft.wasteReasons.some((reason) => reason.name.toLowerCase() === cleanName.toLowerCase())) return;
          draft.wasteReasons.push({ id: uid("wr"), name: cleanName });
        });
        showToast(`Waste reason "${cleanName}" added`, "success");
      },

      createInventoryCheck: (input) => {
        update((draft) => {
          let totalValue = 0;
          for (const line of input.lines) {
            const item = draft.stockItems.find((entry) => entry.id === line.stockId);
            if (!item) continue;
            const discrepancy = inventoryDiscrepancy(line.actual, line.expected, item.cost);
            const discrepancyQty = discrepancy.qty;
            const discrepancyValue = discrepancy.value;
            changeStorageQty(draft, item.id, input.storage, discrepancyQty);
            item.stock = Math.max(0, item.stock + discrepancyQty);
            totalValue += discrepancyValue;
            if (discrepancyQty > 0) {
              addMovement(draft, {
                time: formatTime(),
                title: item.title,
                reason: "Inventory check surplus",
                delta: discrepancyQty,
                unit: item.unit,
              });
            } else if (discrepancyQty < 0) {
              addMovement(draft, {
                time: formatTime(),
                title: item.title,
                reason: "Inventory check shortage",
                delta: discrepancyQty,
                unit: item.unit,
              });
            }
            line.actual = Math.max(0, line.actual);
            line.discrepancyQty = discrepancyQty;
            line.discrepancyValue = discrepancyValue;
            line.cost = item.cost;
          }
          draft.inventoryChecks.unshift({
            id: uid("check"),
            storage: input.storage,
            startingDate: input.startingDate,
            completedDate: input.completedDate,
            type: input.type,
            totalValue,
            status: "Completed",
            lines: input.lines,
          });
        });
        showToast("Inventory check completed", "success");
      },

      saveSupplier: (id, input) => {
        const supplierId = id ?? uid("supplier");
        update((draft) => {
          const existing = draft.suppliers.find((supplier) => supplier.id === supplierId);
          if (existing) {
            Object.assign(existing, input);
            const oldName = stateRef.current.suppliers.find((supplier) => supplier.id === supplierId)?.name;
            if (oldName && oldName !== input.name) {
              draft.supplies.forEach((supply) => {
                if (supply.supplier === oldName) supply.supplier = input.name;
              });
            }
          } else {
            draft.suppliers.push({ id: supplierId, ...input });
          }
        });
        showToast(id ? "Supplier updated" : "Supplier created", "success");
        return supplierId;
      },

      deleteSupplier: (id) => {
        update((draft) => {
          draft.suppliers = draft.suppliers.filter((supplier) => supplier.id !== id);
        });
        showToast("Supplier deleted", "success");
      },

      saveStorageLocation: (id, input) => {
        const locationId = id ?? uid("storage");
        update((draft) => {
          const existing = draft.storageLocationRecords.find((location) => location.id === locationId);
          if (existing) {
            const oldTitle = existing.title;
            Object.assign(existing, input);
            if (oldTitle !== input.title) {
              draft.storageLocations = draft.storageLocations.map((title) => title === oldTitle ? input.title : title);
              draft.stockItems.forEach((item) => {
                if (!item.storageQuantities || item.storageQuantities[oldTitle] === undefined) return;
                item.storageQuantities[input.title] = (item.storageQuantities[input.title] ?? 0) + item.storageQuantities[oldTitle];
                delete item.storageQuantities[oldTitle];
              });
              draft.supplies.forEach((supply) => { if (supply.storage === oldTitle) supply.storage = input.title; });
              draft.butcheries.forEach((butchery) => { if (butchery.storage === oldTitle) butchery.storage = input.title; });
              draft.inventoryChecks.forEach((check) => { if (check.storage === oldTitle) check.storage = input.title; });
              draft.stockDeductions.forEach((deduction) => { if (deduction.storage === oldTitle) deduction.storage = input.title; });
              draft.transfers.forEach((transfer) => {
                if (transfer.fromStorage === oldTitle) transfer.fromStorage = input.title;
                if (transfer.toStorage === oldTitle) transfer.toStorage = input.title;
              });
            }
          } else {
            draft.storageLocationRecords.push({ id: locationId, ...input });
            draft.storageLocations.push(input.title);
          }
          draft.storageLocations = [...new Set(draft.storageLocations)];
        });
        showToast(id ? "Storage location updated" : "Storage location created", "success");
        return locationId;
      },

      deleteStorageLocation: (id) => {
        update((draft) => {
          const location = draft.storageLocationRecords.find((entry) => entry.id === id);
          if (!location || draft.storageLocationRecords.length <= 1) return;
          const replacement = draft.storageLocationRecords.find((entry) => entry.id !== id);
          if (!replacement) return;
          draft.storageLocationRecords = draft.storageLocationRecords.filter((entry) => entry.id !== id);
          draft.storageLocations = draft.storageLocations.filter((title) => title !== location.title);
          draft.stockItems.forEach((item) => {
            if (!item.storageQuantities) return;
            const quantity = item.storageQuantities[location.title] ?? 0;
            if (quantity > 0) item.storageQuantities[replacement.title] = (item.storageQuantities[replacement.title] ?? 0) + quantity;
            delete item.storageQuantities[location.title];
          });
          draft.supplies.forEach((supply) => { if (supply.storage === location.title) supply.storage = replacement.title; });
          draft.butcheries.forEach((butchery) => { if (butchery.storage === location.title) butchery.storage = replacement.title; });
          draft.inventoryChecks.forEach((check) => { if (check.storage === location.title) check.storage = replacement.title; });
          draft.stockDeductions.forEach((deduction) => { if (deduction.storage === location.title) deduction.storage = replacement.title; });
          draft.transfers.forEach((transfer) => {
            if (transfer.fromStorage === location.title) transfer.fromStorage = replacement.title;
            if (transfer.toStorage === location.title) transfer.toStorage = replacement.title;
          });
        });
        showToast("Storage location deleted", "success");
      },

      saveOrderingUnit: (id, input) => {
        const unitId = id ?? uid("ordering-unit");
        update((draft) => {
          const existing = draft.orderingUnits.find((unit) => unit.id === unitId);
          if (existing) Object.assign(existing, input);
          else draft.orderingUnits.push({ id: unitId, ...input });
        });
        showToast(id ? "Ordering unit updated" : "Ordering unit created", "success");
        return unitId;
      },

      deleteOrderingUnit: (id) => {
        update((draft) => {
          draft.orderingUnits = draft.orderingUnits.filter((unit) => unit.id !== id);
        });
        showToast("Ordering unit deleted", "success");
      },

      createStockDeduction: (stockId, qty, reason) => {
        const stock = stateRef.current.stockItems.find((item) => item.id === stockId);
        if (!stock || qty <= 0) return;
        update((draft) => {
          const draftStock = draft.stockItems.find((item) => item.id === stockId);
          if (!draftStock) return;
          changeStorageQty(draft, draftStock.id, draft.storageLocations[0] ?? "Storage 1", -qty);
          draftStock.stock = Math.max(0, draftStock.stock - qty);
          addMovement(draft, {
            time: formatTime(),
            title: draftStock.title,
            reason: reason || "Manual deduction",
            delta: -qty,
            unit: draftStock.unit,
          });
        });
        showToast(`Deducted ${qty} ${stock.unit} of ${stock.title}`, "success");
      },

      createFinanceTx: ({ type, category, comment, sum, accountId }) => {
        update((draft) => {
          const account = draft.accounts.find((entry) => entry.id === accountId) ?? draft.accounts[0];
          if (account) account.balance += type === "income" ? sum : -sum;
          draft.transactions.unshift({
            id: uid("tx"),
            date: formatTimestamp(),
            type,
            category,
            comment,
            sum,
            account: accountDisplayName(account, draft.settings.companyName),
          });
        });
        showToast("Transaction saved to Finances & Account balance updated.", "success");
      },

      createAccount: (name, type, balance) => {
        update((draft) => {
          draft.accounts.push({ id: uid("acc"), name, type, balance });
        });
        showToast(`Account "${name}" added!`, "success");
      },

      createFinanceCategory: (name, allowed, displayOnPos, includeInPnl) => {
        update((draft) => {
          draft.financeCategories.push({
            id: uid("fc"),
            name,
            allowed,
            displayOnPos,
            includeInPnl,
            hasPosSwitch: true,
          });
        });
        showToast(`Finance category "${name}" added!`, "success");
      },

      toggleFinanceCategoryFlag: (id, field) =>
        update((draft) => {
          const category = draft.financeCategories.find((entry) => entry.id === id);
          if (category) category[field] = !category[field];
        }),

      toggleFinanceCategoryExpand: (id) =>
        update((draft) => {
          const category = draft.financeCategories.find((entry) => entry.id === id);
          if (category) category.expanded = !category.expanded;
        }),

      deleteFinanceCategory: (id) => {
        update((draft) => {
          draft.financeCategories = draft.financeCategories.filter((entry) => entry.id !== id);
        });
        showToast("Category removed.", "info");
      },

      setCashFlowAccountFilter: (accountId) =>
        update((draft) => { draft.cashFlowAccountFilter = accountId; }),

      toggleCashFlowRow: (key) =>
        update((draft) => { draft.cashFlowExpanded[key] = !draft.cashFlowExpanded[key]; }),

      setPnlConnected: (connected) => {
        update((draft) => { draft.pnlConnected = connected; });
        showToast(
          connected ? `Connected live Profit and Loss report for ${stateRef.current.settings.companyName}!` : "Showing sample P&L preview.",
          connected ? "success" : "info",
        );
      },

      enablePayrollTracking: () => {
        update((draft) => { draft.settings.payrollTracking = true; });
        showToast("Staff time tracking & payroll calculation enabled!", "success");
      },

      saveLoyaltySettings: (settings) => {
        update((draft) => {
          draft.loyaltySettings = {
            ...settings,
            maximumPct: Math.max(0, Math.min(100, settings.maximumPct)),
            registrationBonus: Math.max(0, settings.registrationBonus),
            cashBackConditions: settings.cashBackConditions.map((condition) => ({
              ...condition,
              threshold: Math.max(0, condition.threshold),
            })),
            discountConditions: settings.discountConditions.map((condition) => ({
              ...condition,
              threshold: Math.max(0, condition.threshold),
            })),
          };
        });
        showToast("Loyalty program settings saved.", "success");
      },

      savePromotion: (promotion, id) => {
        const cleanTitle = promotion.title.trim();
        if (!cleanTitle || promotion.expirationDate < promotion.beginningDate) return;
        update((draft) => {
          const existing = id ? draft.promotions.find((entry) => entry.id === id) : undefined;
          if (existing) Object.assign(existing, { ...promotion, title: cleanTitle });
          else draft.promotions.push({ ...promotion, title: cleanTitle, id: uid("promo") });
        });
        showToast(`Promotion "${cleanTitle}" saved.`, "success");
      },

      deletePromotion: (id) => {
        const existing = stateRef.current.promotions.find((entry) => entry.id === id);
        if (!existing) return;
        update((draft) => {
          draft.promotions = draft.promotions.filter((entry) => entry.id !== id);
          draft.posOrders.forEach((order) => {
            if (order.promotionId === id) order.promotionId = "";
          });
        });
        showToast(`Promotion "${existing.title}" deleted.`, "info");
      },

      addExcludedCategory: (id) => {
        if (!stateRef.current.menuCategories.some((category) => category.id === id)) return;
        update((draft) => {
          if (!draft.excludedCategoryIds.includes(id)) draft.excludedCategoryIds.push(id);
        });
      },

      removeExcludedCategory: (id) => update((draft) => {
        draft.excludedCategoryIds = draft.excludedCategoryIds.filter((entry) => entry !== id);
      }),

      addExcludedProduct: (id) => {
        if (!stateRef.current.menuItems.some((item) => item.id === id)) return;
        update((draft) => {
          if (!draft.excludedProductIds.includes(id)) draft.excludedProductIds.push(id);
        });
      },

      removeExcludedProduct: (id) => update((draft) => {
        draft.excludedProductIds = draft.excludedProductIds.filter((entry) => entry !== id);
      }),

      createCustomerGroup: (input) => {
        const title = input.title.trim();
        if (!title) return;
        if (stateRef.current.customerGroups.some((group) => group.title.toLowerCase() === title.toLowerCase())) {
          showToast(`Customer group "${title}" already exists.`, "info");
          return;
        }
        update((draft) => {
          draft.customerGroups.push({ ...input, title, id: uid("cgrp") });
        });
        showToast(`Customer group "${title}" added!`, "success");
      },

      updateCustomerGroup: (id, input) => {
        const title = input.title.trim();
        const existing = stateRef.current.customerGroups.find((group) => group.id === id);
        if (!title || !existing) return;
        if (stateRef.current.customerGroups.some((group) => group.id !== id && group.title.toLowerCase() === title.toLowerCase())) {
          showToast(`Customer group "${title}" already exists.`, "info");
          return;
        }
        update((draft) => {
          const group = draft.customerGroups.find((entry) => entry.id === id);
          if (!group) return;
          const previousTitle = group.title;
          group.title = title;
          group.loyaltyProgram = input.loyaltyProgram;
          group.rate = Math.max(0, Math.min(100, input.rate));
          draft.customers.forEach((customer) => {
            if (customer.group === previousTitle) customer.group = title;
          });
          draft.posOrders.forEach((order) => {
            const customer = draft.customers.find((entry) => entry.id === order.customerId);
            if (customer) order.discountPct = customerDiscountRate(draft, customer);
          });
        });
        showToast(`Customer group "${title}" updated!`, "success");
      },

      deleteCustomerGroup: (id) => {
        const wasDeleted = stateRef.current.customerGroups.find((entry) => entry.id === id)?.deleted ?? false;
        update((draft) => {
          const group = draft.customerGroups.find((entry) => entry.id === id);
          if (!group) return;
          if (group.deleted) {
            draft.customerGroups = draft.customerGroups.filter((entry) => entry.id !== id);
            const fallbackGroup = draft.customerGroups.find((entry) => !entry.deleted);
            draft.customers.forEach((customer) => {
              if (customer.group === group.title) {
                customer.group = fallbackGroup?.title ?? "";
                customer.discountPct = 0;
              }
            });
          } else {
            group.deleted = true;
          }
          draft.posOrders.forEach((order) => {
            const customer = draft.customers.find((entry) => entry.id === order.customerId);
            if (customer) order.discountPct = customerDiscountRate(draft, customer);
          });
        });
        showToast(wasDeleted ? "Customer group deleted permanently." : "Customer group moved to Trash.", "info");
      },

      restoreCustomerGroup: (id) => {
        update((draft) => {
          const group = draft.customerGroups.find((entry) => entry.id === id);
          if (group) group.deleted = false;
          draft.posOrders.forEach((order) => {
            const customer = draft.customers.find((entry) => entry.id === order.customerId);
            if (customer) order.discountPct = customerDiscountRate(draft, customer);
          });
        });
        showToast("Customer group restored.", "success");
      },

      createCustomer: ({
        name,
        profileNum,
        phone = "",
        email = "",
        birthday = "",
        address = "",
        gender = "",
        comment = "",
        group = "",
        discountPct = 0,
      }) => {
        const newId = uid("cust");
        update((draft) => {
          const customer: Customer = {
            id: newId,
            name,
            profileNum: profileNum?.trim() || `C-${1000 + draft.customers.length + 1}`,
            phone,
            email,
            birthday,
            address: address || undefined,
            gender: gender || undefined,
            comment,
            group: group || draft.customerGroups.find((entry) => !entry.deleted)?.title || "New customers",
            discountPct,
            bonusBalance: stateRef.current.loyaltySettings.registrationBonus,
            overallSum: 0,
            cashSum: 0,
            cardSum: 0,
            receiptCount: 0,
          };
          draft.customers.push(customer);
        });
        showToast(`Customer "${name}" added!`, "success");
        return newId;
      },

      updateCustomer: (id, input) => {
        const name = input.name.trim();
        if (!name) return;
        update((draft) => {
          const customer = draft.customers.find((entry) => entry.id === id);
          if (!customer) return;
          customer.name = name;
          customer.profileNum = input.profileNum?.trim() || customer.profileNum;
          customer.phone = input.phone?.trim() ?? "";
          customer.email = input.email?.trim() ?? "";
          customer.birthday = input.birthday ?? "";
          customer.address = input.address?.trim() || undefined;
          customer.gender = input.gender || undefined;
          customer.comment = input.comment?.trim() ?? "";
          customer.group = input.group ?? "Standard";
          customer.discountPct = input.discountPct ?? 0;
        });
        showToast(`Customer "${name}" updated!`, "success");
      },

      createEmployee: ({ name, phone = "", login, email, position, role = "employee", status = "active", pin }) => {
        const cleanName = name.trim();
        const requiresPin = stateRef.current.positions.find((entry) => entry.title === position)?.posAccess !== false;
        if (!cleanName || (requiresPin && !/^\d{4}$/.test(pin))) {
          showToast("Enter an employee name and a valid 4-digit PIN.", "info");
          return;
        }
        if (pin && stateRef.current.employees.some((entry) => entry.pin === pin)) {
          showToast("That 4-digit PIN is already used by another employee.", "info");
          return;
        }
        const employeeId = uid("emp");
        update((draft) => {
          const initials = cleanName
            .split(" ")
            .map((word) => word[0])
            .join("")
            .slice(0, 2)
            .toUpperCase();
          const employee: Employee = {
            id: employeeId,
            name: cleanName,
            initials,
            phone,
            login: login?.trim() || `${cleanName.toLowerCase().replace(/\s+/g, ".")}@tanawa.ph`,
            email: email?.trim().toLowerCase() || undefined,
            pin,
            position,
            role,
            status,
            dotColor: role === "tenant_owner" ? "#D946EF" : "#1A73E8",
            lastLogin: "Just now",
            hourlyRate: 120,
          };
          draft.employees.push(employee);
        });
        const positionId = stateRef.current.positions.find((entry) => entry.title === position)?.id;
        persistEmployeeMembership({ id: employeeId, name: cleanName, phone, email, login, position, positionId, role, status, pin });
        showToast(`Employee "${cleanName}" added.`, "success");
      },

      updateEmployee: (id, input) => {
        const name = input.name.trim();
        const requiresPin = stateRef.current.positions.find((entry) => entry.title === input.position)?.posAccess !== false;
        if (!name || (requiresPin && !/^\d{4}$/.test(input.pin))) return;
        const existing = stateRef.current.employees.find((employee) => employee.id === id);
        if (!existing) return;
        if (input.pin && stateRef.current.employees.some((entry) => entry.id !== id && entry.pin === input.pin)) {
          showToast("That 4-digit PIN is already used by another employee.", "info");
          return;
        }
        update((draft) => {
          const employee = draft.employees.find((entry) => entry.id === id);
          if (!employee) return;
          employee.name = name;
          employee.initials = name.split(" ").map((word) => word[0]).join("").slice(0, 2).toUpperCase();
          employee.phone = input.phone?.trim() ?? "";
          employee.login = input.login?.trim() ?? "";
          employee.email = input.email?.trim().toLowerCase() || undefined;
          employee.pin = input.pin;
          employee.position = input.position;
          employee.role = input.role ?? employee.role ?? "employee";
          employee.status = input.status ?? employee.status ?? "active";
          employee.dotColor = employee.role === "tenant_owner" ? "#D946EF" : "#1A73E8";
          draft.userSessions.forEach((session) => {
            if (session.employeeId === id) session.user = name;
          });
        });
        const positionId = stateRef.current.positions.find((entry) => entry.title === input.position)?.id;
        persistEmployeeMembership({ id, name, phone: input.phone, email: input.email, login: input.login, position: input.position, positionId, role: input.role, status: input.status, pin: input.pin });
        showToast(`Employee "${name}" updated.`, "success");
      },

      resendEmployeeInvitation: (id) => {
        const invitation = stateRef.current.employeeInvitations.find((entry) => entry.id === id);
        if (invitation) showToast(`Invitation resent to ${invitation.email}.`, "success");
      },

      revokeEmployeeInvitation: (id) => {
        update((draft) => {
          draft.employeeInvitations = draft.employeeInvitations.filter((entry) => entry.id !== id);
        });
        showToast("Employee invitation revoked.", "info");
      },

      terminateUserSession: (id) => {
        update((draft) => {
          draft.userSessions = draft.userSessions.filter((session) => session.id !== id);
        });
        showToast("User session terminated.", "info");
      },

      createIntegrationToken: () => {
        const current = stateRef.current;
        const employee = current.employees.find((entry) => entry.id === current.currentStaffId) ?? current.employees[0];
        const token = `305637:${Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("")}`;
        const createdAt = new Date().toLocaleString("en-US", {
          month: "numeric",
          day: "2-digit",
          year: "2-digit",
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        });
        update((draft) => {
          draft.integrations.unshift({
            id: uid("integration"),
            employeeId: employee?.id ?? "",
            employeeName: employee?.name ?? "Unknown",
            application: "Personal integration",
            token,
            masked: false,
            createdAt,
            active: true,
          });
        });
        showToast("Personal integration token generated.", "success");
      },

      toggleIntegration: (id) => {
        const integration = stateRef.current.integrations.find((entry) => entry.id === id);
        if (!integration) return;
        const nextActive = !integration.active;
        update((draft) => {
          const entry = draft.integrations.find((item) => item.id === id);
          if (entry) entry.active = nextActive;
        });
        showToast(`${integration.application} ${nextActive ? "activated" : "deactivated"}.`, nextActive ? "success" : "info");
      },

      payPendingInvoice: () => {
        const invoice = stateRef.current.pendingInvoice;
        if (!invoice) return;
        const now = formatTimestamp();
        update((draft) => {
          draft.paidInvoices.unshift({
            id: uid("pinv"),
            number: invoice.number,
            created: invoice.created,
            paid: now,
            amount: invoice.amount,
          });
          draft.pendingInvoice = null;
          draft.subscriptionStatus = "Paid";
        });
        showToast(`Invoice #${invoice.number} paid — subscription activated.`, "success");
      },

      attachPaymentCard: (card) => {
        update((draft) => {
          draft.attachedCard = card;
        });
        showToast(`${card.brand} •••• ${card.last4} attached.`, "success");
      },

      saveBillingDetails: (details) => {
        update((draft) => {
          draft.billingDetails = { ...details };
        });
        showToast("Billing details saved.", "success");
      },

      setOrderSource: (tabId, source) => {
        update((draft) => {
          const order = draft.posOrders.find((entry) => entry.id === tabId);
          if (order) order.source = source;
        });
      },

      saveOrderSource: (id, input) => {
        const title = input.title.trim();
        if (!title) {
          showToast("Order source title is required.", "info");
          return;
        }
        if (stateRef.current.orderSources.some((source) => source.id !== id && source.title.toLowerCase() === title.toLowerCase())) {
          showToast(`Order source "${title}" already exists.`, "info");
          return;
        }
        update((draft) => {
          const existing = id ? draft.orderSources.find((source) => source.id === id) : undefined;
          if (existing) {
            existing.title = title;
            existing.displayOnPos = input.displayOnPos;
            existing.serviceFeePct = Math.max(0, input.serviceFeePct || 0);
          } else {
            draft.orderSources.push({
              id: uid("os"),
              title,
              displayOnPos: input.displayOnPos,
              serviceFeePct: Math.max(0, input.serviceFeePct || 0),
            });
          }
        });
        showToast(`Order source "${title}" saved.`, "success");
      },

      toggleOrderSourcePos: (id) => {
        const source = stateRef.current.orderSources.find((entry) => entry.id === id);
        if (!source) return;
        const next = !source.displayOnPos;
        update((draft) => {
          const entry = draft.orderSources.find((item) => item.id === id);
          if (entry) entry.displayOnPos = next;
        });
        showToast(`"${source.title}" ${next ? "will" : "will not"} display on the POS.`, "info");
      },

      savePaymentMethodConfig: (id, input) => {
        const title = input.title.trim();
        if (!title) {
          showToast("Method title is required.", "info");
          return;
        }
        if (stateRef.current.paymentMethods.some((method) => method.id !== id && method.title.toLowerCase() === title.toLowerCase())) {
          showToast(`Payment method "${title}" already exists.`, "info");
          return;
        }
        const serviceFeePct = input.serviceFeePct === null ? null : Math.max(0, input.serviceFeePct || 0);
        update((draft) => {
          const existing = id ? draft.paymentMethods.find((method) => method.id === id) : undefined;
          if (existing) {
            existing.title = title;
            existing.paymentType = input.paymentType;
            existing.serviceFeePct = serviceFeePct;
            existing.displayedOnPos = input.displayedOnPos;
          } else {
            draft.paymentMethods.push({
              id: uid("pm"),
              title,
              paymentType: input.paymentType,
              icon: input.paymentType === "Cash" ? "cash" : input.paymentType === "Cashless" ? "card" : "gift",
              serviceFeePct,
              displayedOnPos: input.displayedOnPos,
            });
          }
        });
        showToast(`Payment method "${title}" saved.`, "success");
      },

      togglePaymentMethodPos: (id) => {
        const method = stateRef.current.paymentMethods.find((entry) => entry.id === id);
        if (!method) return;
        const next = !method.displayedOnPos;
        update((draft) => {
          const entry = draft.paymentMethods.find((item) => item.id === id);
          if (entry) entry.displayedOnPos = next;
        });
        showToast(`"${method.title}" ${next ? "will" : "will not"} display on the POS.`, "info");
      },

      setOrderDelivery: (tabId, area) => {
        update((draft) => {
          const tab = draft.posOrders.find((item) => item.id === tabId);
          if (tab) tab.deliveryArea = area || undefined;
        });
      },

      saveDeliverySettings: (settings) => {
        update((draft) => {
          draft.deliverySettings = settings;
        });
        showToast("Delivery settings saved.", "success");
      },

      saveSecuritySettings: (settings) => {
        update((draft) => {
          draft.securitySettings = settings;
        });
        showToast("Security settings saved.", "success");
      },

      saveReceiptSettings: (settings) => {
        update((draft) => {
          draft.receiptSettings = settings;
        });
        showToast("Receipt settings saved.", "success");
      },

      verifyAdminPassword: (password) => {
        const expected = stateRef.current.securitySettings?.adminPassword ?? "";
        if (password === expected) return true;
        showToast("Incorrect admin password.", "info");
        return false;
      },

      savePosition: (id, input) => {
        const title = input.title.trim();
        const existing = id ? stateRef.current.positions.find((position) => position.id === id) : undefined;
        if (!title) return;
        if (existing?.systemRole) {
          showToast("The Owner system role cannot be edited.", "info");
          return;
        }
        if (stateRef.current.positions.some((position) => position.id !== id && position.title.toLowerCase() === title.toLowerCase())) {
          showToast(`Position "${title}" already exists.`, "info");
          return;
        }
        const cleanInput: PositionInput = {
          ...input,
          title,
          payroll: {
            perHour: Math.max(0, input.payroll.perHour),
            perShift: Math.max(0, input.payroll.perShift),
            perMonth: Math.max(0, input.payroll.perMonth),
            commissionRates: input.payroll.commissionRates.map((rate) => ({
              ...rate,
              percentage: Math.max(0, Math.min(100, rate.percentage)),
            })),
          },
        };
        const targetId = id ?? uid("role");
        update((draft) => {
          if (existing && id) {
            const position = draft.positions.find((entry) => entry.id === id);
            if (!position) return;
            const previousTitle = position.title;
            Object.assign(position, cleanInput);
            draft.employees.forEach((employee) => {
              if (employee.position === previousTitle) employee.position = title;
            });
          } else {
            draft.positions.push({ ...cleanInput, id: targetId, systemRole: false });
          }
        });
        persistPosition(id, cleanInput, targetId);
        showToast(`Position "${title}" saved.`, "success");
      },

      duplicatePosition: (id) => {
        const source = stateRef.current.positions.find((position) => position.id === id);
        if (!source || source.systemRole) return;
        const baseTitle = `${source.title} copy`;
        let title = baseTitle;
        let suffix = 2;
        while (stateRef.current.positions.some((position) => position.title.toLowerCase() === title.toLowerCase())) {
          title = `${baseTitle} ${suffix++}`;
        }
        update((draft) => {
          const current = draft.positions.find((position) => position.id === id);
          if (!current) return;
          draft.positions.push({
            ...structuredClone(current),
            id: uid("role"),
            title,
            systemRole: false,
            payroll: {
              ...structuredClone(current.payroll),
              commissionRates: current.payroll.commissionRates.map((rate) => ({ ...rate, id: uid("commission") })),
            },
          });
        });
        showToast(`Created "${title}".`, "success");
      },

      deletePosition: (id) => {
        const position = stateRef.current.positions.find((entry) => entry.id === id);
        if (!position || position.systemRole) return;
        update((draft) => {
          draft.positions = draft.positions.filter((entry) => entry.id !== id);
          const fallback = draft.positions.find((entry) => entry.title === "Manager") ?? draft.positions[0];
          draft.employees.forEach((employee) => {
            if (employee.position === position.title) employee.position = fallback?.title ?? "";
          });
        });
        showToast(`Position "${position.title}" deleted.`, "info");
      },

      saveRegister: (id, input) => {
        const title = input.title.trim();
        const location = input.location.trim();
        const password = input.password.trim();
        if (!title || !location || !password) {
          showToast("Location, password, and register name are required.", "info");
          return;
        }

        const existing = id ? stateRef.current.registers.find((register) => register.id === id) : undefined;
        if (id && !existing) {
          showToast("Register not found. Return to the register list and try again.", "info");
          return;
        }
        const availableLocations = stateRef.current.accessLocations;
        if (!existing && !availableLocations.includes(location)) {
          showToast("Choose a location from Access → Locations.", "info");
          return;
        }

        let login = existing?.login;
        if (!login) {
          const base = location.toLowerCase().replace(/[^a-z0-9]+/g, "") || "register";
          login = base;
          let suffix = 2;
          while (stateRef.current.registers.some((register) => register.login.toLowerCase() === login?.toLowerCase())) {
            login = `${base}${suffix}`;
            suffix += 1;
          }
        }

        update((draft) => {
          const register = id ? draft.registers.find((entry) => entry.id === id) : undefined;
          if (register) {
            register.location = location;
            register.password = password;
            register.title = title;
          } else {
            draft.registers.push({
              id: uid("register"),
              number: Math.max(0, ...draft.registers.map((entry) => entry.number)) + 1,
              title,
              type: "Standard",
              location,
              login: login ?? location,
              password,
            });
          }
        });
        showToast(`Register "${title}" saved.`, "success");
      },

      deleteRegister: (id) => {
        const register = stateRef.current.registers.find((entry) => entry.id === id);
        if (!register) return;
        update((draft) => {
          draft.registers = draft.registers.filter((entry) => entry.id !== id);
        });
        showToast(`Register "${register.title}" deleted.`, "info");
      },

      saveBusinessLocation: (id, input) => {
        const name = input.name.trim();
        const login = input.login.trim();
        if (!name || !login) {
          showToast("Business name and registers login are required.", "info");
          return "";
        }
        const locationId = id ?? uid("location");
        update((draft) => {
          const existing = draft.locations.find((entry) => entry.id === locationId);
          const previousName = existing?.name;
          const cleanInput = {
            ...input,
            name,
            address: input.address.trim(),
            login,
            storageLocations: [...new Set(input.storageLocations)],
          };
          if (existing) {
            Object.assign(existing, cleanInput);
          } else {
            draft.locations.push({
              ...cleanInput,
              id: locationId,
              number: Math.max(0, ...draft.locations.map((entry) => entry.number)) + 1,
            });
          }
          if (previousName && previousName !== name) {
            draft.registers.forEach((register) => {
              if (register.location === previousName) register.location = name;
            });
          }
          draft.accessLocations = [...new Set(draft.locations.map((entry) => entry.name))];
        });
        showToast(`Location "${name}" saved.`, "success");
        return locationId;
      },

      updateSettings: (patch) => {
        update((draft) => {
          draft.settings = { ...draft.settings, ...patch };
          if (patch.companyName) {
            draft.settings.address = `${patch.companyName.toLowerCase().replace(/\s+/g, "")}.tanawastore.pos`;
            draft.settings.subdomain = draft.settings.address;
          }
        });
        showToast("Company & POS settings saved!", "success");
      },

      submitGuestFeedback: (stars, comment) => {
        const feedback: GuestFeedback = { stars, comment, time: formatTime() };
        update((draft) => {
          draft.feedbackList.unshift(feedback);
          draft.activeModal = null;
        });
        showToast("QR rating posted to Reports -> Feedback!", "success");
      },

      runPostieAiImport: () => {
        update((draft) => {
          const aiLines = [
            { stockId: "stk-2", title: "Coffee", quantity: 2, unit: "kg", cost: 30 },
            { stockId: "stk-8", title: "Milk", quantity: 6, unit: "l", cost: 2 },
            { stockId: "stk-10", title: "Paper cup 250ml", quantity: 100, unit: "pcs", cost: 0.2 },
          ];
          for (const line of aiLines) {
            const item = draft.stockItems.find((entry) => entry.id === line.stockId);
            if (!item) continue;
            const previousValue = item.stock * item.cost;
            changeStorageQty(draft, item.id, draft.storageLocations[0] ?? "Storage 1", line.quantity);
            item.stock += line.quantity;
            item.cost = item.stock > 0 ? (previousValue + line.quantity * line.cost) / item.stock : line.cost;
            addMovement(draft, {
              time: formatTime(),
              title: item.title,
              reason: "Postie AI supply import",
              delta: line.quantity,
              unit: item.unit,
            });
          }
          const bank = draft.accounts[0];
          if (bank) bank.balance -= 92;
          draft.supplies.unshift({
            id: uid("supply-ai"),
            number: draft.supplies.reduce((max, supply) => Math.max(max, supply.number), 0) + 1,
            date: formatTimestamp(),
            supplier: "Supplier",
            storage: "Storage 1",
            account: accountDisplayName(bank, draft.settings.companyName),
            comment: "Imported by Postie AI",
            status: "Paid",
            sum: 92,
            paymentDue: 0,
            lines: aiLines,
          });
          draft.transactions.unshift({
            id: uid("tx-ai"),
            date: formatTimestamp(),
            type: "expense",
            category: "Supplies",
            comment: "Postie AI Import: Invoice #INV-2026-11",
            sum: 92,
            account: accountDisplayName(bank, draft.settings.companyName),
          });
          draft.activeModal = null;
        });
        showToast("Postie AI imported Invoice #INV-2026-11!", "success");
      },

      completeOnboarding: (profile, preset) => {
        update((draft) => {
          draft.onboardingCompleted = true;
          draft.tenantProfile = profile;
          draft.plan = "pro";
          draft.settings.companyName = profile.name;
          draft.settings.currencyLabel = profile.currency;
          draft.settings.timezone = profile.timezone;
          draft.settings.showFloorPlan = preset.showFloorPlan;
          if (preset.serviceCharge) draft.settings.serviceChargeFee = preset.serviceCharge;
          if (preset.useManufacturing !== undefined) draft.settings.useManufacturing = preset.useManufacturing;
          if (preset.enablePartialServing !== undefined) draft.settings.enablePartialServing = preset.enablePartialServing;
          if (preset.shiftEndTime) draft.settings.shiftEndTime = preset.shiftEndTime;
          if (preset.lowStockAlert) draft.settings.lowStockAlert = preset.lowStockAlert;
          if (preset.deliveryEnabled !== undefined) draft.deliverySettings.enabled = preset.deliveryEnabled;

          draft.stations = preset.stations.map((title) => ({
            id: uid("station"),
            title,
            printTickets: true,
          }));
          draft.menuCategories = preset.categories.map((name) => ({
            id: uid("mc"),
            name,
            emoji: "🍽️",
            sales: 0,
          }));
          if (preset.orderingUnits?.length) {
            draft.orderingUnits = preset.orderingUnits.map((unit) => ({
              id: uid("ou"),
              title: unit.title,
              unit: unit.unit,
              quantity: unit.quantity,
            }));
          }
          if (preset.orderSources?.length) {
            draft.orderSources = preset.orderSources.map((title) => ({
              id: uid("os"),
              title,
              displayOnPos: true,
              serviceFeePct: 0,
            }));
          }

          draft.locations = [{
            ...(draft.locations[0] ?? {
              id: "loc-1",
              number: 1,
              bankAccountId: "acc-bank",
              cashAccountId: "acc-cash",
              safeAccountId: "acc-safe",
              storageLocations: ["Storage 1"],
              workingStart: "10:00",
              workingEnd: "23:00",
              is24_7: false,
            }),
            name: profile.locationName || profile.name,
            address: profile.address,
            login: profile.registerLogin,
            storageLocations: draft.storageLocations.length ? draft.storageLocations : ["Storage 1"],
          }];
          draft.accessLocations = [profile.locationName || profile.name];
          draft.storageLocations = draft.storageLocations.length ? draft.storageLocations : ["Storage 1"];
          draft.storageLocationRecords = draft.storageLocationRecords.length
            ? draft.storageLocationRecords
            : [{ id: uid("sl"), title: "Storage 1", address: "", comment: "" }];

          const cashAccount = draft.accounts.find((account) => account.isCashDrawer);
          if (cashAccount) cashAccount.balance = Math.max(0, profile.openingFloat);
          else draft.accounts.push({ id: uid("acc"), name: "Cash drawer", isCashDrawer: true, type: "Cash", balance: Math.max(0, profile.openingFloat) });
          if (!draft.accounts.some((account) => account.id === "acc-bank")) {
            draft.accounts.push({ id: "acc-bank", name: "Bank account", type: "Bank account", balance: 0 });
          }
          if (!draft.accounts.some((account) => account.id === "acc-safe")) {
            draft.accounts.push({ id: "acc-safe", name: "Safe deposit", type: "Cash", balance: 0 });
          }

          const register = draft.registers[0];
          if (register) {
            register.title = profile.registerTitle || "Register 1";
            register.login = profile.registerLogin;
            register.location = profile.locationName || profile.name;
          }
          const owner = draft.employees[0];
          if (owner) {
            owner.name = profile.name;
            owner.position = "Owner";
            owner.pin = "0000";
          }
          draft.currentStaffId = draft.employees[0]?.id ?? draft.currentStaffId;
        });
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(tenantStorageKeys(tenantId).tenant, JSON.stringify(profile));
            document.cookie = `tanawa_onboarding=complete; path=/; max-age=31536000; SameSite=Lax`;
          } catch {
            // Storage can be unavailable in private mode.
          }
        }
        showToast(`${profile.name} is ready — welcome to TanAwa POS!`, "success");
      },

      flushOfflineQueue: async () => {
        if (typeof window === "undefined" || !stateRef.current.isOnline) return;
        if (readQueue(window.localStorage, tenantId).length === 0) return;
        update((draft) => { draft.syncing = true; });
        let syncedIds: string[] = [];
        const result = await flushQueue(window.localStorage, tenantId, async (mutations) => {
          const response = await fetch("/api/v1/receipts/sync", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ mutations }),
          });
          if (!response.ok) throw new Error(`Sync failed with ${response.status}`);
          const data = (await response.json()) as { accepted?: string[] };
          syncedIds = data.accepted ?? mutations.map((mutation) => mutation.clientMutationId);
          return { accepted: syncedIds };
        });
        update((draft) => {
          draft.syncing = false;
          draft.offlineQueued = result.remaining;
          if (!result.failed) {
            draft.lastSyncedAt = new Date().toISOString();
            draft.syncedMutationIds = Array.from(new Set([...draft.syncedMutationIds, ...syncedIds]));
          }
        });
      },
    };

    return actionsObject;
  }, [update, showToast, openModal, closeModal, setReceiptPreview, tenantId, storageKey]);

  const value = useMemo<PosStoreValue>(() => ({ state, actions }), [state, actions]);

  return (
    <PosStoreContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 flex-col gap-2">
        {state.toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg ${
              toast.kind === "success"
                ? "bg-[#1DB954]"
                : toast.kind === "blue"
                  ? "bg-[#1A73E8]"
                  : "bg-slate-900"
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </PosStoreContext.Provider>
  );
}

export function usePosStore(): PosStoreValue {
  const context = useContext(PosStoreContext);
  if (!context) {
    throw new Error("usePosStore must be used within <PosStoreProvider>");
  }
  return context;
}
