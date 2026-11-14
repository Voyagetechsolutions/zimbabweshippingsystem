import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
export default function SavedShipmentDetails({
  details,
  onSelect,
}: {
  details: any;
  onSelect: (details: any) => void;
}) {
  const [rows, setRows] = useState<any[]>([]),
    [label, setLabel] = useState(""),
    [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const db = supabase as any;
  const load = async () => {
    const r = await db
      .from("saved_shipment_details")
      .select("id,label,details")
      .order("created_at", { ascending: false });
    if (r.error)
      toast({
        title: "Saved details unavailable",
        description: r.error.message,
        variant: "destructive",
      });
    else setRows(r.data || []);
  };
  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="my-4 space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">Saved shipment details</h3>
      <p className="text-sm text-muted-foreground">
        Autofill sender, receiver, goods and payment details. Verify each step
        and choose a collection date.
      </p>
      <select
        aria-label="Load saved shipment details"
        className="w-full border rounded p-2"
        value=""
        onChange={(e) => {
          const row = rows.find((r) => r.id === e.target.value);
          if (row) onSelect(row.details);
        }}
      >
        <option value="">Choose saved shipment details</option>
        {rows.map((r) => (
          <option key={r.id} value={r.id}>
            {r.label}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <Input
          aria-label="Saved shipment name"
          placeholder="Name these details"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <Button
          disabled={busy || !label.trim()}
          type="button"
          onClick={async () => {
            setBusy(true);
            const r = await db
              .from("saved_shipment_details")
              .insert({ label: label.trim(), details });
            setBusy(false);
            if (r.error)
              toast({
                title: "Could not save",
                description: r.error.message,
                variant: "destructive",
              });
            else {
              setLabel("");
              await load();
              toast({ title: "Shipment details saved" });
            }
          }}
        >
          Save details
        </Button>
      </div>
    </section>
  );
}
