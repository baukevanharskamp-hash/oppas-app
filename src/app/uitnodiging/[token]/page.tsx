"use client";
import { useParams } from "next/navigation";
import { Onboarding } from "@/components/Onboarding";

export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  return <Onboarding token={token} />;
}
