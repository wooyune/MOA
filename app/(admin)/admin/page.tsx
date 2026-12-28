import AdminPage from "@/components/admin/AdminPage";
import Dashboard from "@/components/admin/Dashboard";

export default function Page() {
  return (
    <AdminPage href="/admin">
      <Dashboard />
    </AdminPage>
  );
}
