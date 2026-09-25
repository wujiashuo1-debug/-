import AuthForm from "@/components/auth/auth-form";
import { currentUser } from "@/lib/auth/session";
import { redirect } from "next/navigation";
export default async function Page() {
  const user = await currentUser();
  if (user) redirect(user.role === "admin" ? "/admin" : "/student");
  return <AuthForm mode="register" />;
}
