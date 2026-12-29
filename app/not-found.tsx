import { ArrowLeft, MapPin } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <section className="shell-state" aria-labelledby="not-found-title">
      <MapPin className="shell-state-icon" size={24} aria-hidden />
      <div>
        <h1 id="not-found-title">This page couldn’t be found</h1>
        <p>Your household board is on Today.</p>
      </div>
      <Link className="button primary" href="/"><ArrowLeft size={16} aria-hidden />Back to Today</Link>
    </section>
  );
}
