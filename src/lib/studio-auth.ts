import { cookies, headers } from "next/headers";
import { isAuthorized } from "@/lib/auth";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

export async function isStudioAuthorized() {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  const { ADMIN_PASSWORD: password, ADMIN_USER: user } = process.env;
  return (await verifySession(cookieStore.get(SESSION_COOKIE)?.value, password, user)) ||
    isAuthorized(requestHeaders.get("authorization"), password, user);
}
