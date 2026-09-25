import { businessRequest } from "@/lib/recruitment/http";
import { submitTask } from "@/lib/recruitment/student";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return businessRequest(request, "student", (user, body) =>
    submitTask(user, id, body),
  );
}
