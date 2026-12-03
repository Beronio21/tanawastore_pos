import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";

/** Poster-style quick Add Employee route: opens the 4-field form directly. */
export default function AddStaffPage() {
  return <ManagementModuleView section="access" slug="employees" addNew />;
}
