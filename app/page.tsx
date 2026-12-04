import { redirect } from "next/navigation";

// Intentional immediate redirect cannot produce an instant static shell.
export const instant = false;

export default function RootPage() {
  redirect("/campaigns");
}
