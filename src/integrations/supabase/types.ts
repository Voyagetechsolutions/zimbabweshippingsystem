export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "12.2.3 (519615d)"
  }
  public: {
    Tables: {
      account_deletion_requests: {
        Row: {
          apple_token_revoked_at: string | null
          created_at: string
          email: string
          id: string
          notes: string | null
          processed_at: string | null
          processed_by: string | null
          requested_at: string
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          apple_token_revoked_at?: string | null
          created_at?: string
          email: string
          id?: string
          notes?: string | null
          processed_at?: string | null
          processed_by?: string | null
          requested_at?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          apple_token_revoked_at?: string | null
          created_at?: string
          email?: string
          id?: string
          notes?: string | null
          processed_at?: string | null
          processed_by?: string | null
          requested_at?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      addresses: {
        Row: {
          address_name: string
          city: string
          country: string
          created_at: string
          id: string
          is_default: boolean | null
          phone_number: string | null
          postal_code: string | null
          recipient_name: string
          state: string | null
          street_address: string
          updated_at: string
          user_id: string
        }
        Insert: {
          address_name: string
          city: string
          country: string
          created_at?: string
          id?: string
          is_default?: boolean | null
          phone_number?: string | null
          postal_code?: string | null
          recipient_name: string
          state?: string | null
          street_address: string
          updated_at?: string
          user_id: string
        }
        Update: {
          address_name?: string
          city?: string
          country?: string
          created_at?: string
          id?: string
          is_default?: boolean | null
          phone_number?: string | null
          postal_code?: string | null
          recipient_name?: string
          state?: string | null
          street_address?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_usage_events: {
        Row: {
          created_at: string
          id: number
          identity: string
          scope: string
        }
        Insert: {
          created_at?: string
          id?: never
          identity: string
          scope?: string
        }
        Update: {
          created_at?: string
          id?: never
          identity?: string
          scope?: string
        }
        Relationships: []
      }
      app_configuration: {
        Row: {
          active: boolean
          audience: string
          description: string | null
          key: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          active?: boolean
          audience?: string
          description?: string | null
          key: string
          updated_at?: string
          updated_by?: string | null
          value: Json
        }
        Update: {
          active?: boolean
          audience?: string
          description?: string | null
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: []
      }
      apple_auth_tokens: {
        Row: {
          apple_sub: string | null
          created_at: string
          refresh_token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          apple_sub?: string | null
          created_at?: string
          refresh_token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          apple_sub?: string | null
          created_at?: string
          refresh_token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string | null
          details: Json | null
          entity_id: string | null
          entity_type: string
          id: string
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string | null
          details?: Json | null
          entity_id?: string | null
          entity_type: string
          id?: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string | null
          details?: Json | null
          entity_id?: string | null
          entity_type?: string
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      bot_messages: {
        Row: {
          description: string | null
          id: string
          key: string
          label: string
          message: string
          updated_at: string | null
        }
        Insert: {
          description?: string | null
          id?: string
          key: string
          label: string
          message: string
          updated_at?: string | null
        }
        Update: {
          description?: string | null
          id?: string
          key?: string
          label?: string
          message?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      bot_sessions: {
        Row: {
          bot_source: string
          phone_number: string
          session_data: Json
          updated_at: string
        }
        Insert: {
          bot_source: string
          phone_number: string
          session_data: Json
          updated_at?: string
        }
        Update: {
          bot_source?: string
          phone_number?: string
          session_data?: Json
          updated_at?: string
        }
        Relationships: []
      }
      bot_settings: {
        Row: {
          description: string | null
          id: string
          key: string
          label: string | null
          updated_at: string | null
          value: number
        }
        Insert: {
          description?: string | null
          id?: string
          key: string
          label?: string | null
          updated_at?: string | null
          value: number
        }
        Update: {
          description?: string | null
          id?: string
          key?: string
          label?: string | null
          updated_at?: string | null
          value?: number
        }
        Relationships: []
      }
      catalogue_items: {
        Row: {
          active: boolean
          category: string
          description: string | null
          id: string
          label: string
          note: string | null
          price_ie: number | null
          price_uk: number | null
          sort_order: number
        }
        Insert: {
          active?: boolean
          category?: string
          description?: string | null
          id: string
          label: string
          note?: string | null
          price_ie?: number | null
          price_uk?: number | null
          sort_order?: number
        }
        Update: {
          active?: boolean
          category?: string
          description?: string | null
          id?: string
          label?: string
          note?: string | null
          price_ie?: number | null
          price_uk?: number | null
          sort_order?: number
        }
        Relationships: []
      }
      collection_days: {
        Row: {
          active: boolean
          cutoff_time: string | null
          id: string
          region_id: string
          weekday: number
        }
        Insert: {
          active?: boolean
          cutoff_time?: string | null
          id?: string
          region_id: string
          weekday: number
        }
        Update: {
          active?: boolean
          cutoff_time?: string | null
          id?: string
          region_id?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "collection_days_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "service_regions"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_periods: {
        Row: {
          created_at: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          month: string
          name: string
          status: string | null
          updated_at: string | null
          year: number
        }
        Insert: {
          created_at?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          month: string
          name: string
          status?: string | null
          updated_at?: string | null
          year: number
        }
        Update: {
          created_at?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          month?: string
          name?: string
          status?: string | null
          updated_at?: string | null
          year?: number
        }
        Relationships: []
      }
      collection_runs: {
        Row: {
          collection_date: string | null
          country: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          driver_run_id: string | null
          id: string
          notes: string | null
          route: string
          schedule_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          collection_date?: string | null
          country?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          driver_run_id?: string | null
          id?: string
          notes?: string | null
          route: string
          schedule_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          collection_date?: string | null
          country?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          driver_run_id?: string | null
          id?: string
          notes?: string | null
          route?: string
          schedule_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_runs_driver_run_id_fkey"
            columns: ["driver_run_id"]
            isOneToOne: false
            referencedRelation: "driver_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_runs_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "collection_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_schedules: {
        Row: {
          approved: boolean
          approved_at: string | null
          approved_by: string | null
          areas: string[]
          collection_period_id: string | null
          country: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          generated_at: string | null
          generated_from_id: string | null
          id: string
          pickup_date: string
          pickup_on: string | null
          route: string
          schedule_name: string | null
          updated_at: string
        }
        Insert: {
          approved?: boolean
          approved_at?: string | null
          approved_by?: string | null
          areas?: string[]
          collection_period_id?: string | null
          country?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          generated_at?: string | null
          generated_from_id?: string | null
          id?: string
          pickup_date: string
          pickup_on?: string | null
          route: string
          schedule_name?: string | null
          updated_at?: string
        }
        Update: {
          approved?: boolean
          approved_at?: string | null
          approved_by?: string | null
          areas?: string[]
          collection_period_id?: string | null
          country?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          generated_at?: string | null
          generated_from_id?: string | null
          id?: string
          pickup_date?: string
          pickup_on?: string | null
          route?: string
          schedule_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_schedules_collection_period_id_fkey"
            columns: ["collection_period_id"]
            isOneToOne: false
            referencedRelation: "collection_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_slots: {
        Row: {
          change_reason: string | null
          collection_date: string | null
          created_at: string
          customer_accepted_at: string | null
          customer_informed_at: string | null
          customer_informed_by: string | null
          customer_informed_note: string | null
          customer_informed_via: string | null
          dispatch_end: string | null
          dispatch_set_at: string | null
          dispatch_set_by: string | null
          dispatch_start: string | null
          id: string
          reminder_sent_at: string | null
          requested_at: string | null
          requested_end: string | null
          requested_flexible: boolean
          requested_start: string | null
          route: string | null
          shipment_id: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          change_reason?: string | null
          collection_date?: string | null
          created_at?: string
          customer_accepted_at?: string | null
          customer_informed_at?: string | null
          customer_informed_by?: string | null
          customer_informed_note?: string | null
          customer_informed_via?: string | null
          dispatch_end?: string | null
          dispatch_set_at?: string | null
          dispatch_set_by?: string | null
          dispatch_start?: string | null
          id?: string
          reminder_sent_at?: string | null
          requested_at?: string | null
          requested_end?: string | null
          requested_flexible?: boolean
          requested_start?: string | null
          route?: string | null
          shipment_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          change_reason?: string | null
          collection_date?: string | null
          created_at?: string
          customer_accepted_at?: string | null
          customer_informed_at?: string | null
          customer_informed_by?: string | null
          customer_informed_note?: string | null
          customer_informed_via?: string | null
          dispatch_end?: string | null
          dispatch_set_at?: string | null
          dispatch_set_by?: string | null
          dispatch_start?: string | null
          id?: string
          reminder_sent_at?: string | null
          requested_at?: string | null
          requested_end?: string | null
          requested_flexible?: boolean
          requested_start?: string | null
          route?: string | null
          shipment_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "collection_slots_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: true
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "collection_slots_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: true
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_quotes: {
        Row: {
          admin_notes: string | null
          booked_shipment_id: string | null
          category: string | null
          created_at: string
          currency: string
          customer_id: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string
          email: string | null
          id: string
          image_urls: string[]
          name: string | null
          payment_status: string | null
          phone_number: string
          quote_items: Json
          quoted_amount: number | null
          quoted_at: string | null
          quoted_by: string | null
          recipient_details: Json | null
          request_type: string
          sender_details: Json | null
          shipment_id: string | null
          specific_item: string | null
          status: string
          updated_at: string
          user_id: string | null
          valid_until: string | null
        }
        Insert: {
          admin_notes?: string | null
          booked_shipment_id?: string | null
          category?: string | null
          created_at?: string
          currency?: string
          customer_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description: string
          email?: string | null
          id?: string
          image_urls?: string[]
          name?: string | null
          payment_status?: string | null
          phone_number: string
          quote_items?: Json
          quoted_amount?: number | null
          quoted_at?: string | null
          quoted_by?: string | null
          recipient_details?: Json | null
          request_type?: string
          sender_details?: Json | null
          shipment_id?: string | null
          specific_item?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
          valid_until?: string | null
        }
        Update: {
          admin_notes?: string | null
          booked_shipment_id?: string | null
          category?: string | null
          created_at?: string
          currency?: string
          customer_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string
          email?: string | null
          id?: string
          image_urls?: string[]
          name?: string | null
          payment_status?: string | null
          phone_number?: string
          quote_items?: Json
          quoted_amount?: number | null
          quoted_at?: string | null
          quoted_by?: string | null
          recipient_details?: Json | null
          request_type?: string
          sender_details?: Json | null
          shipment_id?: string | null
          specific_item?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "custom_quote_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "custom_quote_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_quotes_booked_shipment_id_fkey"
            columns: ["booked_shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "custom_quotes_booked_shipment_id_fkey"
            columns: ["booked_shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_quotes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_quotes_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "custom_quotes_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_addresses: {
        Row: {
          address_line1: string
          address_line2: string | null
          address_type: string
          city: string
          country: string
          created_at: string
          delivery_instructions: string | null
          id: string
          is_default: boolean
          postal_code: string | null
          province: string | null
          recipient_name: string
          recipient_phone: string
          updated_at: string
          user_id: string
        }
        Insert: {
          address_line1: string
          address_line2?: string | null
          address_type?: string
          city: string
          country?: string
          created_at?: string
          delivery_instructions?: string | null
          id?: string
          is_default?: boolean
          postal_code?: string | null
          province?: string | null
          recipient_name: string
          recipient_phone: string
          updated_at?: string
          user_id: string
        }
        Update: {
          address_line1?: string
          address_line2?: string | null
          address_type?: string
          city?: string
          country?: string
          created_at?: string
          delivery_instructions?: string | null
          id?: string
          is_default?: boolean
          postal_code?: string | null
          province?: string | null
          recipient_name?: string
          recipient_phone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      customer_feedback: {
        Row: {
          comments: string | null
          created_at: string
          driver_id: string | null
          driver_rating: number | null
          goods_condition: string | null
          goods_rating: number | null
          id: string
          needs_attention: boolean
          service_rating: number
          shipment_id: string | null
          user_id: string
        }
        Insert: {
          comments?: string | null
          created_at?: string
          driver_id?: string | null
          driver_rating?: number | null
          goods_condition?: string | null
          goods_rating?: number | null
          id?: string
          needs_attention?: boolean
          service_rating: number
          shipment_id?: string | null
          user_id: string
        }
        Update: {
          comments?: string | null
          created_at?: string
          driver_id?: string | null
          driver_rating?: number | null
          goods_condition?: string | null
          goods_rating?: number | null
          id?: string
          needs_attention?: boolean
          service_rating?: number
          shipment_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_feedback_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "customer_feedback_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_finance_accounts: {
        Row: {
          account_status: string
          billing_address: Json | null
          created_at: string
          credit_limit: number | null
          customer_id: string
          finance_notes: string | null
          id: string
          preferred_currency_code: string | null
          updated_at: string
        }
        Insert: {
          account_status?: string
          billing_address?: Json | null
          created_at?: string
          credit_limit?: number | null
          customer_id: string
          finance_notes?: string | null
          id?: string
          preferred_currency_code?: string | null
          updated_at?: string
        }
        Update: {
          account_status?: string
          billing_address?: Json | null
          created_at?: string
          credit_limit?: number | null
          customer_id?: string
          finance_notes?: string | null
          id?: string
          preferred_currency_code?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_finance_accounts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_finance_accounts_preferred_currency_code_fkey"
            columns: ["preferred_currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      customer_reference_counters: {
        Row: {
          counter: number
          period: string
        }
        Insert: {
          counter?: number
          period: string
        }
        Update: {
          counter?: number
          period?: string
        }
        Relationships: []
      }
      customer_requests: {
        Row: {
          conversation_id: string | null
          created_at: string
          customer_name: string | null
          customer_reference: string | null
          handled_at: string | null
          handled_by: string | null
          id: string
          message: string | null
          request_type: string
          shipment_id: string | null
          source: string
          status: string
          unread: boolean
          updated_at: string
          whatsapp_number: string
        }
        Insert: {
          conversation_id?: string | null
          created_at?: string
          customer_name?: string | null
          customer_reference?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          message?: string | null
          request_type: string
          shipment_id?: string | null
          source?: string
          status?: string
          unread?: boolean
          updated_at?: string
          whatsapp_number: string
        }
        Update: {
          conversation_id?: string | null
          created_at?: string
          customer_name?: string | null
          customer_reference?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          message?: string | null
          request_type?: string
          shipment_id?: string | null
          source?: string
          status?: string
          unread?: boolean
          updated_at?: string
          whatsapp_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_requests_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "customer_requests_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_tracking_tokens: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          revoked_at: string | null
          shipment_id: string
          show_live_map: boolean
          token_hash: string
        }
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          revoked_at?: string | null
          shipment_id: string
          show_live_map?: boolean
          token_hash: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          revoked_at?: string | null
          shipment_id?: string
          show_live_map?: boolean
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_tracking_tokens_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "customer_tracking_tokens_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          country: string | null
          created_at: string
          customer_code: string
          deleted_at: string | null
          deleted_by: string | null
          email: string | null
          email_key: string | null
          full_name: string | null
          id: string
          notes: string | null
          phone: string | null
          phone_key: string | null
          pickup_address: string | null
          pickup_city: string | null
          pickup_postcode: string | null
          profile_id: string | null
          updated_at: string
        }
        Insert: {
          country?: string | null
          created_at?: string
          customer_code: string
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string | null
          email_key?: string | null
          full_name?: string | null
          id?: string
          notes?: string | null
          phone?: string | null
          phone_key?: string | null
          pickup_address?: string | null
          pickup_city?: string | null
          pickup_postcode?: string | null
          profile_id?: string | null
          updated_at?: string
        }
        Update: {
          country?: string | null
          created_at?: string
          customer_code?: string
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string | null
          email_key?: string | null
          full_name?: string | null
          id?: string
          notes?: string | null
          phone?: string | null
          phone_key?: string | null
          pickup_address?: string | null
          pickup_city?: string | null
          pickup_postcode?: string | null
          profile_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_depots: {
        Row: {
          active: boolean
          address_line1: string
          address_line2: string | null
          city: string
          country: string
          created_at: string
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          notes: string | null
          opening_hours: string | null
          phone: string | null
          province: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          address_line1: string
          address_line2?: string | null
          city: string
          country?: string
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          name: string
          notes?: string | null
          opening_hours?: string | null
          phone?: string | null
          province?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          address_line1?: string
          address_line2?: string | null
          city?: string
          country?: string
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          notes?: string | null
          opening_hours?: string | null
          phone?: string | null
          province?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      delivery_events: {
        Row: {
          delivery_id: string
          id: string
          location: string | null
          notes: string | null
          status: string
          timestamp: string | null
        }
        Insert: {
          delivery_id: string
          id?: string
          location?: string | null
          notes?: string | null
          status: string
          timestamp?: string | null
        }
        Update: {
          delivery_id?: string
          id?: string
          location?: string | null
          notes?: string | null
          status?: string
          timestamp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_events_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "delivery_events_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_issues: {
        Row: {
          created_at: string | null
          delivery_id: string | null
          description: string
          id: string
          issue_type: string
          resolution_notes: string | null
          resolved_at: string | null
          status: string | null
          tracking_number: string
        }
        Insert: {
          created_at?: string | null
          delivery_id?: string | null
          description: string
          id?: string
          issue_type: string
          resolution_notes?: string | null
          resolved_at?: string | null
          status?: string | null
          tracking_number: string
        }
        Update: {
          created_at?: string | null
          delivery_id?: string | null
          description?: string
          id?: string
          issue_type?: string
          resolution_notes?: string | null
          resolved_at?: string | null
          status?: string | null
          tracking_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_issues_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "delivery_issues_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_load_items: {
        Row: {
          created_at: string
          discrepancy_note: string | null
          driver_id: string
          entered_reference: string
          entered_seal_code: string | null
          id: string
          load_date: string
          photo_path: string | null
          recorded_seal_codes: string[]
          run_id: string
          seal_status: string
          shipment_id: string
          stop_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          discrepancy_note?: string | null
          driver_id: string
          entered_reference: string
          entered_seal_code?: string | null
          id?: string
          load_date?: string
          photo_path?: string | null
          recorded_seal_codes?: string[]
          run_id: string
          seal_status?: string
          shipment_id: string
          stop_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          discrepancy_note?: string | null
          driver_id?: string
          entered_reference?: string
          entered_seal_code?: string | null
          id?: string
          load_date?: string
          photo_path?: string | null
          recorded_seal_codes?: string[]
          run_id?: string
          seal_status?: string
          shipment_id?: string
          stop_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_load_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "driver_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_load_items_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "delivery_load_items_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_load_items_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: true
            referencedRelation: "driver_run_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_note_record_revisions: {
        Row: {
          action: string
          changed_at: string
          changed_by: string | null
          id: string
          reason: string
          record_id: string
          revision: number
          snapshot: Json
        }
        Insert: {
          action: string
          changed_at?: string
          changed_by?: string | null
          id?: string
          reason: string
          record_id: string
          revision: number
          snapshot: Json
        }
        Update: {
          action?: string
          changed_at?: string
          changed_by?: string | null
          id?: string
          reason?: string
          record_id?: string
          revision?: number
          snapshot?: Json
        }
        Relationships: [
          {
            foreignKeyName: "delivery_note_record_revisions_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "delivery_note_records"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_note_records: {
        Row: {
          amended_at: string | null
          amended_by: string | null
          balance_due: number | null
          confirmed_by: string | null
          created_at: string
          delivery_mode: string
          id: string
          invoice_number: string
          item_fingerprint: string | null
          items: Json
          last_change_reason: string | null
          load_suffix: string | null
          note_date: string | null
          paid: boolean
          pdf_filename: string | null
          recipient_address: string | null
          recipient_city: string | null
          recipient_name: string | null
          recipient_phone: string | null
          reference: string
          review_flags: Json
          revision: number
          shipment_id: string | null
          shipper_address: string | null
          shipper_name: string | null
          shipper_phone: string | null
          source_extraction: Json | null
          unpaid_hold: boolean
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amended_at?: string | null
          amended_by?: string | null
          balance_due?: number | null
          confirmed_by?: string | null
          created_at?: string
          delivery_mode?: string
          id?: string
          invoice_number: string
          item_fingerprint?: string | null
          items?: Json
          last_change_reason?: string | null
          load_suffix?: string | null
          note_date?: string | null
          paid?: boolean
          pdf_filename?: string | null
          recipient_address?: string | null
          recipient_city?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          reference: string
          review_flags?: Json
          revision?: number
          shipment_id?: string | null
          shipper_address?: string | null
          shipper_name?: string | null
          shipper_phone?: string | null
          source_extraction?: Json | null
          unpaid_hold?: boolean
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amended_at?: string | null
          amended_by?: string | null
          balance_due?: number | null
          confirmed_by?: string | null
          created_at?: string
          delivery_mode?: string
          id?: string
          invoice_number?: string
          item_fingerprint?: string | null
          items?: Json
          last_change_reason?: string | null
          load_suffix?: string | null
          note_date?: string | null
          paid?: boolean
          pdf_filename?: string | null
          recipient_address?: string | null
          recipient_city?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          reference?: string
          review_flags?: Json
          revision?: number
          shipment_id?: string | null
          shipper_address?: string | null
          shipper_name?: string | null
          shipper_phone?: string | null
          source_extraction?: Json | null
          unpaid_hold?: boolean
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_note_records_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "delivery_note_records_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_notes: {
        Row: {
          created_at: string
          customer_code_verified: boolean
          delivered_at: string | null
          delivery_address: string | null
          discrepancy_note: string | null
          driver_id: string
          id: string
          loaded_at: string | null
          note_number: string
          notes: string | null
          proof_count: number
          recipient_name: string | null
          seal_codes: string[]
          seal_status: string | null
          shipment_id: string
          status: string
          stop_id: string
          updated_at: string
          verification_notes: string | null
          verification_status: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          created_at?: string
          customer_code_verified?: boolean
          delivered_at?: string | null
          delivery_address?: string | null
          discrepancy_note?: string | null
          driver_id: string
          id?: string
          loaded_at?: string | null
          note_number: string
          notes?: string | null
          proof_count?: number
          recipient_name?: string | null
          seal_codes?: string[]
          seal_status?: string | null
          shipment_id: string
          status?: string
          stop_id: string
          updated_at?: string
          verification_notes?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          created_at?: string
          customer_code_verified?: boolean
          delivered_at?: string | null
          delivery_address?: string | null
          discrepancy_note?: string | null
          driver_id?: string
          id?: string
          loaded_at?: string | null
          note_number?: string
          notes?: string | null
          proof_count?: number
          recipient_name?: string | null
          seal_codes?: string[]
          seal_status?: string | null
          shipment_id?: string
          status?: string
          stop_id?: string
          updated_at?: string
          verification_notes?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_notes_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "delivery_notes_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_notes_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: true
            referencedRelation: "driver_run_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      depot_handovers: {
        Row: {
          arrived_at: string | null
          completed_at: string | null
          completed_by: string | null
          depot_id: string | null
          driver_id: string
          expected_count: number
          id: string
          override_reason: string | null
          route_id: string
          scanned_count: number
          status: string
        }
        Insert: {
          arrived_at?: string | null
          completed_at?: string | null
          completed_by?: string | null
          depot_id?: string | null
          driver_id: string
          expected_count?: number
          id?: string
          override_reason?: string | null
          route_id: string
          scanned_count?: number
          status?: string
        }
        Update: {
          arrived_at?: string | null
          completed_at?: string | null
          completed_by?: string | null
          depot_id?: string | null
          driver_id?: string
          expected_count?: number
          id?: string
          override_reason?: string | null
          route_id?: string
          scanned_count?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "depot_handovers_depot_id_fkey"
            columns: ["depot_id"]
            isOneToOne: false
            referencedRelation: "depots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "depot_handovers_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: true
            referencedRelation: "driver_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      depots: {
        Row: {
          active: boolean
          address: string
          created_at: string
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          region_id: string | null
        }
        Insert: {
          active?: boolean
          address: string
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          name: string
          region_id?: string | null
        }
        Update: {
          active?: boolean
          address?: string
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          region_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "depots_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "service_regions"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_attendance: {
        Row: {
          clock_in_note: string | null
          clock_out_note: string | null
          clocked_in_at: string
          clocked_out_at: string | null
          created_at: string
          driver_id: string
          id: string
          work_date: string
        }
        Insert: {
          clock_in_note?: string | null
          clock_out_note?: string | null
          clocked_in_at?: string
          clocked_out_at?: string | null
          created_at?: string
          driver_id: string
          id?: string
          work_date?: string
        }
        Update: {
          clock_in_note?: string | null
          clock_out_note?: string | null
          clocked_in_at?: string
          clocked_out_at?: string | null
          created_at?: string
          driver_id?: string
          id?: string
          work_date?: string
        }
        Relationships: []
      }
      driver_breaks: {
        Row: {
          created_at: string
          driver_id: string
          ended_at: string | null
          id: string
          planned_minutes: number
          route_id: string | null
          started_at: string
        }
        Insert: {
          created_at?: string
          driver_id?: string
          ended_at?: string | null
          id?: string
          planned_minutes: number
          route_id?: string | null
          started_at?: string
        }
        Update: {
          created_at?: string
          driver_id?: string
          ended_at?: string | null
          id?: string
          planned_minutes?: number
          route_id?: string | null
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_breaks_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "driver_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_documents: {
        Row: {
          created_at: string
          document_type: string
          driver_id: string
          expires_at: string | null
          id: string
          status: string
          storage_path: string | null
          title: string
          verified_at: string | null
        }
        Insert: {
          created_at?: string
          document_type: string
          driver_id: string
          expires_at?: string | null
          id?: string
          status?: string
          storage_path?: string | null
          title: string
          verified_at?: string | null
        }
        Update: {
          created_at?: string
          document_type?: string
          driver_id?: string
          expires_at?: string | null
          id?: string
          status?: string
          storage_path?: string | null
          title?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      driver_invoices: {
        Row: {
          base_currency_amount: number | null
          booking_id: string | null
          created_at: string
          currency: string
          customer_id: string | null
          discount: number
          driver_id: string | null
          due_date: string
          exchange_rate: number | null
          exchange_rate_date: string | null
          exchange_rate_source: string | null
          id: string
          invoice_number: string
          issue_date: string
          line_items: Json
          notes: string | null
          original_amount: number | null
          quote_id: string | null
          sent_at: string | null
          shipment_id: string | null
          status: string
          stop_id: string | null
          subtotal: number
          tax: number
          total: number
          updated_at: string
          version: number
          void_reason: string | null
          voided_at: string | null
        }
        Insert: {
          base_currency_amount?: number | null
          booking_id?: string | null
          created_at?: string
          currency?: string
          customer_id?: string | null
          discount?: number
          driver_id?: string | null
          due_date?: string
          exchange_rate?: number | null
          exchange_rate_date?: string | null
          exchange_rate_source?: string | null
          id?: string
          invoice_number: string
          issue_date?: string
          line_items?: Json
          notes?: string | null
          original_amount?: number | null
          quote_id?: string | null
          sent_at?: string | null
          shipment_id?: string | null
          status?: string
          stop_id?: string | null
          subtotal?: number
          tax?: number
          total?: number
          updated_at?: string
          version?: number
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          base_currency_amount?: number | null
          booking_id?: string | null
          created_at?: string
          currency?: string
          customer_id?: string | null
          discount?: number
          driver_id?: string | null
          due_date?: string
          exchange_rate?: number | null
          exchange_rate_date?: string | null
          exchange_rate_source?: string | null
          id?: string
          invoice_number?: string
          issue_date?: string
          line_items?: Json
          notes?: string | null
          original_amount?: number | null
          quote_id?: string | null
          sent_at?: string | null
          shipment_id?: string | null
          status?: string
          stop_id?: string | null
          subtotal?: number
          tax?: number
          total?: number
          updated_at?: string
          version?: number
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "driver_invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_invoices_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "finance_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_invoices_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "driver_invoices_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_invoices_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: true
            referencedRelation: "driver_run_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_live_locations: {
        Row: {
          accuracy_m: number | null
          driver_id: string
          latitude: number
          longitude: number
          recorded_at: string
          updated_at: string
        }
        Insert: {
          accuracy_m?: number | null
          driver_id: string
          latitude: number
          longitude: number
          recorded_at?: string
          updated_at?: string
        }
        Update: {
          accuracy_m?: number | null
          driver_id?: string
          latitude?: number
          longitude?: number
          recorded_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_live_locations_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_notifications: {
        Row: {
          body: string
          category: string
          created_at: string
          driver_id: string
          id: string
          read_at: string | null
          route_id: string | null
          stop_id: string | null
          title: string
        }
        Insert: {
          body: string
          category: string
          created_at?: string
          driver_id: string
          id?: string
          read_at?: string | null
          route_id?: string | null
          stop_id?: string | null
          title: string
        }
        Update: {
          body?: string
          category?: string
          created_at?: string
          driver_id?: string
          id?: string
          read_at?: string | null
          route_id?: string | null
          stop_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_notifications_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "driver_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_notifications_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "driver_run_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_presence: {
        Row: {
          active_route_id: string | null
          current_latitude: number | null
          current_longitude: number | null
          current_stop_id: string | null
          driver_id: string
          last_location_update: string | null
          last_seen: string
          location_accuracy_m: number | null
          online_since: string | null
          speed_mps: number | null
          status: string
          updated_at: string
        }
        Insert: {
          active_route_id?: string | null
          current_latitude?: number | null
          current_longitude?: number | null
          current_stop_id?: string | null
          driver_id: string
          last_location_update?: string | null
          last_seen?: string
          location_accuracy_m?: number | null
          online_since?: string | null
          speed_mps?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          active_route_id?: string | null
          current_latitude?: number | null
          current_longitude?: number | null
          current_stop_id?: string | null
          driver_id?: string
          last_location_update?: string | null
          last_seen?: string
          location_accuracy_m?: number | null
          online_since?: string | null
          speed_mps?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_presence_active_route_id_fkey"
            columns: ["active_route_id"]
            isOneToOne: false
            referencedRelation: "driver_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_presence_current_stop_id_fkey"
            columns: ["current_stop_id"]
            isOneToOne: false
            referencedRelation: "driver_run_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_proofs: {
        Row: {
          captured_at: string
          deleted_at: string | null
          deletion_reason: string | null
          driver_id: string
          id: string
          latitude: number | null
          longitude: number | null
          notes: string | null
          package_id: string | null
          proof_type: string
          shipment_id: string
          stop_id: string
          storage_path: string
        }
        Insert: {
          captured_at?: string
          deleted_at?: string | null
          deletion_reason?: string | null
          driver_id: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          notes?: string | null
          package_id?: string | null
          proof_type: string
          shipment_id: string
          stop_id: string
          storage_path: string
        }
        Update: {
          captured_at?: string
          deleted_at?: string | null
          deletion_reason?: string | null
          driver_id?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          notes?: string | null
          package_id?: string | null
          proof_type?: string
          shipment_id?: string
          stop_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_proofs_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "shipment_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_proofs_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "driver_proofs_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_proofs_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "driver_run_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_route_events: {
        Row: {
          created_at: string
          driver_id: string | null
          event_type: string
          id: string
          latitude: number | null
          longitude: number | null
          metadata: Json
          package_id: string | null
          route_id: string | null
          shipment_id: string | null
          stop_id: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          driver_id?: string | null
          event_type: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          metadata?: Json
          package_id?: string | null
          route_id?: string | null
          shipment_id?: string | null
          stop_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          driver_id?: string | null
          event_type?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          metadata?: Json
          package_id?: string | null
          route_id?: string | null
          shipment_id?: string | null
          stop_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "driver_route_events_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "shipment_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_route_events_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "driver_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_route_events_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "driver_route_events_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_route_events_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "driver_run_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_run_stops: {
        Row: {
          actual_package_count: number | null
          address: string | null
          arrival_accuracy_m: number | null
          arrival_latitude: number | null
          arrival_longitude: number | null
          arrived_at: string | null
          code_verified_at: string | null
          completed_at: string | null
          created_at: string
          distance_from_previous_km: number | null
          en_route_at: string | null
          estimated_arrival: string | null
          estimated_departure: string | null
          failed_at: string | null
          failure_note: string | null
          failure_reason: string | null
          id: string
          latitude: number | null
          longitude: number | null
          package_count: number
          priority: string
          qr_verified_at: string | null
          quantity_difference_reason: string | null
          recipient_name: string | null
          reschedule_note: string | null
          reschedule_option: string | null
          reschedule_requested_at: string | null
          reschedule_requested_for: string | null
          reschedule_status: string | null
          run_id: string
          sequence_locked: boolean
          service_duration_minutes: number
          shipment_id: string
          special_instructions: string | null
          status: string
          stop_order: number
          stop_type: string
          time_window_end: string | null
          time_window_start: string | null
          travel_time_from_previous_minutes: number | null
          updated_at: string
        }
        Insert: {
          actual_package_count?: number | null
          address?: string | null
          arrival_accuracy_m?: number | null
          arrival_latitude?: number | null
          arrival_longitude?: number | null
          arrived_at?: string | null
          code_verified_at?: string | null
          completed_at?: string | null
          created_at?: string
          distance_from_previous_km?: number | null
          en_route_at?: string | null
          estimated_arrival?: string | null
          estimated_departure?: string | null
          failed_at?: string | null
          failure_note?: string | null
          failure_reason?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          package_count?: number
          priority?: string
          qr_verified_at?: string | null
          quantity_difference_reason?: string | null
          recipient_name?: string | null
          reschedule_note?: string | null
          reschedule_option?: string | null
          reschedule_requested_at?: string | null
          reschedule_requested_for?: string | null
          reschedule_status?: string | null
          run_id: string
          sequence_locked?: boolean
          service_duration_minutes?: number
          shipment_id: string
          special_instructions?: string | null
          status?: string
          stop_order: number
          stop_type: string
          time_window_end?: string | null
          time_window_start?: string | null
          travel_time_from_previous_minutes?: number | null
          updated_at?: string
        }
        Update: {
          actual_package_count?: number | null
          address?: string | null
          arrival_accuracy_m?: number | null
          arrival_latitude?: number | null
          arrival_longitude?: number | null
          arrived_at?: string | null
          code_verified_at?: string | null
          completed_at?: string | null
          created_at?: string
          distance_from_previous_km?: number | null
          en_route_at?: string | null
          estimated_arrival?: string | null
          estimated_departure?: string | null
          failed_at?: string | null
          failure_note?: string | null
          failure_reason?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          package_count?: number
          priority?: string
          qr_verified_at?: string | null
          quantity_difference_reason?: string | null
          recipient_name?: string | null
          reschedule_note?: string | null
          reschedule_option?: string | null
          reschedule_requested_at?: string | null
          reschedule_requested_for?: string | null
          reschedule_status?: string | null
          run_id?: string
          sequence_locked?: boolean
          service_duration_minutes?: number
          shipment_id?: string
          special_instructions?: string | null
          status?: string
          stop_order?: number
          stop_type?: string
          time_window_end?: string | null
          time_window_start?: string | null
          travel_time_from_previous_minutes?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_run_stops_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "driver_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_run_stops_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "driver_run_stops_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_runs: {
        Row: {
          allow_driver_make_next: boolean
          completed_at: string | null
          created_at: string
          created_by: string | null
          delay_minutes: number
          depot_arrived_at: string | null
          depot_id: string | null
          driver_id: string
          end_address: string | null
          end_latitude: number | null
          end_longitude: number | null
          estimated_distance_km: number | null
          estimated_duration_minutes: number | null
          estimated_finish_at: string | null
          handover_completed_at: string | null
          id: string
          optimization_version: number
          optimized_at: string | null
          region_id: string | null
          returning_to_depot_at: string | null
          route_code: string | null
          route_name: string | null
          run_date: string
          run_type: string
          scheduled_end: string | null
          scheduled_start: string | null
          start_address: string | null
          start_latitude: number | null
          start_longitude: number | null
          started_at: string | null
          status: string
          updated_at: string
          vehicle_label: string | null
        }
        Insert: {
          allow_driver_make_next?: boolean
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          delay_minutes?: number
          depot_arrived_at?: string | null
          depot_id?: string | null
          driver_id: string
          end_address?: string | null
          end_latitude?: number | null
          end_longitude?: number | null
          estimated_distance_km?: number | null
          estimated_duration_minutes?: number | null
          estimated_finish_at?: string | null
          handover_completed_at?: string | null
          id?: string
          optimization_version?: number
          optimized_at?: string | null
          region_id?: string | null
          returning_to_depot_at?: string | null
          route_code?: string | null
          route_name?: string | null
          run_date?: string
          run_type?: string
          scheduled_end?: string | null
          scheduled_start?: string | null
          start_address?: string | null
          start_latitude?: number | null
          start_longitude?: number | null
          started_at?: string | null
          status?: string
          updated_at?: string
          vehicle_label?: string | null
        }
        Update: {
          allow_driver_make_next?: boolean
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          delay_minutes?: number
          depot_arrived_at?: string | null
          depot_id?: string | null
          driver_id?: string
          end_address?: string | null
          end_latitude?: number | null
          end_longitude?: number | null
          estimated_distance_km?: number | null
          estimated_duration_minutes?: number | null
          estimated_finish_at?: string | null
          handover_completed_at?: string | null
          id?: string
          optimization_version?: number
          optimized_at?: string | null
          region_id?: string | null
          returning_to_depot_at?: string | null
          route_code?: string | null
          route_name?: string | null
          run_date?: string
          run_type?: string
          scheduled_end?: string | null
          scheduled_start?: string | null
          start_address?: string | null
          start_latitude?: number | null
          start_longitude?: number | null
          started_at?: string | null
          status?: string
          updated_at?: string
          vehicle_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "driver_runs_depot_id_fkey"
            columns: ["depot_id"]
            isOneToOne: false
            referencedRelation: "depots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_runs_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "service_regions"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_signatures: {
        Row: {
          captured_at: string
          confirmation_accepted: boolean
          driver_id: string
          id: string
          latitude: number | null
          longitude: number | null
          recipient_name: string
          shipment_id: string
          signature_svg: string
          stop_id: string
        }
        Insert: {
          captured_at?: string
          confirmation_accepted?: boolean
          driver_id?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          recipient_name: string
          shipment_id: string
          signature_svg: string
          stop_id: string
        }
        Update: {
          captured_at?: string
          confirmation_accepted?: boolean
          driver_id?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          recipient_name?: string
          shipment_id?: string
          signature_svg?: string
          stop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_signatures_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "driver_signatures_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_signatures_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: true
            referencedRelation: "driver_run_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_vehicle_checks: {
        Row: {
          brakes_ok: boolean
          cargo_secure: boolean
          checked_at: string
          condition_ok: boolean
          defect_notes: string | null
          driver_id: string
          fuel_percent: number | null
          id: string
          lights_ok: boolean
          mileage: number | null
          mirrors_ok: boolean
          passed: boolean | null
          route_id: string | null
          tyres_ok: boolean
          vehicle_label: string
        }
        Insert: {
          brakes_ok: boolean
          cargo_secure: boolean
          checked_at?: string
          condition_ok: boolean
          defect_notes?: string | null
          driver_id?: string
          fuel_percent?: number | null
          id?: string
          lights_ok: boolean
          mileage?: number | null
          mirrors_ok: boolean
          passed?: boolean | null
          route_id?: string | null
          tyres_ok: boolean
          vehicle_label: string
        }
        Update: {
          brakes_ok?: boolean
          cargo_secure?: boolean
          checked_at?: string
          condition_ok?: boolean
          defect_notes?: string | null
          driver_id?: string
          fuel_percent?: number | null
          id?: string
          lights_ok?: boolean
          mileage?: number | null
          mirrors_ok?: boolean
          passed?: boolean | null
          route_id?: string | null
          tyres_ok?: boolean
          vehicle_label?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_vehicle_checks_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "driver_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      drivers: {
        Row: {
          active: boolean | null
          avg_delivery_time: number | null
          created_at: string | null
          deliveries_completed: number | null
          id: string
          name: string
          phone: string
          rating: number | null
          updated_at: string | null
        }
        Insert: {
          active?: boolean | null
          avg_delivery_time?: number | null
          created_at?: string | null
          deliveries_completed?: number | null
          id?: string
          name: string
          phone: string
          rating?: number | null
          updated_at?: string | null
        }
        Update: {
          active?: boolean | null
          avg_delivery_time?: number | null
          created_at?: string | null
          deliveries_completed?: number | null
          id?: string
          name?: string
          phone?: string
          rating?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      feedback_custom_questions: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          is_required: boolean
          options: Json | null
          question_text: string
          question_type: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          is_required?: boolean
          options?: Json | null
          question_text: string
          question_type: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          is_required?: boolean
          options?: Json | null
          question_text?: string
          question_type?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      finance_accounts: {
        Row: {
          account_type: string
          active: boolean
          allow_manual_posting: boolean
          code: string
          created_at: string
          currency_code: string | null
          id: string
          name: string
          parent_id: string | null
        }
        Insert: {
          account_type: string
          active?: boolean
          allow_manual_posting?: boolean
          code: string
          created_at?: string
          currency_code?: string | null
          id?: string
          name: string
          parent_id?: string | null
        }
        Update: {
          account_type?: string
          active?: boolean
          allow_manual_posting?: boolean
          code?: string
          created_at?: string
          currency_code?: string | null
          id?: string
          name?: string
          parent_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_accounts_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "finance_accounts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "finance_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_anomalies: {
        Row: {
          amount: number | null
          anomaly_key: string
          anomaly_type: string
          description: string
          detected_at: string
          entity_id: string | null
          entity_type: string
          id: string
          resolution_notes: string | null
          resolved_at: string | null
          resolved_by: string | null
          severity: string
          status: string
          title: string
        }
        Insert: {
          amount?: number | null
          anomaly_key: string
          anomaly_type: string
          description: string
          detected_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          title: string
        }
        Update: {
          amount?: number | null
          anomaly_key?: string
          anomaly_type?: string
          description?: string
          detected_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          title?: string
        }
        Relationships: []
      }
      finance_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          after_data: Json | null
          before_data: Json | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: number
          reason: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: never
          reason?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: never
          reason?: string | null
        }
        Relationships: []
      }
      finance_bank_accounts: {
        Row: {
          account_type: string
          active: boolean
          created_at: string
          currency_code: string
          id: string
          ledger_account_id: string | null
          name: string
          opening_balance: number
        }
        Insert: {
          account_type?: string
          active?: boolean
          created_at?: string
          currency_code: string
          id?: string
          ledger_account_id?: string | null
          name: string
          opening_balance?: number
        }
        Update: {
          account_type?: string
          active?: boolean
          created_at?: string
          currency_code?: string
          id?: string
          ledger_account_id?: string | null
          name?: string
          opening_balance?: number
        }
        Relationships: [
          {
            foreignKeyName: "finance_bank_accounts_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "finance_bank_accounts_ledger_account_id_fkey"
            columns: ["ledger_account_id"]
            isOneToOne: false
            referencedRelation: "finance_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_bank_transactions: {
        Row: {
          amount: number
          bank_account_id: string
          created_at: string
          currency_code: string
          description: string | null
          external_id: string | null
          id: string
          import_batch: string | null
          matched_journal_id: string | null
          matched_payment_id: string | null
          reconciled_at: string | null
          reconciled_by: string | null
          reconciliation_status: string
          reference: string | null
          transaction_date: string
        }
        Insert: {
          amount: number
          bank_account_id: string
          created_at?: string
          currency_code: string
          description?: string | null
          external_id?: string | null
          id?: string
          import_batch?: string | null
          matched_journal_id?: string | null
          matched_payment_id?: string | null
          reconciled_at?: string | null
          reconciled_by?: string | null
          reconciliation_status?: string
          reference?: string | null
          transaction_date: string
        }
        Update: {
          amount?: number
          bank_account_id?: string
          created_at?: string
          currency_code?: string
          description?: string | null
          external_id?: string | null
          id?: string
          import_batch?: string | null
          matched_journal_id?: string | null
          matched_payment_id?: string | null
          reconciled_at?: string | null
          reconciled_by?: string | null
          reconciliation_status?: string
          reference?: string | null
          transaction_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_bank_transactions_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "finance_bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_bank_transactions_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "finance_bank_transactions_matched_journal_id_fkey"
            columns: ["matched_journal_id"]
            isOneToOne: false
            referencedRelation: "finance_journals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_bank_transactions_matched_payment_id_fkey"
            columns: ["matched_payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_cost_allocations: {
        Row: {
          allocation_method: string
          amount: number
          created_at: string
          created_by: string | null
          currency_code: string
          expense_id: string | null
          id: string
          supplier_bill_id: string | null
          target_id: string | null
          target_reference: string | null
          target_type: string
        }
        Insert: {
          allocation_method?: string
          amount: number
          created_at?: string
          created_by?: string | null
          currency_code: string
          expense_id?: string | null
          id?: string
          supplier_bill_id?: string | null
          target_id?: string | null
          target_reference?: string | null
          target_type: string
        }
        Update: {
          allocation_method?: string
          amount?: number
          created_at?: string
          created_by?: string | null
          currency_code?: string
          expense_id?: string | null
          id?: string
          supplier_bill_id?: string | null
          target_id?: string | null
          target_reference?: string | null
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_cost_allocations_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "finance_cost_allocations_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "finance_expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_cost_allocations_supplier_bill_id_fkey"
            columns: ["supplier_bill_id"]
            isOneToOne: false
            referencedRelation: "finance_supplier_bills"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_credit_notes: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          credit_note_number: string
          currency_code: string
          customer_id: string | null
          id: string
          invoice_id: string
          issued_at: string | null
          reason: string
          status: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          credit_note_number: string
          currency_code: string
          customer_id?: string | null
          id?: string
          invoice_id: string
          issued_at?: string | null
          reason: string
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          credit_note_number?: string
          currency_code?: string
          customer_id?: string | null
          id?: string
          invoice_id?: string
          issued_at?: string | null
          reason?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_credit_notes_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "finance_credit_notes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_credit_notes_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "driver_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_currencies: {
        Row: {
          code: string
          created_at: string
          decimal_places: number
          enabled: boolean
          name: string
          symbol: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          decimal_places?: number
          enabled?: boolean
          name: string
          symbol: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          decimal_places?: number
          enabled?: boolean
          name?: string
          symbol?: string
          updated_at?: string
        }
        Relationships: []
      }
      finance_expense_categories: {
        Row: {
          account_code: string | null
          active: boolean
          created_at: string
          id: string
          name: string
        }
        Insert: {
          account_code?: string | null
          active?: boolean
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          account_code?: string | null
          active?: boolean
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      finance_expenses: {
        Row: {
          amount: number
          approved_by: string | null
          base_currency_amount: number | null
          category: string
          category_id: string | null
          created_at: string
          currency: string
          deleted_at: string | null
          deleted_by: string | null
          description: string
          exchange_rate: number | null
          exchange_rate_date: string | null
          exchange_rate_source: string | null
          expense_date: string
          id: string
          original_amount: number | null
          receipt_url: string | null
          recorded_by: string
          status: string
          supplier: string | null
          updated_at: string
        }
        Insert: {
          amount: number
          approved_by?: string | null
          base_currency_amount?: number | null
          category: string
          category_id?: string | null
          created_at?: string
          currency?: string
          deleted_at?: string | null
          deleted_by?: string | null
          description: string
          exchange_rate?: number | null
          exchange_rate_date?: string | null
          exchange_rate_source?: string | null
          expense_date?: string
          id?: string
          original_amount?: number | null
          receipt_url?: string | null
          recorded_by?: string
          status?: string
          supplier?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          approved_by?: string | null
          base_currency_amount?: number | null
          category?: string
          category_id?: string | null
          created_at?: string
          currency?: string
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string
          exchange_rate?: number | null
          exchange_rate_date?: string | null
          exchange_rate_source?: string | null
          expense_date?: string
          id?: string
          original_amount?: number | null
          receipt_url?: string | null
          recorded_by?: string
          status?: string
          supplier?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "finance_expense_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_invoice_lines: {
        Row: {
          created_at: string
          description: string
          discount_amount: number
          id: string
          invoice_id: string
          product_id: string | null
          quantity: number
          revenue_account_code: string | null
          sort_order: number
          tax_rate: number
          unit_price: number
        }
        Insert: {
          created_at?: string
          description: string
          discount_amount?: number
          id?: string
          invoice_id: string
          product_id?: string | null
          quantity?: number
          revenue_account_code?: string | null
          sort_order?: number
          tax_rate?: number
          unit_price?: number
        }
        Update: {
          created_at?: string
          description?: string
          discount_amount?: number
          id?: string
          invoice_id?: string
          product_id?: string | null
          quantity?: number
          revenue_account_code?: string | null
          sort_order?: number
          tax_rate?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "finance_invoice_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "driver_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_invoice_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "finance_products"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_journal_lines: {
        Row: {
          account_id: string
          created_at: string
          credit: number
          currency_code: string
          customer_id: string | null
          debit: number
          description: string | null
          exchange_rate: number | null
          id: string
          journal_id: string
          original_amount: number | null
          related_entity_id: string | null
          related_entity_type: string | null
          supplier_id: string | null
        }
        Insert: {
          account_id: string
          created_at?: string
          credit?: number
          currency_code: string
          customer_id?: string | null
          debit?: number
          description?: string | null
          exchange_rate?: number | null
          id?: string
          journal_id: string
          original_amount?: number | null
          related_entity_id?: string | null
          related_entity_type?: string | null
          supplier_id?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string
          credit?: number
          currency_code?: string
          customer_id?: string | null
          debit?: number
          description?: string | null
          exchange_rate?: number | null
          id?: string
          journal_id?: string
          original_amount?: number | null
          related_entity_id?: string | null
          related_entity_type?: string | null
          supplier_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_journal_lines_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "finance_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_journal_lines_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "finance_journal_lines_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_journal_lines_journal_id_fkey"
            columns: ["journal_id"]
            isOneToOne: false
            referencedRelation: "finance_journals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_journal_lines_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "finance_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_journals: {
        Row: {
          approved_by: string | null
          created_at: string
          created_by: string | null
          description: string
          id: string
          idempotency_key: string | null
          journal_date: string
          journal_number: string
          posted_at: string | null
          posted_by: string | null
          reference: string | null
          reversal_of: string | null
          source_id: string | null
          source_type: string | null
          status: string
        }
        Insert: {
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          id?: string
          idempotency_key?: string | null
          journal_date?: string
          journal_number: string
          posted_at?: string | null
          posted_by?: string | null
          reference?: string | null
          reversal_of?: string | null
          source_id?: string | null
          source_type?: string | null
          status?: string
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          idempotency_key?: string | null
          journal_date?: string
          journal_number?: string
          posted_at?: string | null
          posted_by?: string | null
          reference?: string | null
          reversal_of?: string | null
          source_id?: string | null
          source_type?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_journals_reversal_of_fkey"
            columns: ["reversal_of"]
            isOneToOne: false
            referencedRelation: "finance_journals"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_number_sequences: {
        Row: {
          document_type: string
          next_number: number
          prefix: string
          updated_at: string
        }
        Insert: {
          document_type: string
          next_number?: number
          prefix: string
          updated_at?: string
        }
        Update: {
          document_type?: string
          next_number?: number
          prefix?: string
          updated_at?: string
        }
        Relationships: []
      }
      finance_payment_allocations: {
        Row: {
          allocated_at: string
          allocated_by: string | null
          amount: number
          currency_code: string
          id: string
          idempotency_key: string | null
          invoice_id: string
          payment_id: string
          reversal_reason: string | null
          reversed_at: string | null
        }
        Insert: {
          allocated_at?: string
          allocated_by?: string | null
          amount: number
          currency_code: string
          id?: string
          idempotency_key?: string | null
          invoice_id: string
          payment_id: string
          reversal_reason?: string | null
          reversed_at?: string | null
        }
        Update: {
          allocated_at?: string
          allocated_by?: string | null
          amount?: number
          currency_code?: string
          id?: string
          idempotency_key?: string | null
          invoice_id?: string
          payment_id?: string
          reversal_reason?: string | null
          reversed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_payment_allocations_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "finance_payment_allocations_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "driver_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_payment_allocations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_periods: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          created_at: string
          ends_on: string
          id: string
          name: string
          starts_on: string
          status: string
        }
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          ends_on: string
          id?: string
          name: string
          starts_on: string
          status?: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          ends_on?: string
          id?: string
          name?: string
          starts_on?: string
          status?: string
        }
        Relationships: []
      }
      finance_products: {
        Row: {
          active: boolean
          code: string | null
          created_at: string
          currency_code: string
          default_unit_price: number
          description: string | null
          id: string
          name: string
          revenue_account_code: string | null
          tax_code: string | null
          unit: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          code?: string | null
          created_at?: string
          currency_code?: string
          default_unit_price?: number
          description?: string | null
          id?: string
          name: string
          revenue_account_code?: string | null
          tax_code?: string | null
          unit?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string | null
          created_at?: string
          currency_code?: string
          default_unit_price?: number
          description?: string | null
          id?: string
          name?: string
          revenue_account_code?: string | null
          tax_code?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_products_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      finance_quote_lines: {
        Row: {
          created_at: string
          description: string
          discount_amount: number
          id: string
          line_subtotal: number | null
          product_id: string | null
          quantity: number
          quote_id: string
          sort_order: number
          tax_rate: number
          unit_price: number
        }
        Insert: {
          created_at?: string
          description: string
          discount_amount?: number
          id?: string
          line_subtotal?: number | null
          product_id?: string | null
          quantity?: number
          quote_id: string
          sort_order?: number
          tax_rate?: number
          unit_price?: number
        }
        Update: {
          created_at?: string
          description?: string
          discount_amount?: number
          id?: string
          line_subtotal?: number | null
          product_id?: string | null
          quantity?: number
          quote_id?: string
          sort_order?: number
          tax_rate?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "finance_quote_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "finance_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_quote_lines_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "finance_quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_quotes: {
        Row: {
          accepted_at: string | null
          converted_invoice_id: string | null
          created_at: string
          created_by: string | null
          currency_code: string
          customer_id: string | null
          discount_total: number
          expiry_date: string | null
          id: string
          issue_date: string
          notes: string | null
          quote_number: string
          shipment_id: string | null
          status: string
          subtotal: number
          tax_total: number
          terms: string | null
          total: number
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          converted_invoice_id?: string | null
          created_at?: string
          created_by?: string | null
          currency_code: string
          customer_id?: string | null
          discount_total?: number
          expiry_date?: string | null
          id?: string
          issue_date?: string
          notes?: string | null
          quote_number: string
          shipment_id?: string | null
          status?: string
          subtotal?: number
          tax_total?: number
          terms?: string | null
          total?: number
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          converted_invoice_id?: string | null
          created_at?: string
          created_by?: string | null
          currency_code?: string
          customer_id?: string | null
          discount_total?: number
          expiry_date?: string | null
          id?: string
          issue_date?: string
          notes?: string | null
          quote_number?: string
          shipment_id?: string | null
          status?: string
          subtotal?: number
          tax_total?: number
          terms?: string | null
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_quotes_converted_invoice_id_fkey"
            columns: ["converted_invoice_id"]
            isOneToOne: false
            referencedRelation: "driver_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_quotes_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "finance_quotes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_quotes_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "finance_quotes_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_settings: {
        Row: {
          base_currency_code: string
          company_details: Json
          default_payment_terms_days: number
          fiscal_year_start_month: number
          id: boolean
          invoice_prefix: string
          quote_prefix: string
          receipt_prefix: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          base_currency_code?: string
          company_details?: Json
          default_payment_terms_days?: number
          fiscal_year_start_month?: number
          id?: boolean
          invoice_prefix?: string
          quote_prefix?: string
          receipt_prefix?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          base_currency_code?: string
          company_details?: Json
          default_payment_terms_days?: number
          fiscal_year_start_month?: number
          id?: boolean
          invoice_prefix?: string
          quote_prefix?: string
          receipt_prefix?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_settings_base_currency_code_fkey"
            columns: ["base_currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      finance_supplier_bills: {
        Row: {
          amount_paid: number
          approved_at: string | null
          approved_by: string | null
          bill_date: string
          bill_number: string
          created_at: string
          created_by: string | null
          currency_code: string
          due_date: string | null
          id: string
          notes: string | null
          related_entity_id: string | null
          related_entity_type: string | null
          status: string
          subtotal: number
          supplier_id: string
          supplier_reference: string | null
          tax_total: number
          total: number
          updated_at: string
        }
        Insert: {
          amount_paid?: number
          approved_at?: string | null
          approved_by?: string | null
          bill_date?: string
          bill_number: string
          created_at?: string
          created_by?: string | null
          currency_code: string
          due_date?: string | null
          id?: string
          notes?: string | null
          related_entity_id?: string | null
          related_entity_type?: string | null
          status?: string
          subtotal?: number
          supplier_id: string
          supplier_reference?: string | null
          tax_total?: number
          total?: number
          updated_at?: string
        }
        Update: {
          amount_paid?: number
          approved_at?: string | null
          approved_by?: string | null
          bill_date?: string
          bill_number?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          due_date?: string | null
          id?: string
          notes?: string | null
          related_entity_id?: string | null
          related_entity_type?: string | null
          status?: string
          subtotal?: number
          supplier_id?: string
          supplier_reference?: string | null
          tax_total?: number
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_supplier_bills_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "finance_supplier_bills_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "finance_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_suppliers: {
        Row: {
          address: Json | null
          created_at: string
          currency_code: string | null
          email: string | null
          id: string
          name: string
          payment_terms_days: number
          phone: string | null
          status: string
          supplier_code: string | null
          tax_number: string | null
          updated_at: string
        }
        Insert: {
          address?: Json | null
          created_at?: string
          currency_code?: string | null
          email?: string | null
          id?: string
          name: string
          payment_terms_days?: number
          phone?: string | null
          status?: string
          supplier_code?: string | null
          tax_number?: string | null
          updated_at?: string
        }
        Update: {
          address?: Json | null
          created_at?: string
          currency_code?: string | null
          email?: string | null
          id?: string
          name?: string
          payment_terms_days?: number
          phone?: string | null
          status?: string
          supplier_code?: string | null
          tax_number?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_suppliers_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "finance_currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      gallery: {
        Row: {
          alt: string
          caption: string
          category: string
          created_at: string
          id: string
          src: string
          updated_at: string
        }
        Insert: {
          alt: string
          caption: string
          category: string
          created_at?: string
          id?: string
          src: string
          updated_at?: string
        }
        Update: {
          alt?: string
          caption?: string
          category?: string
          created_at?: string
          id?: string
          src?: string
          updated_at?: string
        }
        Relationships: []
      }
      geocode_cache: {
        Row: {
          created_at: string
          latitude: number | null
          longitude: number | null
          lookup_key: string
          query: string
          resolved: boolean
          source: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          latitude?: number | null
          longitude?: number | null
          lookup_key: string
          query: string
          resolved?: boolean
          source: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          latitude?: number | null
          longitude?: number | null
          lookup_key?: string
          query?: string
          resolved?: boolean
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      invoice_scans: {
        Row: {
          accepted: boolean
          confidence: string | null
          created_at: string
          extracted: Json
          id: string
          model: string | null
          scanned_by: string
          shipment_id: string | null
          storage_path: string | null
        }
        Insert: {
          accepted?: boolean
          confidence?: string | null
          created_at?: string
          extracted?: Json
          id?: string
          model?: string | null
          scanned_by?: string
          shipment_id?: string | null
          storage_path?: string | null
        }
        Update: {
          accepted?: boolean
          confidence?: string | null
          created_at?: string
          extracted?: Json
          id?: string
          model?: string | null
          scanned_by?: string
          shipment_id?: string | null
          storage_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_scans_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "invoice_scans_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          is_read: boolean
          message: string
          related_id: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_read?: boolean
          message: string
          related_id?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          related_id?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      package_scans: {
        Row: {
          driver_id: string
          id: string
          latitude: number | null
          longitude: number | null
          override_reason: string | null
          package_id: string
          route_id: string | null
          scan_type: string
          scanned_at: string
          shipment_id: string
          stop_id: string | null
        }
        Insert: {
          driver_id?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          override_reason?: string | null
          package_id: string
          route_id?: string | null
          scan_type: string
          scanned_at?: string
          shipment_id: string
          stop_id?: string | null
        }
        Update: {
          driver_id?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          override_reason?: string | null
          package_id?: string
          route_id?: string | null
          scan_type?: string
          scanned_at?: string
          shipment_id?: string
          stop_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "package_scans_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "shipment_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_scans_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "driver_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_scans_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "package_scans_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_scans_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "driver_run_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_proofs: {
        Row: {
          amount: number | null
          billing_month: string
          created_at: string
          currency: string
          customer_notes: string | null
          file_name: string | null
          finance_notes: string | null
          id: string
          reviewed_at: string | null
          reviewed_by: string | null
          shipment_id: string | null
          status: string
          storage_path: string
          user_id: string
        }
        Insert: {
          amount?: number | null
          billing_month: string
          created_at?: string
          currency?: string
          customer_notes?: string | null
          file_name?: string | null
          finance_notes?: string | null
          id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          shipment_id?: string | null
          status?: string
          storage_path: string
          user_id: string
        }
        Update: {
          amount?: number | null
          billing_month?: string
          created_at?: string
          currency?: string
          customer_notes?: string | null
          file_name?: string | null
          finance_notes?: string | null
          id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          shipment_id?: string | null
          status?: string
          storage_path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_proofs_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "payment_proofs_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          base_currency_amount: number | null
          created_at: string
          currency: string
          exchange_rate: number | null
          exchange_rate_date: string | null
          exchange_rate_source: string | null
          finance_notes: string | null
          id: string
          idempotency_key: string | null
          original_amount: number | null
          payment_method: string
          payment_status: string
          receipt_url: string | null
          received_at: string | null
          reconciled_at: string | null
          reconciled_by: string | null
          reversal_reason: string | null
          reversed_at: string | null
          shipment_id: string | null
          transaction_id: string | null
          user_id: string | null
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          amount: number
          base_currency_amount?: number | null
          created_at?: string
          currency?: string
          exchange_rate?: number | null
          exchange_rate_date?: string | null
          exchange_rate_source?: string | null
          finance_notes?: string | null
          id?: string
          idempotency_key?: string | null
          original_amount?: number | null
          payment_method: string
          payment_status: string
          receipt_url?: string | null
          received_at?: string | null
          reconciled_at?: string | null
          reconciled_by?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          shipment_id?: string | null
          transaction_id?: string | null
          user_id?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          amount?: number
          base_currency_amount?: number | null
          created_at?: string
          currency?: string
          exchange_rate?: number | null
          exchange_rate_date?: string | null
          exchange_rate_source?: string | null
          finance_notes?: string | null
          id?: string
          idempotency_key?: string | null
          original_amount?: number | null
          payment_method?: string
          payment_status?: string
          receipt_url?: string | null
          received_at?: string | null
          reconciled_at?: string | null
          reconciled_by?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          shipment_id?: string | null
          transaction_id?: string | null
          user_id?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "payments_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      pickup_zones: {
        Row: {
          active: boolean
          areas: string[]
          color: string
          country: string
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          route: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          areas?: string[]
          color?: string
          country?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          name: string
          route?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          areas?: string[]
          color?: string
          country?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          route?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          communication_preferences: Json | null
          country: string | null
          created_at: string
          customer_code: string | null
          driver_type: string | null
          email: string
          first_name: string | null
          full_name: string | null
          id: string
          is_admin: boolean | null
          last_name: string | null
          mfa_backup_codes: string[] | null
          mfa_enabled: boolean | null
          mfa_secret: string | null
          notification_preferences: Json
          on_leave: boolean
          onboarding_completed: boolean
          phone_number: string | null
          pickup_address: string | null
          pickup_city: string | null
          postal_code: string | null
          preferred_theme: string
          role: string | null
          staff_active: boolean
          updated_at: string
          vehicle_label: string | null
        }
        Insert: {
          avatar_url?: string | null
          communication_preferences?: Json | null
          country?: string | null
          created_at?: string
          customer_code?: string | null
          driver_type?: string | null
          email: string
          first_name?: string | null
          full_name?: string | null
          id: string
          is_admin?: boolean | null
          last_name?: string | null
          mfa_backup_codes?: string[] | null
          mfa_enabled?: boolean | null
          mfa_secret?: string | null
          notification_preferences?: Json
          on_leave?: boolean
          onboarding_completed?: boolean
          phone_number?: string | null
          pickup_address?: string | null
          pickup_city?: string | null
          postal_code?: string | null
          preferred_theme?: string
          role?: string | null
          staff_active?: boolean
          updated_at?: string
          vehicle_label?: string | null
        }
        Update: {
          avatar_url?: string | null
          communication_preferences?: Json | null
          country?: string | null
          created_at?: string
          customer_code?: string | null
          driver_type?: string | null
          email?: string
          first_name?: string | null
          full_name?: string | null
          id?: string
          is_admin?: boolean | null
          last_name?: string | null
          mfa_backup_codes?: string[] | null
          mfa_enabled?: boolean | null
          mfa_secret?: string | null
          notification_preferences?: Json
          on_leave?: boolean
          onboarding_completed?: boolean
          phone_number?: string | null
          pickup_address?: string | null
          pickup_city?: string | null
          postal_code?: string | null
          preferred_theme?: string
          role?: string | null
          staff_active?: boolean
          updated_at?: string
          vehicle_label?: string | null
        }
        Relationships: []
      }
      receipts: {
        Row: {
          amount: number | null
          collection_info: Json | null
          created_at: string
          currency: string | null
          customer_id: string | null
          id: string
          issued_at: string | null
          issued_by: string | null
          payment_id: string | null
          payment_info: Json | null
          payment_method: string | null
          payment_schedule: Json | null
          receipt_number: string | null
          recipient_details: Json | null
          sender_details: Json | null
          shipment_details: Json | null
          shipment_id: string | null
          status: string | null
          updated_at: string
          user_id: string | null
          voided_at: string | null
        }
        Insert: {
          amount?: number | null
          collection_info?: Json | null
          created_at?: string
          currency?: string | null
          customer_id?: string | null
          id?: string
          issued_at?: string | null
          issued_by?: string | null
          payment_id?: string | null
          payment_info?: Json | null
          payment_method?: string | null
          payment_schedule?: Json | null
          receipt_number?: string | null
          recipient_details?: Json | null
          sender_details?: Json | null
          shipment_details?: Json | null
          shipment_id?: string | null
          status?: string | null
          updated_at?: string
          user_id?: string | null
          voided_at?: string | null
        }
        Update: {
          amount?: number | null
          collection_info?: Json | null
          created_at?: string
          currency?: string | null
          customer_id?: string | null
          id?: string
          issued_at?: string | null
          issued_by?: string | null
          payment_id?: string | null
          payment_info?: Json | null
          payment_method?: string | null
          payment_schedule?: Json | null
          receipt_number?: string | null
          recipient_details?: Json | null
          sender_details?: Json | null
          shipment_details?: Json | null
          shipment_id?: string | null
          status?: string | null
          updated_at?: string
          user_id?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "receipts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receipts_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receipts_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "receipts_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      response_templates: {
        Row: {
          content: string
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      reviews: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          moderated_at: string | null
          moderation_reason: string | null
          moderation_sentiment: string | null
          moderation_status: string
          rating: number
          shipment_id: string | null
          user_id: string
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          moderated_at?: string | null
          moderation_reason?: string | null
          moderation_sentiment?: string | null
          moderation_status?: string
          rating: number
          shipment_id?: string | null
          user_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          moderated_at?: string | null
          moderation_reason?: string | null
          moderation_sentiment?: string | null
          moderation_status?: string
          rating?: number
          shipment_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_reviews_user_id"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "reviews_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      route_collection_claims: {
        Row: {
          arrived_at: string | null
          claim_date: string
          claimed_at: string | null
          completed_at: string | null
          created_at: string
          driver_id: string | null
          en_route_at: string | null
          id: string
          issue_note: string | null
          issue_reason: string | null
          released_at: string | null
          schedule_id: string | null
          shipment_id: string
          status: string
          stop_id: string | null
          updated_at: string
        }
        Insert: {
          arrived_at?: string | null
          claim_date?: string
          claimed_at?: string | null
          completed_at?: string | null
          created_at?: string
          driver_id?: string | null
          en_route_at?: string | null
          id?: string
          issue_note?: string | null
          issue_reason?: string | null
          released_at?: string | null
          schedule_id?: string | null
          shipment_id: string
          status?: string
          stop_id?: string | null
          updated_at?: string
        }
        Update: {
          arrived_at?: string | null
          claim_date?: string
          claimed_at?: string | null
          completed_at?: string | null
          created_at?: string
          driver_id?: string | null
          en_route_at?: string | null
          id?: string
          issue_note?: string | null
          issue_reason?: string | null
          released_at?: string | null
          schedule_id?: string | null
          shipment_id?: string
          status?: string
          stop_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_collection_claims_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "collection_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_collection_claims_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: true
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "route_collection_claims_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: true
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_collection_claims_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "driver_run_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      route_collection_dates: {
        Row: {
          collection_period_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          note: string | null
          pickup_on: string
          published: boolean
          schedule_id: string
          updated_at: string
        }
        Insert: {
          collection_period_id: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          note?: string | null
          pickup_on: string
          published?: boolean
          schedule_id: string
          updated_at?: string
        }
        Update: {
          collection_period_id?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          note?: string | null
          pickup_on?: string
          published?: boolean
          schedule_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_collection_dates_collection_period_id_fkey"
            columns: ["collection_period_id"]
            isOneToOne: false
            referencedRelation: "collection_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_collection_dates_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "collection_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      route_zones: {
        Row: {
          active: boolean
          boundary_geojson: Json | null
          id: string
          name: string
          postcodes: string[]
          region_id: string
        }
        Insert: {
          active?: boolean
          boundary_geojson?: Json | null
          id?: string
          name: string
          postcodes?: string[]
          region_id: string
        }
        Update: {
          active?: boolean
          boundary_geojson?: Json | null
          id?: string
          name?: string
          postcodes?: string[]
          region_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_zones_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "service_regions"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_shipment_details: {
        Row: {
          created_at: string
          details: Json
          id: string
          label: string
          user_id: string
        }
        Insert: {
          created_at?: string
          details: Json
          id?: string
          label: string
          user_id?: string
        }
        Update: {
          created_at?: string
          details?: Json
          id?: string
          label?: string
          user_id?: string
        }
        Relationships: []
      }
      service_regions: {
        Row: {
          active: boolean
          country_code: string
          created_at: string
          id: string
          name: string
        }
        Insert: {
          active?: boolean
          country_code: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          active?: boolean
          country_code?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      service_reviews: {
        Row: {
          additional_comments: string | null
          additional_feedback: string | null
          booking_ease: string | null
          can_improve: string | null
          communication_rating: string | null
          created_at: string
          custom_answers: Json | null
          customer_reference_number: string
          customer_service_rating: string | null
          delivery_on_time: string | null
          email: string | null
          first_name: string | null
          follow_up_answers: Json | null
          full_name: string
          goods_condition: string | null
          has_additional_comments: boolean
          hidden_at: string | null
          id: string
          is_first_time: string | null
          last_name: string | null
          liked_most: string | null
          needs_admin_attention: boolean | null
          overall_customer_service: number
          overall_experience: number
          overall_satisfaction: string | null
          parcel_arrived_as_anticipated: string
          satisfaction_accounts: number
          satisfaction_bookings_customer_service: number
          satisfaction_collections_uk: number
          satisfaction_deliveries: number
          whatsapp_number: string | null
        }
        Insert: {
          additional_comments?: string | null
          additional_feedback?: string | null
          booking_ease?: string | null
          can_improve?: string | null
          communication_rating?: string | null
          created_at?: string
          custom_answers?: Json | null
          customer_reference_number: string
          customer_service_rating?: string | null
          delivery_on_time?: string | null
          email?: string | null
          first_name?: string | null
          follow_up_answers?: Json | null
          full_name: string
          goods_condition?: string | null
          has_additional_comments?: boolean
          hidden_at?: string | null
          id?: string
          is_first_time?: string | null
          last_name?: string | null
          liked_most?: string | null
          needs_admin_attention?: boolean | null
          overall_customer_service: number
          overall_experience: number
          overall_satisfaction?: string | null
          parcel_arrived_as_anticipated: string
          satisfaction_accounts: number
          satisfaction_bookings_customer_service: number
          satisfaction_collections_uk: number
          satisfaction_deliveries: number
          whatsapp_number?: string | null
        }
        Update: {
          additional_comments?: string | null
          additional_feedback?: string | null
          booking_ease?: string | null
          can_improve?: string | null
          communication_rating?: string | null
          created_at?: string
          custom_answers?: Json | null
          customer_reference_number?: string
          customer_service_rating?: string | null
          delivery_on_time?: string | null
          email?: string | null
          first_name?: string | null
          follow_up_answers?: Json | null
          full_name?: string
          goods_condition?: string | null
          has_additional_comments?: boolean
          hidden_at?: string | null
          id?: string
          is_first_time?: string | null
          last_name?: string | null
          liked_most?: string | null
          needs_admin_attention?: boolean | null
          overall_customer_service?: number
          overall_experience?: number
          overall_satisfaction?: string | null
          parcel_arrived_as_anticipated?: string
          satisfaction_accounts?: number
          satisfaction_bookings_customer_service?: number
          satisfaction_collections_uk?: number
          satisfaction_deliveries?: number
          whatsapp_number?: string | null
        }
        Relationships: []
      }
      shipment_events: {
        Row: {
          actor_id: string | null
          actor_name: string | null
          created_at: string
          details: Json
          event_type: string
          id: string
          new_status: string | null
          previous_status: string | null
          shipment_id: string
        }
        Insert: {
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          details?: Json
          event_type: string
          id?: string
          new_status?: string | null
          previous_status?: string | null
          shipment_id: string
        }
        Update: {
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          details?: Json
          event_type?: string
          id?: string
          new_status?: string | null
          previous_status?: string | null
          shipment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_events_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "shipment_events_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      shipment_packages: {
        Row: {
          bay: string | null
          created_at: string
          description: string | null
          id: string
          package_code: string
          package_type: string | null
          shelf: string | null
          shipment_id: string
          status: string
          updated_at: string
          weight_kg: number | null
        }
        Insert: {
          bay?: string | null
          created_at?: string
          description?: string | null
          id?: string
          package_code: string
          package_type?: string | null
          shelf?: string | null
          shipment_id: string
          status?: string
          updated_at?: string
          weight_kg?: number | null
        }
        Update: {
          bay?: string | null
          created_at?: string
          description?: string | null
          id?: string
          package_code?: string
          package_type?: string | null
          shelf?: string | null
          shipment_id?: string
          status?: string
          updated_at?: string
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "shipment_packages_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "shipment_packages_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      shipment_seals: {
        Row: {
          condition: string
          id: string
          notes: string | null
          photo_path: string | null
          recorded_at: string
          recorded_by: string | null
          seal_codes: string[]
          seal_count: number
          seals_used: boolean
          shipment_id: string
          stop_id: string | null
          updated_at: string
        }
        Insert: {
          condition?: string
          id?: string
          notes?: string | null
          photo_path?: string | null
          recorded_at?: string
          recorded_by?: string | null
          seal_codes?: string[]
          seal_count?: number
          seals_used?: boolean
          shipment_id: string
          stop_id?: string | null
          updated_at?: string
        }
        Update: {
          condition?: string
          id?: string
          notes?: string | null
          photo_path?: string | null
          recorded_at?: string
          recorded_by?: string | null
          seal_codes?: string[]
          seal_count?: number
          seals_used?: boolean
          shipment_id?: string
          stop_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_seals_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: true
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "shipment_seals_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: true
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_seals_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "driver_run_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      shipments: {
        Row: {
          assigned_driver_id: string | null
          can_cancel: boolean | null
          can_modify: boolean | null
          collected_at: string | null
          collected_by: string | null
          collection_code: string | null
          collection_period_id: string | null
          collection_run_id: string | null
          collection_schedule_id: string | null
          collection_status: string
          created_at: string
          customer_id: string | null
          customer_reference: string | null
          deleted_at: string | null
          deleted_by: string | null
          delivery_address_verified: boolean
          delivery_address_verified_at: string | null
          delivery_address_verified_by: string | null
          delivery_code: string | null
          delivery_geocode_precision: string | null
          delivery_latitude: number | null
          delivery_longitude: number | null
          delivery_note_status: string
          destination: string
          driver_description_correction: string | null
          driver_eta: string | null
          driver_id: string | null
          driver_status: string | null
          goods_description: string | null
          id: string
          metadata: Json | null
          origin: string
          pickup_address_verified: boolean
          pickup_address_verified_at: string | null
          pickup_address_verified_by: string | null
          pickup_geocode_precision: string | null
          pickup_latitude: number | null
          pickup_longitude: number | null
          qr_token: string | null
          seals_requested: number
          status: string
          tracking_number: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          assigned_driver_id?: string | null
          can_cancel?: boolean | null
          can_modify?: boolean | null
          collected_at?: string | null
          collected_by?: string | null
          collection_code?: string | null
          collection_period_id?: string | null
          collection_run_id?: string | null
          collection_schedule_id?: string | null
          collection_status?: string
          created_at?: string
          customer_id?: string | null
          customer_reference?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          delivery_address_verified?: boolean
          delivery_address_verified_at?: string | null
          delivery_address_verified_by?: string | null
          delivery_code?: string | null
          delivery_geocode_precision?: string | null
          delivery_latitude?: number | null
          delivery_longitude?: number | null
          delivery_note_status?: string
          destination: string
          driver_description_correction?: string | null
          driver_eta?: string | null
          driver_id?: string | null
          driver_status?: string | null
          goods_description?: string | null
          id?: string
          metadata?: Json | null
          origin: string
          pickup_address_verified?: boolean
          pickup_address_verified_at?: string | null
          pickup_address_verified_by?: string | null
          pickup_geocode_precision?: string | null
          pickup_latitude?: number | null
          pickup_longitude?: number | null
          qr_token?: string | null
          seals_requested?: number
          status: string
          tracking_number: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          assigned_driver_id?: string | null
          can_cancel?: boolean | null
          can_modify?: boolean | null
          collected_at?: string | null
          collected_by?: string | null
          collection_code?: string | null
          collection_period_id?: string | null
          collection_run_id?: string | null
          collection_schedule_id?: string | null
          collection_status?: string
          created_at?: string
          customer_id?: string | null
          customer_reference?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          delivery_address_verified?: boolean
          delivery_address_verified_at?: string | null
          delivery_address_verified_by?: string | null
          delivery_code?: string | null
          delivery_geocode_precision?: string | null
          delivery_latitude?: number | null
          delivery_longitude?: number | null
          delivery_note_status?: string
          destination?: string
          driver_description_correction?: string | null
          driver_eta?: string | null
          driver_id?: string | null
          driver_status?: string | null
          goods_description?: string | null
          id?: string
          metadata?: Json | null
          origin?: string
          pickup_address_verified?: boolean
          pickup_address_verified_at?: string | null
          pickup_address_verified_by?: string | null
          pickup_geocode_precision?: string | null
          pickup_latitude?: number | null
          pickup_longitude?: number | null
          qr_token?: string | null
          seals_requested?: number
          status?: string
          tracking_number?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipments_collection_period_id_fkey"
            columns: ["collection_period_id"]
            isOneToOne: false
            referencedRelation: "collection_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_collection_run_id_fkey"
            columns: ["collection_run_id"]
            isOneToOne: false
            referencedRelation: "collection_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_collection_schedule_id_fkey"
            columns: ["collection_schedule_id"]
            isOneToOne: false
            referencedRelation: "collection_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "driver_performance_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_messages: {
        Row: {
          audience_role: string
          body: string
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          priority: string
          read_at: string | null
          recipient_id: string | null
          sender_id: string
          shipment_id: string | null
          subject: string | null
        }
        Insert: {
          audience_role?: string
          body: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          priority?: string
          read_at?: string | null
          recipient_id?: string | null
          sender_id?: string
          shipment_id?: string | null
          subject?: string | null
        }
        Update: {
          audience_role?: string
          body?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          priority?: string
          read_at?: string | null
          recipient_id?: string | null
          sender_id?: string
          shipment_id?: string | null
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_messages_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "issued_invoice_lines"
            referencedColumns: ["shipment_id"]
          },
          {
            foreignKeyName: "staff_messages_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          assigned_to: string | null
          created_at: string
          id: string
          message: string
          priority: string
          status: string
          subject: string
          updated_at: string
          user_id: string
        }
        Insert: {
          assigned_to?: string | null
          created_at?: string
          id?: string
          message: string
          priority?: string
          status?: string
          subject: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          id?: string
          message?: string
          priority?: string
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_support_tickets_assigned_to"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_support_tickets_user_id"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      system_settings: {
        Row: {
          created_at: string
          id: string
          key: string
          updated_at: string
          value: Json | null
        }
        Insert: {
          created_at?: string
          id?: string
          key: string
          updated_at?: string
          value?: Json | null
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          updated_at?: string
          value?: Json | null
        }
        Relationships: []
      }
      user_role_assignments: {
        Row: {
          assigned_by: string | null
          created_at: string
          id: string
          role_id: string
          user_id: string
        }
        Insert: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          role_id: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          role_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_role_assignments_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "user_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          permissions: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          permissions?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          permissions?: Json
          updated_at?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          id: string
          is_admin: boolean | null
          username: string
        }
        Insert: {
          id: string
          is_admin?: boolean | null
          username: string
        }
        Update: {
          id?: string
          is_admin?: boolean | null
          username?: string
        }
        Relationships: []
      }
      whatsapp_conversations: {
        Row: {
          assigned_to: string | null
          created_at: string
          customer_name: string | null
          department: string
          external_customer_id: string
          external_sender_id: string
          id: string
          last_message_at: string
          provider: string
          status: string
          summary: string | null
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          created_at?: string
          customer_name?: string | null
          department?: string
          external_customer_id: string
          external_sender_id: string
          id?: string
          last_message_at?: string
          provider?: string
          status?: string
          summary?: string | null
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          customer_name?: string | null
          department?: string
          external_customer_id?: string
          external_sender_id?: string
          id?: string
          last_message_at?: string
          provider?: string
          status?: string
          summary?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          direction: string
          id: string
          media_count: number
          provider_message_sid: string | null
          raw_payload: Json
          role: string
        }
        Insert: {
          body?: string
          conversation_id: string
          created_at?: string
          direction: string
          id?: string
          media_count?: number
          provider_message_sid?: string | null
          raw_payload?: Json
          role: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          direction?: string
          id?: string
          media_count?: number
          provider_message_sid?: string | null
          raw_payload?: Json
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      zimmy_admin_actions: {
        Row: {
          action_type: string
          created_at: string
          executed_at: string | null
          expires_at: string
          id: string
          payload: Json
          requested_by: string
          result: Json | null
          status: string
          summary: string
        }
        Insert: {
          action_type: string
          created_at?: string
          executed_at?: string | null
          expires_at?: string
          id?: string
          payload?: Json
          requested_by: string
          result?: Json | null
          status?: string
          summary: string
        }
        Update: {
          action_type?: string
          created_at?: string
          executed_at?: string | null
          expires_at?: string
          id?: string
          payload?: Json
          requested_by?: string
          result?: Json | null
          status?: string
          summary?: string
        }
        Relationships: []
      }
      zimmy_chat_events: {
        Row: {
          channel: string
          conversation_id: string
          created_at: string
          event_type: string
          id: string
          intent: string
          metadata: Json
          request_text: string | null
          response_text: string | null
          user_id: string | null
        }
        Insert: {
          channel?: string
          conversation_id: string
          created_at?: string
          event_type?: string
          id?: string
          intent?: string
          metadata?: Json
          request_text?: string | null
          response_text?: string | null
          user_id?: string | null
        }
        Update: {
          channel?: string
          conversation_id?: string
          created_at?: string
          event_type?: string
          id?: string
          intent?: string
          metadata?: Json
          request_text?: string | null
          response_text?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      driver_performance_view: {
        Row: {
          active: boolean | null
          avg_delivery_time_hours: number | null
          completed_deliveries: number | null
          created_at: string | null
          deliveries_completed: number | null
          id: string | null
          name: string | null
          pending_deliveries: number | null
          phone: string | null
          rating: number | null
          total_assigned: number | null
          updated_at: string | null
        }
        Relationships: []
      }
      issued_invoice_lines: {
        Row: {
          collected_at: string | null
          collection_period_id: string | null
          created_at: string | null
          currency: string | null
          customer_id: string | null
          customer_reference: string | null
          invoice_number: string | null
          invoiced: number | null
          paid: number | null
          route: string | null
          shipment_id: string | null
          status: string | null
          tracking_number: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipments_collection_period_id_fkey"
            columns: ["collection_period_id"]
            isOneToOne: false
            referencedRelation: "collection_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews_needing_attention: {
        Row: {
          additional_feedback: string | null
          booking_ease: string | null
          can_improve: string | null
          communication_rating: string | null
          created_at: string | null
          customer_service_rating: string | null
          delivery_on_time: string | null
          email: string | null
          first_name: string | null
          follow_up_answers: Json | null
          goods_condition: string | null
          id: string | null
          last_name: string | null
          liked_most: string | null
          overall_satisfaction: string | null
          whatsapp_number: string | null
        }
        Insert: {
          additional_feedback?: string | null
          booking_ease?: string | null
          can_improve?: string | null
          communication_rating?: string | null
          created_at?: string | null
          customer_service_rating?: string | null
          delivery_on_time?: string | null
          email?: string | null
          first_name?: string | null
          follow_up_answers?: Json | null
          goods_condition?: string | null
          id?: string | null
          last_name?: string | null
          liked_most?: string | null
          overall_satisfaction?: string | null
          whatsapp_number?: string | null
        }
        Update: {
          additional_feedback?: string | null
          booking_ease?: string | null
          can_improve?: string | null
          communication_rating?: string | null
          created_at?: string | null
          customer_service_rating?: string | null
          delivery_on_time?: string | null
          email?: string | null
          first_name?: string | null
          follow_up_answers?: Json | null
          goods_condition?: string | null
          id?: string | null
          last_name?: string | null
          liked_most?: string | null
          overall_satisfaction?: string | null
          whatsapp_number?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      accept_collection_window: {
        Args: { p_dispatch_set_at: string; p_shipment_id: string }
        Returns: Json
      }
      active_collection_routes: {
        Args: { p_date?: string }
        Returns: {
          country: string
          pickup_date: string
          route: string
          schedule_id: string
        }[]
      }
      add_area_to_route: {
        Args: { area_name: string; route_name: string }
        Returns: boolean
      }
      add_collection_route: {
        Args: { pickup_date: string; route_areas: string[]; route_name: string }
        Returns: boolean
      }
      add_delivery_load_item: {
        Args: {
          p_discrepancy_note?: string
          p_entered_reference: string
          p_photo_path?: string
          p_seal_code?: string
          p_shipment_id: string
        }
        Returns: Json
      }
      admin_add_collection_date: {
        Args: { p_date: string; p_period_id?: string; p_schedule_id: string }
        Returns: Json
      }
      admin_customer_list: { Args: never; Returns: Json }
      admin_customer_records: { Args: never; Returns: Json }
      admin_finance_overview: { Args: never; Returns: Json }
      admin_missed_collections: { Args: never; Returns: Json }
      admin_plan_collection_run: {
        Args: {
          p_date: string
          p_driver_id: string
          p_route: string
          p_run_id?: string
          p_shipment_ids: string[]
        }
        Returns: string
      }
      admin_reports: {
        Args: { p_filters?: Json; p_from: string; p_to: string }
        Returns: Json
      }
      admin_reschedule_collection: {
        Args: { p_date: string; p_stop_id: string }
        Returns: Json
      }
      admin_staff_records: { Args: never; Returns: Json }
      admin_update_staff: {
        Args: { p_patch: Json; p_user_id: string }
        Returns: Json
      }
      admin_zone_stats: { Args: never; Returns: Json }
      allocate_finance_payment: {
        Args: {
          p_amount: number
          p_idempotency_key?: string
          p_invoice_id: string
          p_payment_id: string
        }
        Returns: Json
      }
      approve_collection_schedules: {
        Args: { p_ids?: string[] }
        Returns: Json
      }
      approve_finance_expense: {
        Args: { p_approved: boolean; p_expense_id: string; p_notes?: string }
        Returns: Json
      }
      arrive_driver_depot: {
        Args: { p_latitude?: number; p_longitude?: number; p_route_id: string }
        Returns: Json
      }
      arrive_driver_stop: {
        Args: {
          p_accuracy_m?: number
          p_latitude?: number
          p_longitude?: number
          p_stop_id: string
        }
        Returns: Json
      }
      assign_collection_run_driver: {
        Args: { p_driver_id: string; p_run_id: string; p_vehicle?: string }
        Returns: Json
      }
      assign_route_run: {
        Args: {
          p_driver_id: string
          p_route: string
          p_run_date: string
          p_run_type?: string
          p_vehicle?: string
        }
        Returns: Json
      }
      attach_shipment_to_run: {
        Args: { p_shipment_id: string }
        Returns: string
      }
      backfill_customers: { Args: never; Returns: Json }
      begin_driver_pickup: { Args: { p_shipment_id: string }; Returns: Json }
      build_customer_code: {
        Args: { p_joined: string; p_name: string; p_phone: string }
        Returns: string
      }
      bulk_update_shipments: {
        Args: {
          p_clear_schedule?: boolean
          p_collection_period_id?: string
          p_collection_schedule_id?: string
          p_ids: string[]
          p_status?: string
        }
        Returns: Json
      }
      canonical_route_name: { Args: { p_route: string }; Returns: string }
      check_and_log_failed_auth_attempt: {
        Args: { ip_address: string }
        Returns: boolean
      }
      claim_guest_bookings: { Args: never; Returns: Json }
      claim_route_collection: { Args: { p_shipment_id: string }; Returns: Json }
      clock_driver: {
        Args: { p_action: string; p_note?: string }
        Returns: Json
      }
      collection_dates_for_route: { Args: { p_route: string }; Returns: Json }
      collection_drivers: {
        Args: { p_date?: string }
        Returns: {
          driver_type: string
          email: string
          full_name: string
          id: string
          on_leave: boolean
          run_route: string
          stops_that_day: number
        }[]
      }
      publish_customer_notice: {
        Args: { p_notice_id: string; p_title: string; p_message: string; p_type: string }
        Returns: number
      }
      collection_payment_terms: {
        Args: { p_currency: string; p_method: string; p_total: number }
        Returns: Json
      }
      collection_period_summary: { Args: never; Returns: Json }
      collection_run_board: {
        Args: { p_include_done?: boolean }
        Returns: {
          collection_date: string
          country: string
          driver_name: string
          driver_run_id: string
          needs_contact: number
          route: string
          run_id: string
          shipment_count: number
          slots_chosen: number
          status: string
        }[]
      }
      company_financial_report: { Args: never; Returns: Json }
      complete_driver_depot_handover: {
        Args: { p_override_reason?: string; p_route_id: string }
        Returns: Json
      }
      complete_driver_handover: {
        Args: { p_customer_code?: string; p_notes?: string; p_stop_id: string }
        Returns: Json
      }
      complete_driver_pickup: {
        Args: {
          p_details_confirmed: boolean
          p_notes?: string
          p_stop_id: string
        }
        Returns: Json
      }
      complete_driver_run: { Args: { p_run_id: string }; Returns: Json }
      config_number: {
        Args: { p_default?: number; p_field: string; p_key: string }
        Returns: number
      }
      confirm_collection_slot: {
        Args: {
          p_end?: string
          p_flexible?: boolean
          p_shipment_id: string
          p_start?: string
        }
        Returns: Json
      }
      consume_ai_quota: {
        Args: {
          p_daily_limit?: number
          p_identity: string
          p_scope?: string
          p_short_limit?: number
          p_short_seconds?: number
        }
        Returns: Json
      }
      create_announcement:
        | {
            Args: {
              p_category: string
              p_content: string
              p_created_by: string
              p_expiry_date: string
              p_is_active: boolean
              p_title: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_category: string
              p_content: string
              p_created_by: string
              p_expiry_date: string
              p_is_active: boolean
              p_title: string
            }
            Returns: Json
          }
      create_customer_booking: { Args: { p: Json }; Returns: Json }
      create_customer_booking_before_oct7: { Args: { p: Json }; Returns: Json }
      create_customer_booking_legacy: { Args: { p: Json }; Returns: Json }
      create_customer_booking_v2: { Args: { p: Json }; Returns: Json }
      create_customer_booking_v3: { Args: { p: Json }; Returns: Json }
      create_driver_invoice:
        | {
            Args: {
              p_currency?: string
              p_discount?: number
              p_line_items: Json
              p_notes?: string
              p_stop_id: string
              p_tax_rate?: number
            }
            Returns: Json
          }
        | {
            Args: {
              p_amount_paid?: number
              p_confirm?: boolean
              p_currency?: string
              p_discount?: number
              p_line_items: Json
              p_notes?: string
              p_payment_method?: string
              p_stop_id: string
              p_tax_rate?: number
            }
            Returns: Json
          }
      create_public_booking: { Args: { p: Json }; Returns: Json }
      create_public_booking_before_oct7: { Args: { p: Json }; Returns: Json }
      create_shipment_delivery_note: {
        Args: { p_shipment_id: string }
        Returns: Json
      }
      customer_accounts: { Args: { p_customer_id?: string }; Returns: Json }
      customer_merge_report: { Args: never; Returns: Json }
      customer_statement: { Args: { p_customer_id: string }; Returns: Json }
      delete_announcement: { Args: { p_id: string }; Returns: boolean }
      delete_gallery_image: { Args: { p_id: string }; Returns: boolean }
      delete_invoice_payment: {
        Args: { p_payment_id: string; p_shipment_id: string }
        Returns: Json
      }
      discard_collection_schedule_drafts: {
        Args: { p_ids?: string[] }
        Returns: Json
      }
      dispatch_set_collection_slot: {
        Args: {
          p_end: string
          p_reason?: string
          p_shipment_id: string
          p_start: string
        }
        Returns: Json
      }
      driver_collection_detail: {
        Args: { p_shipment_id: string }
        Returns: Json
      }
      driver_collection_feed: {
        Args: { p_days?: number; p_start?: string }
        Returns: Json
      }
      driver_correct_goods_description: {
        Args: { p_correction: string; p_stop_id: string }
        Returns: Json
      }
      driver_country_matches: {
        Args: { p_country: string; p_metadata: Json; p_run_type: string }
        Returns: boolean
      }
      driver_delivery_load: { Args: { p_date?: string }; Returns: Json }
      driver_distance_km: {
        Args: { a_lat: number; a_lng: number; b_lat: number; b_lng: number }
        Returns: number
      }
      driver_invoice_status: {
        Args: { p_due: string; p_paid: number; p_total: number }
        Returns: string
      }
      driver_performance_summary: {
        Args: { p_days?: number; p_driver_id?: string }
        Returns: Json
      }
      driver_reoptimise_route: {
        Args: { p_reason?: string; p_run_id: string }
        Returns: Json
      }
      driver_route_collections: { Args: { p_date?: string }; Returns: Json }
      driver_run_for_date: { Args: { p_date?: string }; Returns: Json }
      elevate_to_admin: { Args: { admin_password: string }; Returns: boolean }
      email_identity_key: { Args: { p_email: string }; Returns: string }
      ensure_collection_run: {
        Args: {
          p_country?: string
          p_date: string
          p_route: string
          p_schedule_id?: string
        }
        Returns: string
      }
      ensure_collection_slot: {
        Args: { p_shipment_id: string }
        Returns: string
      }
      fail_driver_stop: {
        Args: { p_note?: string; p_reason: string; p_stop_id: string }
        Returns: Json
      }
      finance_customer_statement: {
        Args: { p_customer_id: string; p_from?: string; p_to?: string }
        Returns: Json
      }
      finance_next_number: {
        Args: { p_document_type: string }
        Returns: string
      }
      generate_collection_schedules: {
        Args: { p_from_date?: string; p_interval_days?: number }
        Returns: Json
      }
      get_active_announcements: { Args: never; Returns: Json[] }
      get_announcements: { Args: never; Returns: Json[] }
      get_app_configuration: { Args: never; Returns: Json }
      get_collection_schedules: {
        Args: never
        Returns: {
          approved: boolean
          approved_at: string | null
          approved_by: string | null
          areas: string[]
          collection_period_id: string | null
          country: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          generated_at: string | null
          generated_from_id: string | null
          id: string
          pickup_date: string
          pickup_on: string | null
          route: string
          schedule_name: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "collection_schedules"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_driver_performance: {
        Args: { driver_id_param: string }
        Returns: Json
      }
      get_gallery_images: { Args: never; Returns: Json[] }
      get_shipment_tracking_info: {
        Args: { tracking_num: string }
        Returns: Json
      }
      initialize_collection_schedules: {
        Args: { schedules: Json }
        Returns: boolean
      }
      insert_gallery_image: {
        Args: {
          p_alt: string
          p_caption: string
          p_category: string
          p_src: string
        }
        Returns: Json
      }
      invoice_numeric: { Args: { p_value: string }; Returns: number }
      invoice_paid_amount: { Args: { p_invoice: Json }; Returns: number }
      invoice_payments_with_ids: { Args: { p_invoice: Json }; Returns: Json }
      invoice_subtotal: { Args: { p_invoice: Json }; Returns: number }
      invoice_total: { Args: { p_invoice: Json }; Returns: number }
      is_admin: { Args: never; Returns: boolean }
      is_delivery_driver: { Args: never; Returns: boolean }
      is_dispatch_staff: { Args: never; Returns: boolean }
      is_finance_staff: { Args: never; Returns: boolean }
      is_full_admin: { Args: never; Returns: boolean }
      is_operations_admin: { Args: never; Returns: boolean }
      is_placeholder_route: { Args: { p_name: string }; Returns: boolean }
      is_staff_member: { Args: never; Returns: boolean }
      is_user_admin: { Args: { user_id: string }; Returns: boolean }
      issue_shipment_invoice: {
        Args: { p_invoice?: Json; p_shipment_id: string }
        Returns: Json
      }
      log_tracking_access: {
        Args: { tracking_num: string }
        Returns: undefined
      }
      lookup_delivery_shipment: {
        Args: { p_reference: string; p_seal_code?: string }
        Returns: Json
      }
      make_admin: { Args: { user_email: string }; Returns: boolean }
      make_driver_stop_next: { Args: { p_stop_id: string }; Returns: Json }
      mark_collection_customer_informed: {
        Args: { p_note?: string; p_shipment_id: string; p_via: string }
        Returns: Json
      }
      mark_payment_received: {
        Args: { p_notes?: string; p_payment_id: string }
        Returns: Json
      }
      match_collection_schedule: {
        Args: { p_city: string; p_country: string; p_postcode: string }
        Returns: {
          approved: boolean
          approved_at: string | null
          approved_by: string | null
          areas: string[]
          collection_period_id: string | null
          country: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          generated_at: string | null
          generated_from_id: string | null
          id: string
          pickup_date: string
          pickup_on: string | null
          route: string
          schedule_name: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "collection_schedules"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      next_customer_code: { Args: { p_name: string }; Returns: string }
      next_customer_reference: { Args: { p_name: string }; Returns: string }
      normalise_seal_code: { Args: { p_code: string }; Returns: string }
      operations_report: {
        Args: { p_from?: string; p_period_id?: string; p_to?: string }
        Returns: Json
      }
      optimize_driver_route: {
        Args: { p_reason?: string; p_run_id: string }
        Returns: Json
      }
      parse_schedule_date: { Args: { p_text: string }; Returns: string }
      period_delivery_notes: { Args: { p_period_id: string }; Returns: Json }
      period_schedules: { Args: { p_period_id: string }; Returns: Json }
      phone_identity_key: { Args: { p_phone: string }; Returns: string }
      post_finance_journal: { Args: { p_journal_id: string }; Returns: Json }
      process_collection_scan: {
        Args: {
          p_amount_received?: number
          p_notes?: string
          p_payment_result?: string
          p_qr_token: string
        }
        Returns: Json
      }
      process_driver_stop_scan: {
        Args: {
          p_amount_received?: number
          p_notes?: string
          p_payment_result?: string
          p_qr_token: string
          p_stop_id: string
        }
        Returns: Json
      }
      queue_collection_slot_reminders: { Args: never; Returns: number }
      reassign_run_driver: {
        Args: { p_driver_id: string; p_run_id: string }
        Returns: Json
      }
      reassign_shipments_to_route: {
        Args: { p_collection_schedule_id?: string; p_ids: string[] }
        Returns: Json
      }
      record_invoice_payment: {
        Args: { p: Json; p_shipment_id: string }
        Returns: Json
      }
      record_shipment_seals: {
        Args: {
          p_condition?: string
          p_notes?: string
          p_photo_path?: string
          p_seal_codes?: string[]
          p_seal_count?: number
          p_seals_used: boolean
          p_stop_id: string
        }
        Returns: Json
      }
      refresh_finance_anomalies: { Args: never; Returns: number }
      register_driver_proof: {
        Args: {
          p_id: string
          p_proof_type: string
          p_shipment_id: string
          p_stop_id: string
          p_storage_path: string
        }
        Returns: Json
      }
      release_route_collection: {
        Args: { p_reason?: string; p_shipment_id: string }
        Returns: Json
      }
      remove_area_from_route: {
        Args: { area_name: string; route_name: string }
        Returns: boolean
      }
      remove_collection_route: {
        Args: { route_name: string }
        Returns: boolean
      }
      remove_delivery_load_item: {
        Args: { p_reason?: string; p_stop_id: string }
        Returns: Json
      }
      remove_route_collection_date: { Args: { p_id: string }; Returns: Json }
      remove_run_stop: { Args: { p_stop_id: string }; Returns: Json }
      reorder_driver_stops: {
        Args: { p_run_id: string; p_stop_ids: string[] }
        Returns: Json
      }
      reorder_run_stop: {
        Args: { p_direction: string; p_stop_id: string }
        Returns: Json
      }
      report_item_label: { Args: { p_description: string }; Returns: string }
      report_periods: { Args: never; Returns: Json }
      reprice_booking_items: {
        Args: { p: Json; p_previous: Json }
        Returns: Json
      }
      request_driver_reschedule: {
        Args: {
          p_note?: string
          p_option: string
          p_requested_for?: string
          p_stop_id: string
        }
        Returns: Json
      }
      resolve_customer: {
        Args: {
          p_address?: string
          p_city?: string
          p_country?: string
          p_email?: string
          p_name?: string
          p_phone?: string
          p_postcode?: string
          p_profile_id?: string
        }
        Returns: string
      }
      respond_custom_quote: {
        Args: {
          p_action: string
          p_amount?: number
          p_currency?: string
          p_notes?: string
          p_quote_id: string
          p_valid_until?: string
        }
        Returns: Json
      }
      review_payment_proof: {
        Args: {
          p_approved: boolean
          p_finance_notes?: string
          p_proof_id: string
        }
        Returns: Json
      }
      route_collection_calendar: { Args: { p_country?: string }; Returns: Json }
      run_compliance_retention_cleanup: { Args: never; Returns: Json }
      save_driver_collection: {
        Args: { p_invoice: Json; p_stop_id: string; p_submission_id: string }
        Returns: Json
      }
      save_shipment_invoice: {
        Args: { p_invoice: Json; p_shipment_id: string }
        Returns: Json
      }
      save_staff_invoice: {
        Args: { p_invoice: Json; p_sender: Json; p_shipment_id: string }
        Returns: Json
      }
      save_staff_shipment_details: {
        Args: { p_extra?: Json; p_patch: Json; p_shipment_id: string }
        Returns: Json
      }
      scan_driver_package: {
        Args: {
          p_latitude?: number
          p_longitude?: number
          p_override_reason?: string
          p_package_code: string
          p_scan_type?: string
          p_stop_id?: string
        }
        Returns: Json
      }
      scan_driver_package_for_country: {
        Args: {
          p_country: string
          p_latitude?: number
          p_longitude?: number
          p_package_code: string
          p_scan_type?: string
          p_stop_id?: string
        }
        Returns: Json
      }
      schedule_date_text: { Args: { p_on: string }; Returns: string }
      search_driver_packages: {
        Args: { p_limit?: number; p_query: string }
        Returns: Json
      }
      search_driver_packages_for_country: {
        Args: { p_country: string; p_limit?: number; p_query: string }
        Returns: Json
      }
      set_booking_delivery_method: {
        Args: { p_depot_id?: string; p_method: string; p_shipment_id: string }
        Returns: Json
      }
      set_driver_break: { Args: { p_minutes?: number }; Returns: Json }
      set_driver_presence: {
        Args: {
          p_accuracy_m?: number
          p_active_route_id?: string
          p_current_stop_id?: string
          p_latitude?: number
          p_longitude?: number
          p_status: string
        }
        Returns: Json
      }
      set_invoice_payment_status: {
        Args: { p?: Json; p_shipment_id: string; p_status: string }
        Returns: Json
      }
      set_payment_reconciled: {
        Args: { p_notes?: string; p_payment_id: string; p_reconciled: boolean }
        Returns: Json
      }
      set_records_deleted: {
        Args: { p_deleted?: boolean; p_ids: string[]; p_table: string }
        Returns: Json
      }
      set_route_collection_date: {
        Args: {
          p_note?: string
          p_period_id: string
          p_pickup_on: string
          p_published?: boolean
          p_schedule_id: string
        }
        Returns: Json
      }
      set_shipment_address_verification: {
        Args: {
          p_latitude?: number
          p_longitude?: number
          p_shipment_id: string
          p_verified?: boolean
          p_which: string
        }
        Returns: Json
      }
      set_shipment_invoice_deleted: {
        Args: { p_deleted?: boolean; p_shipment_id: string }
        Returns: Json
      }
      set_shipment_pickup_point: {
        Args: { p_latitude: number; p_longitude: number; p_shipment_id: string }
        Returns: undefined
      }
      shipment_collection_date: {
        Args: { p_metadata: Json; p_schedule_id: string }
        Returns: string
      }
      shipment_goods_summary: {
        Args: { p_goods: string; p_metadata: Json }
        Returns: string
      }
      shipments_booked_on: {
        Args: { p_pickup_on: string; p_schedule_id: string }
        Returns: number
      }
      start_collection_route: {
        Args: {
          p_date?: string
          p_route_name: string
          p_shipment_ids: string[]
        }
        Returns: Json
      }
      start_driver_return_to_depot: {
        Args: { p_route_id: string }
        Returns: Json
      }
      start_driver_run: { Args: { p_run_id: string }; Returns: Json }
      sweep_collected_to_warehouse: {
        Args: { p_force?: boolean }
        Returns: Json
      }
      sweep_warehouse_to_enroute: {
        Args: { p_days?: number; p_force?: boolean }
        Returns: Json
      }
      sync_driver_invoice_from_shipment: {
        Args: { p_invoice: Json; p_shipment_id: string }
        Returns: string
      }
      transition_driver_stop: {
        Args: { p_next_status: string; p_stop_id: string }
        Returns: Json
      }
      update_admin_password: {
        Args: { current_password: string; new_password: string }
        Returns: boolean
      }
      update_customer_receiver: {
        Args: { p: Json; p_shipment_id: string }
        Returns: Json
      }
      update_customer_record: {
        Args: { p: Json; p_customer_id: string }
        Returns: Json
      }
      update_customer_shipment: {
        Args: { p: Json; p_shipment_id: string }
        Returns: Json
      }
      update_driver_live_location: {
        Args: { p_accuracy_m?: number; p_latitude: number; p_longitude: number }
        Returns: Json
      }
      update_driver_operational_location: {
        Args: {
          p_accuracy_m?: number
          p_latitude: number
          p_longitude: number
          p_route_id?: string
          p_speed_mps?: number
        }
        Returns: boolean
      }
      update_driver_performance_metrics: {
        Args: { driver_id_param: string }
        Returns: Json
      }
      update_gallery_image: {
        Args: {
          p_alt: string
          p_caption: string
          p_category: string
          p_id: string
          p_src: string
        }
        Returns: Json
      }
      update_route_date: {
        Args: { new_date: string; route_name: string }
        Returns: boolean
      }
      verify_delivery_note: {
        Args: { p_approved: boolean; p_note_id: string; p_notes?: string }
        Returns: Json
      }
      verify_driver_stop_code: {
        Args: { p_code: string; p_stop_id: string }
        Returns: Json
      }
      verify_driver_stop_qr: {
        Args: { p_qr_token: string; p_stop_id: string }
        Returns: Json
      }
      verify_mfa_login: {
        Args: { token: string; user_id: string }
        Returns: boolean
      }
      verify_shipment_invoice: {
        Args: { p_note?: string; p_shipment_id: string; p_verified?: boolean }
        Returns: Json
      }
    }
    Enums: {
      custom_quote_status:
        | "pending"
        | "reviewed"
        | "quoted"
        | "accepted"
        | "rejected"
        | "paid"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      custom_quote_status: [
        "pending",
        "reviewed",
        "quoted",
        "accepted",
        "rejected",
        "paid",
      ],
    },
  },
} as const
