CREATE TABLE "chapter_prerequisite" (
	"chapter_id" text NOT NULL,
	"prerequisite_chapter_id" text NOT NULL,
	CONSTRAINT "chapter_prerequisite_chapter_id_prerequisite_chapter_id_pk" PRIMARY KEY("chapter_id","prerequisite_chapter_id"),
	CONSTRAINT "chapter_prerequisite_no_self_loop" CHECK ("chapter_prerequisite"."chapter_id" <> "chapter_prerequisite"."prerequisite_chapter_id")
);
--> statement-breakpoint
ALTER TABLE "chapter_prerequisite" ADD CONSTRAINT "chapter_prerequisite_chapter_id_chapter_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapter"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_prerequisite" ADD CONSTRAINT "chapter_prerequisite_prerequisite_chapter_id_chapter_id_fk" FOREIGN KEY ("prerequisite_chapter_id") REFERENCES "public"."chapter"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chapter_prerequisite_prereq_idx" ON "chapter_prerequisite" USING btree ("prerequisite_chapter_id");--> statement-breakpoint
INSERT INTO "chapter_prerequisite" ("chapter_id", "prerequisite_chapter_id")
SELECT "chapter_id", "prerequisite_chapter_id"
FROM (
	SELECT
		"id" AS "chapter_id",
		LAG("id") OVER (
			PARTITION BY "path_id"
			ORDER BY "order_index" ASC, "id" ASC
		) AS "prerequisite_chapter_id"
	FROM "chapter"
) AS "linear_edges"
WHERE "prerequisite_chapter_id" IS NOT NULL
ON CONFLICT DO NOTHING;