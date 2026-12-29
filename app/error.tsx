"use client";

import { ArrowLeft, RotateCcw, TriangleAlert } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

export default function ErrorPage({ retry }: { retry: () => void }) {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <section className="shell-state" aria-labelledby="route-error-title">
      <TriangleAlert className="shell-state-icon" size={24} aria-hidden />
      <div role="alert">
        <h1 id="route-error-title">This screen couldn’t load</h1>
        <p>Try opening it again or return to your board.</p>
      </div>
      <div className="shell-state-actions">
        <button className="button primary" type="button" onClick={retry}>
          <RotateCcw size={16} aria-hidden />Try again
        </button>
        <button className="button" type="button" onClick={() => {
          if (pathname === "/") retry();
          else router.replace("/");
        }}>
          <ArrowLeft size={16} aria-hidden />Back to Today
        </button>
      </div>
    </section>
  );
}
