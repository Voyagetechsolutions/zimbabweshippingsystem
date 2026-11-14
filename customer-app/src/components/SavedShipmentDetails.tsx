import React, { useEffect, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { supabase } from "../lib/supabase";
import { Button, Field, SectionTitle } from "./ui";
import { useAppTheme } from "../context/ThemeContext";
export default function SavedShipmentDetails({
  details,
  onSelect,
}: {
  details: any;
  onSelect: (details: any) => void;
}) {
  const { palette } = useAppTheme();
  const [rows, setRows] = useState<any[]>([]),
    [label, setLabel] = useState(""),
    [busy, setBusy] = useState(false);
  const load = async () => {
    const r = await supabase
      .from("saved_shipment_details")
      .select("id,label,details")
      .order("created_at", { ascending: false });
    if (r.error)
      Alert.alert("Saved shipment details unavailable", r.error.message);
    else setRows(r.data || []);
  };
  useEffect(() => {
    void load();
  }, []);
  const save = async () => {
    if (!label.trim())
      return Alert.alert("Name these details", "For example: Home to family.");
    setBusy(true);
    const r = await supabase
      .from("saved_shipment_details")
      .insert({ label: label.trim(), details });
    setBusy(false);
    if (r.error) return Alert.alert("Could not save", r.error.message);
    setLabel("");
    await load();
  };
  return (
    <View style={{ gap: 10, marginVertical: 12 }}>
      <SectionTitle text="Saved shipment details" />
      <Text style={{ color: palette.textMuted }}>
        Load sender, receiver, goods and payment details, then verify every step
        and choose a collection date.
      </Text>
      {rows.map((r) => (
        <View key={r.id} style={{ flexDirection: "row", gap: 12 }}>
          <Pressable
            style={{
              flex: 1,
              padding: 12,
              borderWidth: 1,
              borderColor: palette.border,
              borderRadius: 8,
            }}
            onPress={() => onSelect(r.details)}
          >
            <Text style={{ color: palette.text }}>{r.label}</Text>
          </Pressable>
          <Pressable
            accessibilityLabel={`Delete ${r.label}`}
            onPress={() =>
              Alert.alert("Delete saved details?", r.label, [
                { text: "Cancel" },
                {
                  text: "Delete",
                  style: "destructive",
                  onPress: async () => {
                    const result = await supabase
                      .from("saved_shipment_details")
                      .delete()
                      .eq("id", r.id);
                    if (result.error)
                      Alert.alert("Could not delete", result.error.message);
                    else await load();
                  },
                },
              ])
            }
          >
            <Text style={{ color: palette.textMuted, padding: 12 }}>
              Delete
            </Text>
          </Pressable>
        </View>
      ))}
      <Field
        label="Name to save these shipment details"
        value={label}
        onChangeText={setLabel}
      />
      <Button title="SAVE SHIPMENT DETAILS" busy={busy} onPress={save} />
    </View>
  );
}
