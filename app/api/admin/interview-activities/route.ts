import { BusinessError, businessRequest } from "@/lib/recruitment/http";
import {
  activity,
  createActivity,
  createFromSessions,
  deleteActivity,
  finaliseActivity,
  listActivities,
  notifyActivity,
  updateActivity,
} from "@/lib/interviews/activities";
import { publishedSessions } from "@/lib/notifications/service";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  return businessRequest(request, "admin", () => (id ? { activity: activity(id) } : { activities: listActivities() }));
}
export async function POST(request: Request) {
  return businessRequest(request, "admin", (user, body) => {
    switch (String(body.action)) {
      case "create": return createActivity(user, body);
      case "update": return updateActivity(user, body);
      case "delete": return deleteActivity(user, body);
      case "notify": return notifyActivity(user, body);
      case "finalise": return finaliseActivity(user, body);
      case "sessions": return publishedSessions();
      case "from-sessions": return createFromSessions(user, body);
      default: throw new BusinessError("未知操作。");
    }
  });
}
