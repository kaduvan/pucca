import { getNowIst } from "@/lib/time";

export const dynamic = "force-dynamic";
export const maxDuration = 5;

export function GET() {
  return Response.json({ ok: true, timeIst: getNowIst().replace(/\.\d{3}(?=\+05:30$)/, "") });
}
