export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      audit_events: {
        Row: {
          actor_id: string | null;
          changes: NonNullable<Json>;
          id: number;
          occurred_at: string;
          operation: string;
          operation_id: string;
          project_id: string | null;
          reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          changes?: NonNullable<Json>;
          id?: never;
          occurred_at?: string;
          operation: string;
          operation_id: string;
          project_id?: string | null;
          reason?: string | null;
        };
        Update: {
          actor_id?: string | null;
          changes?: NonNullable<Json>;
          id?: never;
          occurred_at?: string;
          operation?: string;
          operation_id?: string;
          project_id?: string | null;
          reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "audit_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audit_events_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      contract_change_files: {
        Row: {
          change_id: string;
          created_at: string;
          id: string;
          kind: string;
          name: string;
          path: string;
          project_id: string;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          change_id: string;
          created_at?: string;
          id: string;
          kind: string;
          name: string;
          path: string;
          project_id: string;
          uploaded_by?: string | null;
        };
        Update: {
          change_id?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          name?: string;
          path?: string;
          project_id?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "contract_change_files_change_id_project_id_fkey";
            columns: ["change_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contract_changes";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "contract_change_files_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      contract_changes: {
        Row: {
          activated_at: string | null;
          activated_name: string | null;
          added: NonNullable<Json>;
          base_version_id: string;
          created_at: string;
          created_by: string | null;
          created_name: string;
          doc_date: string | null;
          draft_version: number;
          duration_days: number | null;
          edits: NonNullable<Json>;
          effective_date: string | null;
          id: string;
          kind: string;
          number: string;
          official_value: number | null;
          project_id: string;
          reason: string;
          recorded_at: string | null;
          seq: number;
          source_id: string | null;
          status: string;
          targets: Json | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          activated_at?: string | null;
          activated_name?: string | null;
          added?: NonNullable<Json>;
          base_version_id: string;
          created_at?: string;
          created_by?: string | null;
          created_name: string;
          doc_date?: string | null;
          draft_version?: number;
          duration_days?: number | null;
          edits?: NonNullable<Json>;
          effective_date?: string | null;
          id: string;
          kind: string;
          number?: string;
          official_value?: number | null;
          project_id: string;
          reason?: string;
          recorded_at?: string | null;
          seq: number;
          source_id?: string | null;
          status?: string;
          targets?: Json | null;
          updated_at?: string;
        };
        Update: {
          activated_at?: string | null;
          activated_name?: string | null;
          added?: NonNullable<Json>;
          base_version_id?: string;
          created_at?: string;
          created_by?: string | null;
          created_name?: string;
          doc_date?: string | null;
          draft_version?: number;
          duration_days?: number | null;
          edits?: NonNullable<Json>;
          effective_date?: string | null;
          id?: string;
          kind?: string;
          number?: string;
          official_value?: number | null;
          project_id?: string;
          reason?: string;
          recorded_at?: string | null;
          seq?: number;
          source_id?: string | null;
          status?: string;
          targets?: Json | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contract_changes_base_version_id_project_id_fkey";
            columns: ["base_version_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contract_versions";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "contract_changes_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contract_changes_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contract_changes_source_id_project_id_fkey";
            columns: ["source_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contract_changes";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      contract_rounding_rules: {
        Row: {
          basis: string | null;
          contract_version_id: string;
          created_at: string;
          created_by: string | null;
          created_name: string;
          id: string;
          method: string | null;
          project_id: string;
          reason: string | null;
          revision_no: number;
          unit: number | null;
        };
        ComputedFields: never;
        Insert: {
          basis?: string | null;
          contract_version_id: string;
          created_at?: string;
          created_by?: string | null;
          created_name: string;
          id: string;
          method?: string | null;
          project_id: string;
          reason?: string | null;
          revision_no: number;
          unit?: number | null;
        };
        Update: {
          basis?: string | null;
          contract_version_id?: string;
          created_at?: string;
          created_by?: string | null;
          created_name?: string;
          id?: string;
          method?: string | null;
          project_id?: string;
          reason?: string | null;
          revision_no?: number;
          unit?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "contract_rounding_rules_contract_version_id_project_id_fkey";
            columns: ["contract_version_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contract_versions";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "contract_rounding_rules_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contract_rounding_rules_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      contract_versions: {
        Row: {
          activated_at: string | null;
          activated_by: string | null;
          change_id: string | null;
          contract_id: string;
          created_at: string;
          document_date: string | null;
          document_number: string | null;
          effective_date: string | null;
          end_date: string | null;
          id: string;
          label: string;
          official_value: number | null;
          project_id: string;
          rab_revision: number;
          start_date: string | null;
          status: Database["public"]["Enums"]["contract_version_status"];
          tax_label: string;
          tax_rate: number | null;
          updated_at: string;
          version_no: number;
        };
        ComputedFields: never;
        Insert: {
          activated_at?: string | null;
          activated_by?: string | null;
          change_id?: string | null;
          contract_id: string;
          created_at?: string;
          document_date?: string | null;
          document_number?: string | null;
          effective_date?: string | null;
          end_date?: string | null;
          id?: string;
          label?: string;
          official_value?: number | null;
          project_id: string;
          rab_revision?: number;
          start_date?: string | null;
          status?: Database["public"]["Enums"]["contract_version_status"];
          tax_label?: string;
          tax_rate?: number | null;
          updated_at?: string;
          version_no: number;
        };
        Update: {
          activated_at?: string | null;
          activated_by?: string | null;
          change_id?: string | null;
          contract_id?: string;
          created_at?: string;
          document_date?: string | null;
          document_number?: string | null;
          effective_date?: string | null;
          end_date?: string | null;
          id?: string;
          label?: string;
          official_value?: number | null;
          project_id?: string;
          rab_revision?: number;
          start_date?: string | null;
          status?: Database["public"]["Enums"]["contract_version_status"];
          tax_label?: string;
          tax_rate?: number | null;
          updated_at?: string;
          version_no?: number;
        };
        Relationships: [
          {
            foreignKeyName: "contract_versions_activated_by_fkey";
            columns: ["activated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contract_versions_change_fkey";
            columns: ["change_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contract_changes";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "contract_versions_contract_id_project_id_fkey";
            columns: ["contract_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contracts";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      contracts: {
        Row: {
          agency: string | null;
          consultant: string | null;
          contractor: string | null;
          created_at: string;
          fiscal_year: number | null;
          id: string;
          location: string | null;
          project_id: string;
          revision: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          agency?: string | null;
          consultant?: string | null;
          contractor?: string | null;
          created_at?: string;
          fiscal_year?: number | null;
          id?: string;
          location?: string | null;
          project_id: string;
          revision?: number;
          updated_at?: string;
        };
        Update: {
          agency?: string | null;
          consultant?: string | null;
          contractor?: string | null;
          created_at?: string;
          fiscal_year?: number | null;
          id?: string;
          location?: string | null;
          project_id?: string;
          revision?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contracts_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: true;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      daily_contributions: {
        Row: {
          author_id: string | null;
          author_name: string;
          created_at: string;
          description: string;
          id: string;
          location: string;
          project_id: string;
          revision_id: string;
          updated_at: string;
          version: number;
          volume: number | null;
          work_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          author_name: string;
          created_at?: string;
          description?: string;
          id: string;
          location?: string;
          project_id: string;
          revision_id: string;
          updated_at?: string;
          version?: number;
          volume?: number | null;
          work_item_id: string;
        };
        Update: {
          author_id?: string | null;
          author_name?: string;
          created_at?: string;
          description?: string;
          id?: string;
          location?: string;
          project_id?: string;
          revision_id?: string;
          updated_at?: string;
          version?: number;
          volume?: number | null;
          work_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "daily_contributions_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "daily_contributions_revision_id_project_id_fkey";
            columns: ["revision_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "daily_revisions";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "daily_contributions_work_item_id_project_id_fkey";
            columns: ["work_item_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "work_items";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      daily_issues: {
        Row: {
          impact: string;
          location: string;
          position: number;
          problem: string;
          project_id: string;
          revision_id: string;
          solution: string;
          status: string | null;
        };
        ComputedFields: never;
        Insert: {
          impact?: string;
          location?: string;
          position: number;
          problem?: string;
          project_id: string;
          revision_id: string;
          solution?: string;
          status?: string | null;
        };
        Update: {
          impact?: string;
          location?: string;
          position?: number;
          problem?: string;
          project_id?: string;
          revision_id?: string;
          solution?: string;
          status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "daily_issues_revision_id_project_id_fkey";
            columns: ["revision_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "daily_revisions";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      daily_materials: {
        Row: {
          name: string;
          position: number;
          project_id: string;
          quantity: number | null;
          reason: string;
          revision_id: string;
          status: string | null;
          unit: string;
        };
        ComputedFields: never;
        Insert: {
          name?: string;
          position: number;
          project_id: string;
          quantity?: number | null;
          reason?: string;
          revision_id: string;
          status?: string | null;
          unit?: string;
        };
        Update: {
          name?: string;
          position?: number;
          project_id?: string;
          quantity?: number | null;
          reason?: string;
          revision_id?: string;
          status?: string | null;
          unit?: string;
        };
        Relationships: [
          {
            foreignKeyName: "daily_materials_revision_id_project_id_fkey";
            columns: ["revision_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "daily_revisions";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      daily_notes: {
        Row: {
          author_id: string | null;
          author_name: string;
          body: string;
          created_at: string;
          id: string;
          project_id: string;
          revision_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          author_name: string;
          body: string;
          created_at?: string;
          id: string;
          project_id: string;
          revision_id: string;
        };
        Update: {
          author_id?: string | null;
          author_name?: string;
          body?: string;
          created_at?: string;
          id?: string;
          project_id?: string;
          revision_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "daily_notes_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "daily_notes_revision_id_project_id_fkey";
            columns: ["revision_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "daily_revisions";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      daily_photos: {
        Row: {
          accuracy_m: number | null;
          caption: string;
          contribution_id: string;
          created_at: string;
          id: string;
          latitude: number | null;
          location_source: string | null;
          longitude: number | null;
          name: string;
          path: string;
          project_id: string;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          accuracy_m?: number | null;
          caption?: string;
          contribution_id: string;
          created_at?: string;
          id: string;
          latitude?: number | null;
          location_source?: string | null;
          longitude?: number | null;
          name: string;
          path: string;
          project_id: string;
          uploaded_by?: string | null;
        };
        Update: {
          accuracy_m?: number | null;
          caption?: string;
          contribution_id?: string;
          created_at?: string;
          id?: string;
          latitude?: number | null;
          location_source?: string | null;
          longitude?: number | null;
          name?: string;
          path?: string;
          project_id?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "daily_photos_contribution_id_project_id_fkey";
            columns: ["contribution_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "daily_contributions";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "daily_photos_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      daily_reports: {
        Row: {
          approved_revision_id: string | null;
          contract_version_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          project_id: string;
          report_date: string;
          report_no: number;
        };
        ComputedFields: never;
        Insert: {
          approved_revision_id?: string | null;
          contract_version_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          project_id: string;
          report_date: string;
          report_no: number;
        };
        Update: {
          approved_revision_id?: string | null;
          contract_version_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          project_id?: string;
          report_date?: string;
          report_no?: number;
        };
        Relationships: [
          {
            foreignKeyName: "daily_reports_approved_fkey";
            columns: ["approved_revision_id", "id"];
            isOneToOne: false;
            referencedRelation: "daily_revisions";
            referencedColumns: ["id", "report_id"];
          },
          {
            foreignKeyName: "daily_reports_contract_version_id_project_id_fkey";
            columns: ["contract_version_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contract_versions";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "daily_reports_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "daily_reports_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      daily_revisions: {
        Row: {
          closed_as: string | null;
          closed_reason: string | null;
          condition: string | null;
          condition_reason: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decided_name: string | null;
          has_issue: boolean | null;
          has_material: boolean | null;
          id: string;
          notes: string;
          project_id: string;
          recap_version: number;
          report_id: string;
          revision_no: number;
          revision_reason: string | null;
          self_approval_reason: string | null;
          status: Database["public"]["Enums"]["daily_status"];
          submitted_at: string | null;
          submitted_by: string | null;
          submitted_name: string | null;
          updated_at: string;
          work_end: string | null;
          work_start: string | null;
        };
        ComputedFields: never;
        Insert: {
          closed_as?: string | null;
          closed_reason?: string | null;
          condition?: string | null;
          condition_reason?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decided_name?: string | null;
          has_issue?: boolean | null;
          has_material?: boolean | null;
          id?: string;
          notes?: string;
          project_id: string;
          recap_version?: number;
          report_id: string;
          revision_no?: number;
          revision_reason?: string | null;
          self_approval_reason?: string | null;
          status?: Database["public"]["Enums"]["daily_status"];
          submitted_at?: string | null;
          submitted_by?: string | null;
          submitted_name?: string | null;
          updated_at?: string;
          work_end?: string | null;
          work_start?: string | null;
        };
        Update: {
          closed_as?: string | null;
          closed_reason?: string | null;
          condition?: string | null;
          condition_reason?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decided_name?: string | null;
          has_issue?: boolean | null;
          has_material?: boolean | null;
          id?: string;
          notes?: string;
          project_id?: string;
          recap_version?: number;
          report_id?: string;
          revision_no?: number;
          revision_reason?: string | null;
          self_approval_reason?: string | null;
          status?: Database["public"]["Enums"]["daily_status"];
          submitted_at?: string | null;
          submitted_by?: string | null;
          submitted_name?: string | null;
          updated_at?: string;
          work_end?: string | null;
          work_start?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "daily_revisions_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "daily_revisions_report_id_project_id_fkey";
            columns: ["report_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "daily_reports";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "daily_revisions_submitted_by_fkey";
            columns: ["submitted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      daily_weather: {
        Row: {
          condition: string;
          end_time: string | null;
          period: string;
          project_id: string;
          revision_id: string;
          start_time: string | null;
        };
        ComputedFields: never;
        Insert: {
          condition: string;
          end_time?: string | null;
          period: string;
          project_id: string;
          revision_id: string;
          start_time?: string | null;
        };
        Update: {
          condition?: string;
          end_time?: string | null;
          period?: string;
          project_id?: string;
          revision_id?: string;
          start_time?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "daily_weather_revision_id_project_id_fkey";
            columns: ["revision_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "daily_revisions";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      daily_workforce: {
        Row: {
          headcount: number;
          project_id: string;
          revision_id: string;
          role_id: string;
        };
        ComputedFields: never;
        Insert: {
          headcount: number;
          project_id: string;
          revision_id: string;
          role_id: string;
        };
        Update: {
          headcount?: number;
          project_id?: string;
          revision_id?: string;
          role_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "daily_workforce_revision_id_project_id_fkey";
            columns: ["revision_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "daily_revisions";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      document_settings: {
        Row: {
          content: NonNullable<Json>;
          kind: Database["public"]["Enums"]["document_kind"];
          project_id: string;
          revision: number;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          content: NonNullable<Json>;
          kind: Database["public"]["Enums"]["document_kind"];
          project_id: string;
          revision?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          content?: NonNullable<Json>;
          kind?: Database["public"]["Enums"]["document_kind"];
          project_id?: string;
          revision?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "document_settings_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "document_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      item_versions: {
        Row: {
          code: string;
          code_key: string | null;
          contract_version_id: string;
          description: string;
          kind: Database["public"]["Enums"]["rab_kind"];
          parent_item_id: string | null;
          position: number;
          project_id: string;
          unit: string | null;
          unit_price: number | null;
          volume: number | null;
          work_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          code_key?: never;
          contract_version_id: string;
          description: string;
          kind: Database["public"]["Enums"]["rab_kind"];
          parent_item_id?: string | null;
          position: number;
          project_id: string;
          unit?: string | null;
          unit_price?: number | null;
          volume?: number | null;
          work_item_id: string;
        };
        Update: {
          code?: string;
          code_key?: never;
          contract_version_id?: string;
          description?: string;
          kind?: Database["public"]["Enums"]["rab_kind"];
          parent_item_id?: string | null;
          position?: number;
          project_id?: string;
          unit?: string | null;
          unit_price?: number | null;
          volume?: number | null;
          work_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "item_versions_contract_version_id_parent_item_id_fkey";
            columns: ["contract_version_id", "parent_item_id"];
            isOneToOne: false;
            referencedRelation: "item_versions";
            referencedColumns: ["contract_version_id", "work_item_id"];
          },
          {
            foreignKeyName: "item_versions_contract_version_id_project_id_fkey";
            columns: ["contract_version_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contract_versions";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "item_versions_work_item_id_project_id_fkey";
            columns: ["work_item_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "work_items";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      measured_items: {
        Row: {
          approval_id: string;
          daily_volume: number;
          measured_volume: number | null;
          project_id: string;
          reason: string;
          work_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          approval_id: string;
          daily_volume: number;
          measured_volume?: number | null;
          project_id: string;
          reason?: string;
          work_item_id: string;
        };
        Update: {
          approval_id?: string;
          daily_volume?: number;
          measured_volume?: number | null;
          project_id?: string;
          reason?: string;
          work_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "measured_items_approval_id_project_id_fkey";
            columns: ["approval_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "measurement_approvals";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "measured_items_work_item_id_project_id_fkey";
            columns: ["work_item_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "work_items";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      measurement_allocations: {
        Row: {
          approval_id: string;
          month_no: number;
          project_id: string;
          volume: number;
          work_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          approval_id: string;
          month_no: number;
          project_id: string;
          volume: number;
          work_item_id: string;
        };
        Update: {
          approval_id?: string;
          month_no?: number;
          project_id?: string;
          volume?: number;
          work_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "measurement_allocations_approval_id_project_id_fkey";
            columns: ["approval_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "measurement_approvals";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "measurement_allocations_approval_id_work_item_id_fkey";
            columns: ["approval_id", "work_item_id"];
            isOneToOne: false;
            referencedRelation: "measured_items";
            referencedColumns: ["approval_id", "work_item_id"];
          },
        ];
      };
      measurement_approvals: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          approved_name: string | null;
          contract_version_id: string | null;
          created_at: string;
          draft_version: number;
          id: string;
          measured_by: string | null;
          measured_name: string | null;
          period_id: string;
          plan_id: string | null;
          project_id: string;
          revision_reason: string | null;
          self_approval_reason: string | null;
          updated_at: string;
          version_no: number;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          approved_name?: string | null;
          contract_version_id?: string | null;
          created_at?: string;
          draft_version?: number;
          id?: string;
          measured_by?: string | null;
          measured_name?: string | null;
          period_id: string;
          plan_id?: string | null;
          project_id: string;
          revision_reason?: string | null;
          self_approval_reason?: string | null;
          updated_at?: string;
          version_no: number;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          approved_name?: string | null;
          contract_version_id?: string | null;
          created_at?: string;
          draft_version?: number;
          id?: string;
          measured_by?: string | null;
          measured_name?: string | null;
          period_id?: string;
          plan_id?: string | null;
          project_id?: string;
          revision_reason?: string | null;
          self_approval_reason?: string | null;
          updated_at?: string;
          version_no?: number;
        };
        Relationships: [
          {
            foreignKeyName: "measurement_approvals_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "measurement_approvals_contract_version_id_project_id_fkey";
            columns: ["contract_version_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contract_versions";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "measurement_approvals_measured_by_fkey";
            columns: ["measured_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "measurement_approvals_period_id_project_id_fkey";
            columns: ["period_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "measurement_periods";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "measurement_approvals_plan_id_project_id_fkey";
            columns: ["plan_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      measurement_evidence: {
        Row: {
          approval_id: string;
          created_at: string;
          id: string;
          name: string;
          path: string;
          project_id: string;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          approval_id: string;
          created_at?: string;
          id: string;
          name: string;
          path: string;
          project_id: string;
          uploaded_by?: string | null;
        };
        Update: {
          approval_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          path?: string;
          project_id?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "measurement_evidence_approval_id_project_id_fkey";
            columns: ["approval_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "measurement_approvals";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "measurement_evidence_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      measurement_periods: {
        Row: {
          active_approval_id: string | null;
          created_at: string;
          id: string;
          period_end: string;
          period_start: string;
          project_id: string;
          week_no: number;
        };
        ComputedFields: never;
        Insert: {
          active_approval_id?: string | null;
          created_at?: string;
          id?: string;
          period_end: string;
          period_start: string;
          project_id: string;
          week_no: number;
        };
        Update: {
          active_approval_id?: string | null;
          created_at?: string;
          id?: string;
          period_end?: string;
          period_start?: string;
          project_id?: string;
          week_no?: number;
        };
        Relationships: [
          {
            foreignKeyName: "measurement_active_fkey";
            columns: ["active_approval_id", "id"];
            isOneToOne: false;
            referencedRelation: "measurement_approvals";
            referencedColumns: ["id", "period_id"];
          },
          {
            foreignKeyName: "measurement_periods_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      measurement_sources: {
        Row: {
          approval_id: string;
          project_id: string;
          report_date: string;
          revision_id: string;
        };
        ComputedFields: never;
        Insert: {
          approval_id: string;
          project_id: string;
          report_date: string;
          revision_id: string;
        };
        Update: {
          approval_id?: string;
          project_id?: string;
          report_date?: string;
          revision_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "measurement_sources_approval_id_project_id_fkey";
            columns: ["approval_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "measurement_approvals";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "measurement_sources_revision_id_project_id_fkey";
            columns: ["revision_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "daily_revisions";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      measurement_version_parts: {
        Row: {
          approval_id: string;
          contract_version_id: string;
          project_id: string;
          volume: number;
          work_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          approval_id: string;
          contract_version_id: string;
          project_id: string;
          volume: number;
          work_item_id: string;
        };
        Update: {
          approval_id?: string;
          contract_version_id?: string;
          project_id?: string;
          volume?: number;
          work_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "measurement_version_parts_approval_id_project_id_fkey";
            columns: ["approval_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "measurement_approvals";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "measurement_version_parts_approval_id_work_item_id_fkey";
            columns: ["approval_id", "work_item_id"];
            isOneToOne: false;
            referencedRelation: "measured_items";
            referencedColumns: ["approval_id", "work_item_id"];
          },
          {
            foreignKeyName: "measurement_version_parts_contract_version_id_project_id_fkey";
            columns: ["contract_version_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contract_versions";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      monthly_recap_sources: {
        Row: {
          approval_id: string;
          project_id: string;
          recap_id: string;
        };
        ComputedFields: never;
        Insert: {
          approval_id: string;
          project_id: string;
          recap_id: string;
        };
        Update: {
          approval_id?: string;
          project_id?: string;
          recap_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "monthly_recap_sources_approval_id_project_id_fkey";
            columns: ["approval_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "measurement_approvals";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "monthly_recap_sources_recap_id_project_id_fkey";
            columns: ["recap_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "monthly_recaps";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      monthly_recaps: {
        Row: {
          contract_version_id: string;
          id: string;
          issued_at: string;
          issued_by: string | null;
          issued_name: string;
          month_no: number;
          period_end: string;
          period_start: string;
          project_id: string;
          revision_reason: string | null;
          version_no: number;
        };
        ComputedFields: never;
        Insert: {
          contract_version_id: string;
          id: string;
          issued_at?: string;
          issued_by?: string | null;
          issued_name: string;
          month_no: number;
          period_end: string;
          period_start: string;
          project_id: string;
          revision_reason?: string | null;
          version_no: number;
        };
        Update: {
          contract_version_id?: string;
          id?: string;
          issued_at?: string;
          issued_by?: string | null;
          issued_name?: string;
          month_no?: number;
          period_end?: string;
          period_start?: string;
          project_id?: string;
          revision_reason?: string | null;
          version_no?: number;
        };
        Relationships: [
          {
            foreignKeyName: "monthly_recaps_contract_version_id_project_id_fkey";
            columns: ["contract_version_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contract_versions";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "monthly_recaps_issued_by_fkey";
            columns: ["issued_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "monthly_recaps_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      plan_targets: {
        Row: {
          plan_id: string;
          project_id: string;
          proportion: number;
          week: number;
          work_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          plan_id: string;
          project_id: string;
          proportion: number;
          week: number;
          work_item_id: string;
        };
        Update: {
          plan_id?: string;
          project_id?: string;
          proportion?: number;
          week?: number;
          work_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "plan_targets_plan_id_project_id_fkey";
            columns: ["plan_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      plans: {
        Row: {
          basis: Json | null;
          contract_version_id: string;
          created_at: string;
          frozen_at: string | null;
          frozen_by: string | null;
          id: string;
          label: string;
          project_id: string;
          rab_revision: number;
          revision: number;
          status: Database["public"]["Enums"]["plan_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          basis?: Json | null;
          contract_version_id: string;
          created_at?: string;
          frozen_at?: string | null;
          frozen_by?: string | null;
          id?: string;
          label?: string;
          project_id: string;
          rab_revision?: number;
          revision?: number;
          status?: Database["public"]["Enums"]["plan_status"];
          updated_at?: string;
        };
        Update: {
          basis?: Json | null;
          contract_version_id?: string;
          created_at?: string;
          frozen_at?: string | null;
          frozen_by?: string | null;
          id?: string;
          label?: string;
          project_id?: string;
          rab_revision?: number;
          revision?: number;
          status?: Database["public"]["Enums"]["plan_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "plans_contract_version_id_project_id_fkey";
            columns: ["contract_version_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contract_versions";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "plans_frozen_by_fkey";
            columns: ["frozen_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          full_name: string;
          id: string;
          is_admin: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          full_name: string;
          id: string;
          is_admin?: boolean;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          full_name?: string;
          id?: string;
          is_admin?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      project_members: {
        Row: {
          active_from: string;
          active_until: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          is_pic: boolean;
          project_id: string;
          role: Database["public"]["Enums"]["project_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          active_from: string;
          active_until?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_pic?: boolean;
          project_id: string;
          role: Database["public"]["Enums"]["project_role"];
          user_id: string;
        };
        Update: {
          active_from?: string;
          active_until?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_pic?: boolean;
          project_id?: string;
          role?: Database["public"]["Enums"]["project_role"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_members_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_members_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      projects: {
        Row: {
          code: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          status: Database["public"]["Enums"]["project_status"];
          timezone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          status?: Database["public"]["Enums"]["project_status"];
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          status?: Database["public"]["Enums"]["project_status"];
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "projects_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      publications: {
        Row: {
          contract_version_id: string;
          file_name: string;
          id: string;
          issued_at: string;
          issued_by: string | null;
          issued_name: string;
          kind: Database["public"]["Enums"]["document_kind"];
          pdf_sha256: string;
          period: string;
          project_id: string;
          reason: string | null;
          revision_no: number;
          rounding_rule_id: string | null;
          settings: NonNullable<Json>;
          source_id: string;
          template_version: string;
          xlsx_sha256: string;
        };
        ComputedFields: never;
        Insert: {
          contract_version_id: string;
          file_name: string;
          id: string;
          issued_at?: string;
          issued_by?: string | null;
          issued_name: string;
          kind: Database["public"]["Enums"]["document_kind"];
          pdf_sha256: string;
          period: string;
          project_id: string;
          reason?: string | null;
          revision_no: number;
          rounding_rule_id?: string | null;
          settings: NonNullable<Json>;
          source_id: string;
          template_version: string;
          xlsx_sha256: string;
        };
        Update: {
          contract_version_id?: string;
          file_name?: string;
          id?: string;
          issued_at?: string;
          issued_by?: string | null;
          issued_name?: string;
          kind?: Database["public"]["Enums"]["document_kind"];
          pdf_sha256?: string;
          period?: string;
          project_id?: string;
          reason?: string | null;
          revision_no?: number;
          rounding_rule_id?: string | null;
          settings?: NonNullable<Json>;
          source_id?: string;
          template_version?: string;
          xlsx_sha256?: string;
        };
        Relationships: [
          {
            foreignKeyName: "publications_contract_version_id_project_id_fkey";
            columns: ["contract_version_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "contract_versions";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "publications_issued_by_fkey";
            columns: ["issued_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "publications_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "publications_rounding_rule_id_fkey";
            columns: ["rounding_rule_id"];
            isOneToOne: false;
            referencedRelation: "contract_rounding_rules";
            referencedColumns: ["id"];
          },
        ];
      };
      work_items: {
        Row: {
          created_at: string;
          id: string;
          project_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          project_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          project_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "work_items_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      activate_contract_change: {
        Args: {
          p_change: string;
          p_expected_version: number;
          p_operation_id: string;
        };
        Returns: string;
      };
      add_daily_note: {
        Args: { p_body: string; p_id: string; p_revision: string };
        Returns: undefined;
      };
      add_report_photo: {
        Args: {
          p_accuracy?: number;
          p_contribution: string;
          p_id: string;
          p_latitude?: number;
          p_location_source?: string;
          p_longitude?: number;
          p_name: string;
        };
        Returns: string;
      };
      approve_daily_report: {
        Args: {
          p_operation_id: string;
          p_revision: string;
          p_self_reason: string;
        };
        Returns: undefined;
      };
      approve_measurement: {
        Args: {
          p_approval: string;
          p_expected_version: number;
          p_operation_id: string;
          p_self_reason?: string;
        };
        Returns: undefined;
      };
      approved_daily_volumes: {
        Args: { p_from: string; p_project: string; p_to: string };
        Returns: {
          volume: number;
          work_item_id: string;
        }[];
      };
      begin_contract_change: {
        Args: { p_project: string };
        Returns: undefined;
      };
      begin_report_decision: {
        Args: { p_project: string };
        Returns: undefined;
      };
      can_edit_documents: { Args: { p_project: string }; Returns: boolean };
      can_read_approved_photo: { Args: { p_path: string }; Returns: boolean };
      can_read_document_file: {
        Args: { p_bucket: string; p_path: string };
        Returns: boolean;
      };
      can_see_profile: { Args: { p_target: string }; Returns: boolean };
      can_use_contract_file: {
        Args: { p_action: string; p_path: string };
        Returns: boolean;
      };
      can_use_measurement_file: {
        Args: { p_action: string; p_path: string };
        Returns: boolean;
      };
      can_use_report_photo: {
        Args: { p_action: string; p_path: string };
        Returns: boolean;
      };
      cancel_daily_revision: {
        Args: { p_operation_id: string; p_reason: string; p_revision: string };
        Returns: undefined;
      };
      contract_activation_issues: {
        Args: { p_project: string };
        Returns: string[];
      };
      contract_change_data_issues: {
        Args: { p_change: string };
        Returns: string[];
      };
      contract_change_issues: { Args: { p_change: string }; Returns: string[] };
      contract_change_rows: {
        Args: { p_change: string };
        Returns: {
          code: string;
          description: string;
          is_new: boolean;
          kind: Database["public"]["Enums"]["rab_kind"];
          parent_item_id: string;
          pos: number;
          removed: boolean;
          unit: string;
          unit_price: number;
          volume: number;
          work_item_id: string;
        }[];
      };
      contract_change_targets: {
        Args: { p_change: string };
        Returns: {
          proportion: number;
          week: number;
          work_item_id: string;
        }[];
      };
      contract_item_paths: {
        Args: { p_version: string };
        Returns: {
          kind: Database["public"]["Enums"]["rab_kind"];
          path: string;
          value: number;
          work_item_id: string;
        }[];
      };
      contract_month_no: {
        Args: { p_date: string; p_start: string };
        Returns: number;
      };
      contract_month_scope: {
        Args: { p_month: number; p_project: string };
        Returns: {
          period_end: string;
          period_start: string;
          version_id: string;
        }[];
      };
      contract_value_difference: {
        Args: { p_version: string };
        Returns: number;
      };
      contract_value_parts: {
        Args: { p_version: string };
        Returns: {
          applied: boolean;
          basis: string;
          difference: number;
          method: string;
          official: number;
          rounded: number;
          rule_id: string;
          rule_no: number;
          tax: number;
          total: number;
          unit: number;
          work: number;
        }[];
      };
      contract_version_at: {
        Args: { p_date: string; p_project: string };
        Returns: {
          activated_at: string | null;
          activated_by: string | null;
          change_id: string | null;
          contract_id: string;
          created_at: string;
          document_date: string | null;
          document_number: string | null;
          effective_date: string | null;
          end_date: string | null;
          id: string;
          label: string;
          official_value: number | null;
          project_id: string;
          rab_revision: number;
          start_date: string | null;
          status: Database["public"]["Enums"]["contract_version_status"];
          tax_label: string;
          tax_rate: number | null;
          updated_at: string;
          version_no: number;
        }[];
        SetofOptions: {
          from: "*";
          to: "contract_versions";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      contract_versions_in: {
        Args: { p_from: string; p_project: string; p_to: string };
        Returns: {
          activated_at: string | null;
          activated_by: string | null;
          change_id: string | null;
          contract_id: string;
          created_at: string;
          document_date: string | null;
          document_number: string | null;
          effective_date: string | null;
          end_date: string | null;
          id: string;
          label: string;
          official_value: number | null;
          project_id: string;
          rab_revision: number;
          start_date: string | null;
          status: Database["public"]["Enums"]["contract_version_status"];
          tax_label: string;
          tax_rate: number | null;
          updated_at: string;
          version_no: number;
        }[];
        SetofOptions: {
          from: "*";
          to: "contract_versions";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      contract_week_bounds: {
        Args: { p_end: string; p_start: string; p_week: number };
        Returns: {
          week_end: string;
          week_start: string;
        }[];
      };
      contract_week_count: {
        Args: { p_end: string; p_start: string };
        Returns: number;
      };
      copy_daily_revision: {
        Args: {
          p_from: string;
          p_reason: string;
          p_status: Database["public"]["Enums"]["daily_status"];
        };
        Returns: string;
      };
      daily_report_issues: { Args: { p_revision: string }; Returns: string[] };
      delete_contribution: {
        Args: { p_expected_version: number; p_id: string; p_revision: string };
        Returns: string[];
      };
      discard_contract_change: {
        Args: { p_change: string; p_expected_version: number };
        Returns: string[];
      };
      edit_report_photo: {
        Args: { p_caption?: string; p_id: string };
        Returns: string;
      };
      effective_contract_versions: {
        Args: { p_project: string };
        Returns: {
          activated_at: string | null;
          activated_by: string | null;
          change_id: string | null;
          contract_id: string;
          created_at: string;
          document_date: string | null;
          document_number: string | null;
          effective_date: string | null;
          end_date: string | null;
          id: string;
          label: string;
          official_value: number | null;
          project_id: string;
          rab_revision: number;
          start_date: string | null;
          status: Database["public"]["Enums"]["contract_version_status"];
          tax_label: string;
          tax_rate: number | null;
          updated_at: string;
          version_no: number;
        }[];
        SetofOptions: {
          from: "*";
          to: "contract_versions";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      get_activation_issues: { Args: { p_project: string }; Returns: string[] };
      get_approval_volumes: {
        Args: { p_approvals: string[]; p_project: string };
        Returns: Json;
      };
      get_approved_report: {
        Args: { p_date: string; p_project: string };
        Returns: Json;
      };
      get_approved_reports: {
        Args: { p_from: string; p_project: string; p_to: string };
        Returns: Json;
      };
      get_contract_basis: {
        Args: { p_project: string; p_version: string };
        Returns: Json;
      };
      get_contract_values: { Args: { p_project: string }; Returns: Json };
      get_document_context: { Args: { p_project: string }; Returns: Json };
      get_item_totals: {
        Args: { p_date: string; p_project: string };
        Returns: {
          before: string;
          work_item_id: string;
        }[];
      };
      get_measurement_summary: { Args: { p_project: string }; Returns: Json };
      get_official_overview: { Args: { p_project: string }; Returns: Json };
      get_plan_targets: { Args: { p_plan: string }; Returns: Json };
      get_recap_index: { Args: { p_project: string }; Returns: Json };
      get_recap_issues: {
        Args: { p_month: number; p_project: string };
        Returns: string[];
      };
      has_project_role: {
        Args: {
          p_project: string;
          p_roles?: Database["public"]["Enums"]["project_role"][];
        };
        Returns: boolean;
      };
      in_team_operation: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_report_keeper: { Args: { p_project: string }; Returns: boolean };
      issue_monthly_recap: {
        Args: {
          p_expected_version: number;
          p_id: string;
          p_month: number;
          p_project: string;
          p_reason: string;
          p_sources: string[];
        };
        Returns: number;
      };
      list_assignable_people: {
        Args: { p_project: string };
        Returns: {
          full_name: string;
          id: string;
        }[];
      };
      lock_contract_change: {
        Args: { p_change: string; p_expected_version: number };
        Returns: {
          activated_at: string | null;
          activated_name: string | null;
          added: NonNullable<Json>;
          base_version_id: string;
          created_at: string;
          created_by: string | null;
          created_name: string;
          doc_date: string | null;
          draft_version: number;
          duration_days: number | null;
          edits: NonNullable<Json>;
          effective_date: string | null;
          id: string;
          kind: string;
          number: string;
          official_value: number | null;
          project_id: string;
          reason: string;
          recorded_at: string | null;
          seq: number;
          source_id: string | null;
          status: string;
          targets: Json | null;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "contract_changes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      lock_draft_contract: {
        Args: { p_project: string };
        Returns: {
          activated_at: string | null;
          activated_by: string | null;
          change_id: string | null;
          contract_id: string;
          created_at: string;
          document_date: string | null;
          document_number: string | null;
          effective_date: string | null;
          end_date: string | null;
          id: string;
          label: string;
          official_value: number | null;
          project_id: string;
          rab_revision: number;
          start_date: string | null;
          status: Database["public"]["Enums"]["contract_version_status"];
          tax_label: string;
          tax_rate: number | null;
          updated_at: string;
          version_no: number;
        };
        SetofOptions: {
          from: "*";
          to: "contract_versions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      lock_open_revision: {
        Args: { p_revision: string };
        Returns: {
          closed_as: string | null;
          closed_reason: string | null;
          condition: string | null;
          condition_reason: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decided_name: string | null;
          has_issue: boolean | null;
          has_material: boolean | null;
          id: string;
          notes: string;
          project_id: string;
          recap_version: number;
          report_id: string;
          revision_no: number;
          revision_reason: string | null;
          self_approval_reason: string | null;
          status: Database["public"]["Enums"]["daily_status"];
          submitted_at: string | null;
          submitted_by: string | null;
          submitted_name: string | null;
          updated_at: string;
          work_end: string | null;
          work_start: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "daily_revisions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      measurement_issues: { Args: { p_approval: string }; Returns: string[] };
      month_active_approvals: {
        Args: { p_end: string; p_project: string };
        Returns: string[];
      };
      open_daily_report: {
        Args: { p_date: string; p_project: string };
        Returns: string;
      };
      open_daily_revision: {
        Args: { p_operation_id: string; p_reason: string; p_report: string };
        Returns: string;
      };
      profile_name: { Args: { p_id: string }; Returns: string };
      publication_source: {
        Args: {
          p_kind: Database["public"]["Enums"]["document_kind"];
          p_project: string;
          p_source: string;
        };
        Returns: {
          period: string;
          version_id: string;
        }[];
      };
      publish_document: {
        Args: {
          p_expected_revision: number;
          p_file_name: string;
          p_id: string;
          p_kind: Database["public"]["Enums"]["document_kind"];
          p_pdf_sha256: string;
          p_period: string;
          p_project: string;
          p_reason: string;
          p_rounding?: string;
          p_settings_revision: number;
          p_source: string;
          p_template: string;
          p_xlsx_sha256: string;
        };
        Returns: number;
      };
      record_contract_change: {
        Args: {
          p_change: string;
          p_expected_version: number;
          p_operation_id: string;
        };
        Returns: undefined;
      };
      report_operation_done: {
        Args: {
          p_id: string;
          p_key: string;
          p_operation: string;
          p_operation_id: string;
        };
        Returns: boolean;
      };
      request_daily_revision: {
        Args: { p_operation_id: string; p_reason: string; p_revision: string };
        Returns: string;
      };
      require_project_reader: {
        Args: { p_project: string };
        Returns: undefined;
      };
      require_reason: { Args: { p_reason: string }; Returns: string };
      round_contract_total: {
        Args: { p_method: string; p_total: number; p_unit: number };
        Returns: number;
      };
      save_contract_change: {
        Args: {
          p_data: Json;
          p_expected_version: number;
          p_id: string;
          p_project: string;
        };
        Returns: number;
      };
      save_contract_identity: {
        Args: {
          p_expected_revision: number;
          p_identity: Json;
          p_operation_id: string;
          p_project: string;
        };
        Returns: number;
      };
      save_contract_rounding: {
        Args: {
          p_basis: string;
          p_expected_revision: number;
          p_id: string;
          p_method: string;
          p_reason: string;
          p_unit: number;
          p_version: string;
        };
        Returns: number;
      };
      save_contribution: {
        Args: {
          p_description: string;
          p_expected_version: number;
          p_id: string;
          p_location: string;
          p_revision: string;
          p_volume: string;
          p_work_item: string;
        };
        Returns: number;
      };
      save_daily_recap: {
        Args: { p_expected_version: number; p_recap: Json; p_revision: string };
        Returns: number;
      };
      save_document_settings: {
        Args: {
          p_content: Json;
          p_expected_revision: number;
          p_kind: Database["public"]["Enums"]["document_kind"];
          p_operation_id: string;
          p_project: string;
        };
        Returns: number;
      };
      save_measurement: {
        Args: {
          p_expected_version: number;
          p_items: Json;
          p_project: string;
          p_revision_reason: string;
          p_week: number;
        };
        Returns: {
          approval_id: string;
          draft_version: number;
        }[];
      };
      save_rab: {
        Args: {
          p_expected_revision: number;
          p_operation_id: string;
          p_project: string;
          p_rows: Json;
          p_source?: Json;
        };
        Returns: number;
      };
      save_schedule: {
        Args: {
          p_basis: Json;
          p_expected_revision: number;
          p_operation_id: string;
          p_project: string;
          p_source?: Json;
          p_targets: Json;
        };
        Returns: number;
      };
      schedule_input: {
        Args: { p_targets: Json };
        Returns: {
          proportion: number;
          week: number;
          work_item_id: string;
        }[];
      };
      sent_item_totals: {
        Args: { p_date: string; p_project: string };
        Returns: {
          before: number;
          other: number;
          work_item_id: string;
        }[];
      };
      set_contract_change_file: {
        Args: {
          p_change: string;
          p_id: string;
          p_kind?: string;
          p_name?: string;
          p_path: string;
        };
        Returns: undefined;
      };
      set_measurement_evidence: {
        Args: {
          p_approval: string;
          p_id: string;
          p_name?: string;
          p_path: string;
        };
        Returns: string;
      };
      set_project_status: {
        Args: {
          p_operation_id: string;
          p_project: string;
          p_reason: string;
          p_status: Database["public"]["Enums"]["project_status"];
        };
        Returns: Database["public"]["Enums"]["project_status"];
      };
      submit_daily_report: {
        Args: {
          p_expected_recap: number;
          p_operation_id: string;
          p_revision: string;
          p_seen: Json;
        };
        Returns: Database["public"]["Enums"]["daily_status"];
      };
      transfer_pic: {
        Args: {
          p_expected_member?: string;
          p_keep_previous?: boolean;
          p_new_user: string;
          p_operation_id: string;
          p_project: string;
          p_reason: string;
          p_start: string;
        };
        Returns: string;
      };
      week_item_paths: {
        Args: { p_from: string; p_project: string; p_to: string };
        Returns: {
          kind: Database["public"]["Enums"]["rab_kind"];
          path: string;
          work_item_id: string;
        }[];
      };
    };
    Enums: {
      contract_version_status: "draf" | "aktif";
      daily_status:
        "draf" | "menunggu-persetujuan" | "perlu-revisi" | "disetujui";
      document_kind: "harian" | "mingguan" | "bulanan" | "jadwal";
      plan_status: "draf" | "acuan";
      project_role: "team_leader" | "inspector" | "engineer" | "owner";
      project_status: "draf" | "aktif" | "arsip";
      rab_kind: "kelompok" | "item";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      contract_version_status: ["draf", "aktif"],
      daily_status: [
        "draf",
        "menunggu-persetujuan",
        "perlu-revisi",
        "disetujui",
      ],
      document_kind: ["harian", "mingguan", "bulanan", "jadwal"],
      plan_status: ["draf", "acuan"],
      project_role: ["team_leader", "inspector", "engineer", "owner"],
      project_status: ["draf", "aktif", "arsip"],
      rab_kind: ["kelompok", "item"],
    },
  },
} as const;
