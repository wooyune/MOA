import { Suspense } from "react";
import TermsAgree from "@/components/signup/TermsAgree";
import { termsSource } from "@/lib/terms-content";

// A-02 약관 동의 (약관이 바뀌면 재동의 화면)
export default function Page() {
  return (
    <Suspense fallback={null}>
      <TermsAgree terms={termsSource("terms")} privacy={termsSource("privacy")} />
    </Suspense>
  );
}
