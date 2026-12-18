import { blockDuringMaintenance } from "../_shared/maintenanceAccess.ts";

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  // Handle preflight CORS
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders, status: 204 });
  }
  const maintenance = await blockDuringMaintenance(req, corsHeaders);
  if (maintenance) return maintenance;


  try {
    // Initialize Supabase client
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") || "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || ""
    );
    
    console.log("Fetching collection schedules from database");
    
    // Get collection schedules
    const { data, error } = await supabaseClient
      .from('collection_schedules')
      .select('*')
      .order('updated_at', { ascending: false });
    
    if (error) {
      console.error("Error fetching collection schedules:", error);
      throw error;
    }
    
    console.log(`Retrieved ${data?.length || 0} collection schedules`);
    
    // Return the data with CORS headers
    return new Response(
      JSON.stringify({ data }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error) {
    console.error("Error fetching collection schedules:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      }
    );
  }
});
