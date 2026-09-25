import "server-only";
import { redirect } from "next/navigation";
import { currentUser } from "./session";
export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}
export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/forbidden");
  return user;
}
export async function requireStudent() {
  const user = await requireUser();
  if (user.role !== "student") redirect("/admin");
  return user;
}
