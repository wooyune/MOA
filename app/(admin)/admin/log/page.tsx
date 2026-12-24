import AdminPage from "@/components/admin/AdminPage";
import LogView from "@/components/admin/LogView";

export default function Page() {
  return (
    <AdminPage href="/admin/log">
      <LogView />
    </AdminPage>
  );
}
