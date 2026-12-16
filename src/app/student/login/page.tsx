import { redirect } from "next/navigation";
import { Suspense } from "react";
import { StudentLoginForm } from "@/components/student/StudentLoginForm";
import { getStudentAuthContext } from "@/lib/student-auth";

export const dynamic = "force-dynamic";

export default async function StudentLoginPage() {
  const ctx = await getStudentAuthContext();
  if (ctx) {
    redirect("/student/dashboard");
  }

  return (
    <Suspense fallback={<div className="min-h-screen bg-[#07090f]" />}>
      <StudentLoginForm />
    </Suspense>
  );
}
