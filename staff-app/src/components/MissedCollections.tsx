import React, { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Alert } from "../lib/alerts";
import CalendarModal from "./CalendarModal";
import { rescheduleDateProblem } from "../../../src/utils/runPlanning";
import { supabase } from "../lib/supabase";
import { colors } from "../theme";
export default function MissedCollections({compact=false,onOpen}: {compact?:boolean;onOpen?:()=>void}) {
  const [loading,setLoading] = useState(true);
  const [calendarFor, setCalendarFor] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<any[]>([]),
    [dates, setDates] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const load = async () => {
    const r = await supabase.rpc("admin_missed_collections");
    setLoading(false);
    if (r.error) setError(r.error.message);
    else {
      setError("");
      setRows(r.data || []);
    }
  };
  useEffect(() => {
    void load();
    const sub = supabase
      .channel(`missed-collections-${Date.now()}-${Math.random()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "driver_run_stops" },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(sub);
    };
  }, []);
  if (compact) return <Pressable accessibilityRole="button" onPress={onOpen} style={{padding:14,borderWidth:1,borderColor:colors.border,borderRadius:8}}><Text style={{color:colors.primary,fontWeight:'800'}}>Reschedule missed collections{loading ? '…' : ` (${rows.length})`}</Text>{error ? <Text style={{color:colors.danger}}>{error}</Text> : null}</Pressable>;
  return (
    <View style={{ gap: 12, marginVertical: 16 }}>
      {error ? (
        <Text style={{ color: colors.danger }}>
          Missed collections unavailable: {error}
        </Text>
      ) : null}
      {rows.length ? (
        <Text style={{ fontWeight: "800", color: colors.danger }}>
          {rows.length} collection(s) need rescheduling
        </Text>
      ) : null}
      <Text style={{ color: colors.textMuted }}>Choose a new date, then add the shipment to a collection run on that date.</Text>
      <TextInput accessibilityLabel="Search missed collections" placeholder="Search reference, customer or route" value={query} onChangeText={setQuery} style={{padding:12,borderWidth:1,borderColor:colors.border,borderRadius:8}} />
      {!rows.length && !error && !loading ? <Text>No collections need rescheduling.</Text> : null}
      {rows.filter(r => JSON.stringify([r.customer_reference,r.tracking_number,r.sender,r.route_name]).toLowerCase().includes(query.toLowerCase())).map((r) => (
        <View
          key={r.stop_id}
          style={{
            padding: 16,
            borderWidth: 1,
            borderColor: colors.danger,
            borderRadius: 10,
            gap: 8,
          }}
        >
          <Text style={{ fontWeight: "700" }}>
            {r.customer_reference || r.tracking_number} ·{" "}
            {r.sender?.name ||
              `${r.sender?.firstName || ""} ${r.sender?.lastName || ""}`}
          </Text>
          <Text>
            {r.route_name} · {r.run_date} ·{" "}
            {r.failure_reason || "Not collected"}
            {r.failure_note ? ` — ${r.failure_note}` : ""}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose new collection date" disabled={busy} onPress={() => setCalendarFor(r.stop_id)} style={{padding:14,borderWidth:1,borderColor:colors.border,borderRadius:8}}>
            <Text>{dates[r.stop_id] || 'Choose a new collection date'}</Text>
          </Pressable>
          {dates[r.stop_id] && rescheduleDateProblem(dates[r.stop_id],r.run_date) ? <Text style={{color:colors.danger}}>{rescheduleDateProblem(dates[r.stop_id],r.run_date)}</Text> : null}
          <Pressable
            disabled={busy || !!rescheduleDateProblem(dates[r.stop_id], r.run_date)}
            style={{opacity: busy || rescheduleDateProblem(dates[r.stop_id],r.run_date) ? .45 : 1}}
            onPress={async () => {
              const problem = rescheduleDateProblem(dates[r.stop_id], r.run_date);
              if (problem) { Alert.alert("Choose a date",problem); return; }
              setBusy(true);
              try {
              const result = await supabase.rpc("admin_reschedule_collection", {
                p_stop_id: r.stop_id,
                p_date: dates[r.stop_id],
              });
              if (result.error)
                Alert.alert("Could not reschedule", result.error.message);
              else {
                Alert.alert(
                  "Collection rescheduled",
                  "Add the customer to a collection run for the new date.",
                );
                await load();
              }
              } catch (e: any) { Alert.alert("Could not reschedule",e?.message || "Try again."); } finally { setBusy(false); }
            }}
          >
            <Text style={{ fontWeight: "700", color: colors.primary }}>
              RESCHEDULE COLLECTION
            </Text>
          </Pressable>
        </View>
      ))}
      {calendarFor ? <CalendarModal key={calendarFor} visible initial={dates[calendarFor]} onClose={() => setCalendarFor(null)} onSelect={date => { setDates(current => ({...current,[calendarFor]:date})); setCalendarFor(null); }} /> : null}
    </View>
  );
}
