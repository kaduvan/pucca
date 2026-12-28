export const dynamic = "force-dynamic";

const istFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function GET() {
  const timeIst = istFormatter.format(new Date()).replace(" ", "T") + "+05:30";
  return Response.json({ ok: true, timeIst });
}
