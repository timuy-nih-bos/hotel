import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const user = await getSession();
  const { page } = await searchParams;
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  if (page === "front/rooms") redirect("/rooms");
  if (page === "login") redirect("/login");
  redirect("/dashboard");
}
