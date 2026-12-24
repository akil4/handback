import { redirect } from "next/navigation";

export default function ApprovalsRedirectPage() {
  redirect("/permits?myApprovals=true");
}
