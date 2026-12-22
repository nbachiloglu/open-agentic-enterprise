CREATE TABLE "approvals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"item_id" uuid NOT NULL,
	"tool_name" varchar(100) NOT NULL,
	"input" jsonb NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" varchar(100),
	"decided_at" timestamp with time zone,
	"executed_at" timestamp with time zone
);
