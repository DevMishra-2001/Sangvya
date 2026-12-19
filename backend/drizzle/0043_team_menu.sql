-- My Team menu group for managers (the app shows it only to people someone reports to)
INSERT INTO "app_pages" ("slug", "name", "url", "icon", "sort_order", "show_in_menu") VALUES ('grp-team', 'My Team', NULL, 'Users', 25, true) ON CONFLICT ("slug") DO NOTHING;--> statement-breakpoint
-- The existing My Team page becomes Members
UPDATE "app_pages" SET "name" = 'Members', "sort_order" = 2, "parent_id" = (SELECT "id" FROM "app_pages" WHERE "slug" = 'grp-team') WHERE "slug" = 'my-team';--> statement-breakpoint
INSERT INTO "app_pages" ("slug", "name", "url", "icon", "sort_order", "show_in_menu", "parent_id")
  SELECT v.slug, v.name, v.url, v.icon, v.sort, true, g."id"
  FROM (VALUES
    ('team-dashboard', 'Team Dashboard', '/my-team/dashboard', 'Gauge', 1),
    ('team-approvals', 'Approvals', '/my-team/approvals', 'ListChecks', 3),
    ('team-calendar', 'Team Calendar', '/my-team/calendar', 'CalendarDays', 4)
  ) AS v(slug, name, url, icon, sort)
  JOIN "app_pages" g ON g."slug" = 'grp-team'
ON CONFLICT ("slug") DO NOTHING;--> statement-breakpoint
-- Every role that can open My Team today, custom roles included
INSERT INTO "app_page_roles" ("page_id", "role_id")
  SELECT p."id", pr."role_id" FROM "app_pages" p
  JOIN "app_page_roles" pr ON pr."page_id" = (SELECT "id" FROM "app_pages" WHERE "slug" = 'my-team')
  WHERE p."slug" IN ('team-dashboard', 'team-approvals', 'team-calendar')
ON CONFLICT DO NOTHING;
