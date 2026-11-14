import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
export default function CollectionDatesManager() {
  const db = supabase as any,
    { toast } = useToast();
  const [routes, setRoutes] = useState<any[]>([]),
    [dates, setDates] = useState<any[]>([]),
    [route, setRoute] = useState(""),
    [date, setDate] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const load = async () => {
    const [r, d] = await Promise.all([
      db
        .from("collection_schedules")
        .select("id,route,country")
        .is("deleted_at", null)
        .order("route"),
      db
        .from("route_collection_dates")
        .select(
          "id,schedule_id,pickup_on,published,collection_periods(name),collection_schedules(route,country)",
        )
        .is("deleted_at", null)
        .gte("pickup_on", new Date().toISOString().slice(0, 10))
        .order("pickup_on"),
    ]);
    if (r.error || d.error) setError(r.error?.message || d.error?.message);
    else {
      setRoutes(r.data || []);
      setDates(d.data || []);
      setError("");
    }
  };
  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="border rounded-xl p-5 space-y-3">
      <h2 className="text-lg font-semibold">Published collection dates</h2>
      <p className="text-sm text-muted-foreground">
        Add dates for September, October or any other period without replacing
        existing dates. Customers choose a date for their route and join that
        collection period.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <select
          aria-label="Collection route"
          className="rounded border p-2 flex-1"
          value={route}
          onChange={(e) => setRoute(e.target.value)}
        >
          <option value="">Choose a route</option>
          {routes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.route} — {r.country}
            </option>
          ))}
        </select>
        <Input
          className="w-auto"
          aria-label="Published collection date"
          type="date"
          min={new Date().toISOString().slice(0, 10)}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <Button
          disabled={busy || !route || !date}
          onClick={async () => {
            setBusy(true);
            const r = await db.rpc("admin_add_collection_date", {
              p_schedule_id: route,
              p_date: date,
            });
            setBusy(false);
            if (r.error)
              toast({
                title: "Could not publish date",
                description: r.error.message,
                variant: "destructive",
              });
            else {
              toast({ title: "Collection date published" });
              setDate("");
              await load();
            }
          }}
        >
          Publish additional date
        </Button>
      </div>
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              {["Route", "Date", "Collection period", "Published"].map((t) => (
                <th className="p-2 text-left" key={t}>
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dates
              .filter((d) => !route || d.schedule_id === route)
              .map((d) => (
                <tr key={d.id} className="border-t">
                  <td className="p-2">{d.collection_schedules?.route}</td>
                  <td>{d.pickup_on}</td>
                  <td>{d.collection_periods?.name}</td>
                  <td>{d.published ? "Yes" : "No"}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
