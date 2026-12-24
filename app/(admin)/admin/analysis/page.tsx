import AdminPage from "@/components/admin/AdminPage";
import Analysis from "@/components/admin/Analysis";

export default function Page() {
  return (
    <AdminPage href="/admin/analysis">
      <Analysis />
    </AdminPage>
  );
}
