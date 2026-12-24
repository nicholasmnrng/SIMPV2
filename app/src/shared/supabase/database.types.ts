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
      contract_versions: {
        Row: {
          activated_at: string | null;
          activated_by: string | null;
          contract_id: string;
          created_at: string;
          document_date: string | null;
          document_number: string | null;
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
          contract_id: string;
          created_at?: string;
          document_date?: string | null;
          document_number?: string | null;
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
          contract_id?: string;
          created_at?: string;
          document_date?: string | null;
          document_number?: string | null;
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
      can_see_profile: { Args: { p_target: string }; Returns: boolean };
      contract_activation_issues: {
        Args: { p_project: string };
        Returns: string[];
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
      contract_week_count: {
        Args: { p_end: string; p_start: string };
        Returns: number;
      };
      get_activation_issues: { Args: { p_project: string }; Returns: string[] };
      has_project_role: {
        Args: {
          p_project: string;
          p_roles?: Database["public"]["Enums"]["project_role"][];
        };
        Returns: boolean;
      };
      in_team_operation: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      list_assignable_people: {
        Args: { p_project: string };
        Returns: {
          full_name: string;
          id: string;
        }[];
      };
      lock_draft_contract: {
        Args: { p_project: string };
        Returns: {
          activated_at: string | null;
          activated_by: string | null;
          contract_id: string;
          created_at: string;
          document_date: string | null;
          document_number: string | null;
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
      profile_name: { Args: { p_id: string }; Returns: string };
      save_contract_identity: {
        Args: {
          p_expected_revision: number;
          p_identity: Json;
          p_operation_id: string;
          p_project: string;
        };
        Returns: number;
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
      set_project_status: {
        Args: {
          p_operation_id: string;
          p_project: string;
          p_reason: string;
          p_status: Database["public"]["Enums"]["project_status"];
        };
        Returns: Database["public"]["Enums"]["project_status"];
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
    };
    Enums: {
      contract_version_status: "draf" | "aktif";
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
      plan_status: ["draf", "acuan"],
      project_role: ["team_leader", "inspector", "engineer", "owner"],
      project_status: ["draf", "aktif", "arsip"],
      rab_kind: ["kelompok", "item"],
    },
  },
} as const;
