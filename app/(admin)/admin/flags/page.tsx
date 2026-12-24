import AdminPage from "@/components/admin/AdminPage";
import FlagsView from "@/components/admin/FlagsView";

export default function Page() {
  return (
    <AdminPage href="/admin/flags">
      <FlagsView />
    </AdminPage>
  );
}
