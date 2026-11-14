import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { localDay, rescheduleDateProblem } from "@/utils/runPlanning";
export default function MissedCollections({compact=false,onOpen}: {compact?:boolean;onOpen?:()=>void}) {
  const [loading,setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const db = supabase as any,
    { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]),
    [dates, setDates] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const load = async () => {
    const r = await db.rpc("admin_missed_collections");
    setLoading(false);
    if (r.error) setError(r.error.message);
    else {
      setRows(r.data || []);
      setError("");
    }
  };
  useEffect(() => {
    void load();
    const channel = supabase
      .channel(`web-missed-collections-${Date.now()}-${Math.random()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "driver_run_stops" },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);
  if (compact) return <div><Button variant="outline" onClick={onOpen}>Reschedule missed collections{loading ? "…" : ` (${rows.length})`}</Button>{error ? <p role="alert">{error}</p> : null}</div>;
  return (
    <section className="space-y-3 my-4">
      {error && <p role="alert">Could not load missed collections: {error}</p>}
      {rows.length > 0 && (
        <h3 className="font-semibold text-red-700">
          {rows.length} collection(s) need rescheduling
        </h3>
      )}
      <Input aria-label="Search missed collections" placeholder="Search reference, customer or route" value={query} onChange={e => setQuery(e.target.value)} />
      {!rows.length && !error && !loading ? <p>No collections need rescheduling.</p> : null}
      {rows.filter(r => JSON.stringify([r.customer_reference,r.tracking_number,r.sender,r.route_name]).toLowerCase().includes(query.toLowerCase())).map((r) => (
        <div
          key={r.stop_id}
          className="border border-red-200 rounded-lg p-4 space-y-2"
        >
          <p className="font-semibold">
            {r.customer_reference || r.tracking_number} —{" "}
            {r.sender?.name ||
              `${r.sender?.firstName || ""} ${r.sender?.lastName || ""}`}
          </p>
          <p>
            {r.route_name} · {r.run_date} ·{" "}
            {r.failure_reason || "Not collected"}
          </p>
          {r.failure_note && <p>{r.failure_note}</p>}
          {dates[r.stop_id] && rescheduleDateProblem(dates[r.stop_id],r.run_date) ? <p role="alert" className="text-red-700">{rescheduleDateProblem(dates[r.stop_id],r.run_date)}</p> : null}
          <div className="flex gap-3">
            <Input
              type="date"
              aria-label="New collection date"
              min={localDay()}
              value={dates[r.stop_id] || ""}
              onChange={(e) =>
                setDates({ ...dates, [r.stop_id]: e.target.value })
              }
            />
            <Button
              disabled={busy || !!rescheduleDateProblem(dates[r.stop_id],r.run_date)}
              onClick={async () => {
                if (rescheduleDateProblem(dates[r.stop_id],r.run_date)) return;
                setBusy(true);
                try {
                const result = await db.rpc("admin_reschedule_collection", {
                  p_stop_id: r.stop_id,
                  p_date: dates[r.stop_id],
                });
                if (result.error)
                  toast({
                    title: "Could not reschedule",
                    description: result.error.message,
                    variant: "destructive",
                  });
                else {
                  toast({
                    title: "Collection rescheduled",
                    description:
                      "Add the customer to a collection run for the new date.",
                  });
                  await load();
                }
                } catch (e: any) { toast({title:"Could not reschedule", description:e.message,variant:"destructive"}); } finally { setBusy(false); }
              }}
            >
              Reschedule
            </Button>
          </div>
        </div>
      ))}
    </section>
  );
}
