import StudentPortal from "@/components/student/portal";
import { requireStudent } from "@/lib/auth/authorization";
export default async function Page() {
  const user = await requireStudent();
  return <StudentPortal view="progress" name={user.name} />;
}
