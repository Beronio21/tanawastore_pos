import { PlanGate } from "@/components/billing/PlanGate";
import { DeliverySettingsView } from "@/components/console/views/DeliverySettingsView";

export default function DeliverySettingsPage() {
  return (
    <PlanGate
      feature="delivery"
      requiredPlan="business"
      title="Delivery Management"
      description="Configure delivery zones, courier fees, and fiscal receipt rules on the Business plan (₱1,436/mo)."
    >
      <DeliverySettingsView />
    </PlanGate>
  );
}
