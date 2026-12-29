import { ArrowLeft, Hourglass } from "lucide-react";
import Link from "next/link";

export default function Loading() {
  return (
    <section className="shell-state">
      <Hourglass className="shell-state-icon" size={24} aria-hidden />
      <p role="status">Loading your household…</p>
      <Link className="button" href="/"><ArrowLeft size={16} aria-hidden />Back to Today</Link>
    </section>
  );
}
