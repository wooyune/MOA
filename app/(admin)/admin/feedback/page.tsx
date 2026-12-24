import AdminPage from "@/components/admin/AdminPage";
import FeedbackAdmin from "@/components/admin/FeedbackAdmin";

export default function Page() {
  return (
    <AdminPage href="/admin/feedback">
      <FeedbackAdmin />
    </AdminPage>
  );
}
