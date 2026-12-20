CREATE TABLE "bot_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"guild_id" text,
	"type" text NOT NULL,
	"level" text NOT NULL,
	"code" text,
	"message" text,
	"source" text,
	"source_id" text,
	"title" text,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "bot_events_guild_created_idx" ON "bot_events" USING btree ("guild_id","created_at" desc,"id" desc);--> statement-breakpoint
CREATE INDEX "bot_events_created_idx" ON "bot_events" USING btree ("created_at");