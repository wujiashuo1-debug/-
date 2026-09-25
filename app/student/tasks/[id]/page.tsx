import StudentPortal from "@/components/student/portal";
import { requireStudent } from "@/lib/auth/authorization";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireStudent();
  const { id } = await params;
  return <StudentPortal view="task" id={id} name={user.name} />;
}
