import AdminPage from "@/components/admin/AdminPage";
import NewsAdmin from "@/components/admin/NewsAdmin";

export default function Page() {
  return (
    <AdminPage href="/admin/news">
      <NewsAdmin />
    </AdminPage>
  );
}
