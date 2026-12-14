import TransferCollection from './TransferCollection';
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
      <Text style={{ color: colors.textMuted }}>Move an unfinished collection to a published date. Its group, period and draft driver run update together.</Text>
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
          <TransferCollection stopId={r.stop_id} onSaved={()=>void load()} />
        </View>
      ))}
      {calendarFor ? <CalendarModal key={calendarFor} visible initial={dates[calendarFor]} onClose={() => setCalendarFor(null)} onSelect={date => { setDates(current => ({...current,[calendarFor]:date})); setCalendarFor(null); }} /> : null}
    </View>
  );
}
