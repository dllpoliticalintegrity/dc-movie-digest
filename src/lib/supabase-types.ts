// Hand-maintained to match supabase/migrations. Regenerate with
// `supabase gen types typescript --project-id $SUPABASE_PROJECT_ID` once the
// project exists, and keep the `screenings` Row in sync with the migrations.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type ScreeningRow = {
  id: string
  title: string
  film_year: number | null
  director: string | null
  runtime_min: number | null
  format: string | null
  series: string | null
  description: string | null
  poster_url: string | null
  /** TMDB poster (w342), filled by scripts/enrich/tmdb.py */
  tmdb_poster: string | null
  tmdb_id: number | null
  /** TMDB genre names and US rating, filled by scripts/enrich/tmdb.py (20261020120000_kids.sql) */
  tmdb_genres?: string[] | null
  certification?: string | null
  /** computed by the database from genres, rating and series */
  kids?: boolean
  start_at: string
  end_at: string | null
  theater: string
  url: string | null
  cost_text: string | null
  source: string
  source_external_id: string
  created_at: string
  updated_at: string
}

type Optional<T> = { [K in keyof T]?: T[K] }

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      screenings: {
        Row: ScreeningRow
        Insert: Optional<ScreeningRow> & Pick<ScreeningRow, 'title' | 'start_at' | 'theater' | 'source' | 'source_external_id'>
        Update: Optional<ScreeningRow>
        Relationships: []
      }
      staging_screenings: {
        Row: {
          external_id: string
          extracted_at: string
          id: string
          promoted_event_id: string | null
          raw_payload: Json
          reject_reason: string | null
          source: string
          status: string
        }
        Insert: {
          external_id: string
          extracted_at?: string
          id?: string
          promoted_event_id?: string | null
          raw_payload: Json
          reject_reason?: string | null
          source: string
          status?: string
        }
        Update: {
          external_id?: string
          extracted_at?: string
          id?: string
          promoted_event_id?: string | null
          raw_payload?: Json
          reject_reason?: string | null
          source?: string
          status?: string
        }
        Relationships: []
      }
      ingestion_state: {
        Row: {
          last_cursor: string | null
          last_error: string | null
          last_run_at: string | null
          last_status: string | null
          source: string
        }
        Insert: {
          last_cursor?: string | null
          last_error?: string | null
          last_run_at?: string | null
          last_status?: string | null
          source: string
        }
        Update: {
          last_cursor?: string | null
          last_error?: string | null
          last_run_at?: string | null
          last_status?: string | null
          source?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      promote_pending_screenings: {
        Args: { p_source?: string }
        Returns: {
          approved: number
          reasons: Json
          rejected: number
          source: string
          staged: number
        }[]
      }
      prune_stale_screenings: {
        Args: { p_source: string; p_seen_ids: string[] }
        Returns: number
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
