CREATE TABLE "play_history" (
	"id" uuid PRIMARY KEY NOT NULL,
	"guild_id" text NOT NULL,
	"source" text NOT NULL,
	"source_id" text NOT NULL,
	"title" text NOT NULL,
	"artists" text[] NOT NULL,
	"album" text,
	"duration_ms" integer,
	"artwork_url" text,
	"requested_by_id" text NOT NULL,
	"requested_by_name" text NOT NULL,
	"requested_by_avatar_url" text,
	"via" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"end_reason" text
);
--> statement-breakpoint
CREATE INDEX "play_history_guild_started_idx" ON "play_history" USING btree ("guild_id","started_at" desc,"id" desc);--> statement-breakpoint
CREATE INDEX "play_history_guild_track_idx" ON "play_history" USING btree ("guild_id","source","source_id");--> statement-breakpoint
CREATE INDEX "play_history_open_idx" ON "play_history" USING btree ("ended_at") WHERE "play_history"."ended_at" is null;