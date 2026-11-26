import { redirect } from "next/navigation";
import { getStaff } from "@/lib/auth";
import Dashboard from "@/components/admin/Dashboard";

export default async function AdminPage() {
  const staff = await getStaff();
  if (!staff) redirect("/admin/login?inactive=1");
  return <Dashboard />;
}
