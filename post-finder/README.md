# Post and route finder / מאגר מסלולים ואתרים

This directory indexes the public WordPress blog and a separate curated public route archive. It contains no private group chat archive.

## Files and responsibilities
- `catalog.json`: public WordPress post metadata, stable numeric post ID, title, URL, type, categories, published route links. Snapshot dated 2026-12-23.
- `locations.json`: keyed by WordPress post ID. Geographic coordinates are WGS84 (EPSG:4326) in decimal degrees, explicit `lat` and `lon`. Existing historical points reference the IDs in `../point-in-time/points.geojson` instead of duplicating coordinates. The finder also joins new curated points by their published article URL.
- `gpx/<post-id>/<unique-route-name>.gpx`: future public GPX files; multiple variants per article are supported. Do not publish private tracks or home locations.

## Adding a location
Where a point already exists in `../point-in-time/points.geojson`, reference its ID in `point_ids`. Its geographic region comes from the curated map. For another published location, include its coordinates and provenance in `locations`. Use role `site`, `associated_site`, `start`, `finish`, `navigation`, or `linked_site`. A public navigation link is not necessarily a route start; confirm the role. Geohash-derived pins are approximate centers of their cells. Missing coordinates must stay missing until documented.

## Adding the GPX
1. Export a genuine GPX track from the original route provider.
2. Upload the file under `post-finder/gpx/<post-id>/<name>.gpx`.
3. Add to the post's record in locations.json: `"gpx": [{"url":"gpx/<post-id>/<name>.gpx","source":"Author-exported public route"}]`.
4. The finder displays a GPX download link and can render its track segments or route points on the map. Existing Garmin, Mapeak and other public links remain links; they are not treated as GPX files.

No GPX files were directly linked in the audited posts or existing points, so none were fabricated or imported at launch.

## Maintenance
At page load the finder attempts to refresh the public WordPress post list, titles, excerpts and categories directly from the unauthenticated WordPress REST API, using catalog.json as a fallback. New route links and manually recorded navigation coordinates need to be added to the catalog or location register; new curated map pins automatically join by public article URL. Keep catalog.json periodically refreshed as a fallback. Never index private posts. Geographic filters combine existing WordPress categories and curated point regions. The interface does not invent regional boundaries or guess a region from an unverified navigation pin.

## Separate route archive
- archive-routes.json contains only curated, public-safe route titles, public provider share links, optional geographic labels and described distances. It does not contain the source group conversation, sender names, coordination details, unpublished tracks, private activities, meeting coordinates, or an assertion that a run was completed.
- The default finder remains the WordPress post/site collection. The separate collection is available at ?view=routes. Refreshing WordPress must never insert route-only records into the general collection.
- Entries use stable string IDs. status is standalone (no post), linked (at least one exact canonical route-source URL matches a public route post), or related (the source announcement explicitly linked the article, but the geometry was not established to be identical). post_ids can be empty or contain public WordPress route post IDs. No association with a Point-in-Time record is required. When a standalone route later gets a dedicated blog post, add its ID to post_ids after verifying the source and set the appropriate status. Do not create a dummy post.
- Distances from the archive are described distances, not measured GPX lengths. An exact-source matched record may reuse an existing verified GPX. A standalone provider link is not a GPX. Only verified geometry may be added to the route map; approximate meeting coordinates must not be published.
- The first import conservatively omits uncertain duplicate candidates, ambiguous route titles, and private/uncertain links. They remain in the user's private original and review file. Repeated identical source-link sets were reduced to one route record, without assuming that different provider links or variants describe identical geometry.

## Combined management page

Open ../point-in-time/admin.html?tab=routes to manage route entries. The page is hosted on static public GitHub Pages. Its local access gate validates an authenticated GitHub account and access to this repository; it is not a server-side password protection or a mechanism for making public files private. Actual publishing always requires a token whose repository permissions grant Contents: Read and write. Use a short-lived fine-grained token limited to HistoricalTools. The token is held only in page memory (not localStorage, sessionStorage, files, URLs or commits) and sent only to api.github.com; lock/logout clears it from memory. No token is needed for the public finder.

Route tab:
- search public post metadata and archive entries; refresh the public WordPress list to find newly published posts, or create a standalone route with a stable ID;
- edit multiple source links, select preferred_route_url, maintain map locations with explicit decimal WGS84 latitude/longitude and role (start, finish, navigation, linked_site). Existing point_ids are preserved, not generated by the route editor;
- choose and edit GPX metadata including preferred_gpx_url. Uploading a valid public GPX (up to 5 MB) stages a new unique file under post-finder/gpx/. A single-track GPX can have its described track length calculated; a multi-track GPX remains a single file with no invented combined distance;
- for a post, route links and preference go to catalog.json, locations and GPX to locations.json. For an archive record all route metadata goes to archive-routes.json as locations, gpx, preferred_route_url, preferred_gpx_url, regions, distances_km, post_ids and status. The finder displays archive pins and GPX only in the separate route collection;
- Apply stages a record in the browser. Publish checks the current blob SHAs of changed files, creates a Git tree/commit including GPX uploads and advances main without force. A concurrent change refuses overwriting. Source links matching another record trigger a warning. Before publishing export the original/staged backup if desired. Git history retains the previous data. Removing a GPX reference does not delete a stored GPX file.
- All edits are public metadata, not modifications to WordPress post body content. A new standalone record can later be connected to an existing public WordPress post; same-source relationships require a matching canonical route link, otherwise select the related-post status.

Use the Point-in-Time tab for the separate curated point map. Its legacy GPX field is retained in stored data if present, but is not exposed as a point editor field.


### חילוץ נקודות התחלה וניהול מפה

- בלשונית המסלולים, לחצו על **חלץ נקודת התחלה מהמסלול**. תחילה ייבדק המקור המועדף, ואז מקורות חלופיים: קובץ GPX במאגר, Israel Hiking, Mapeak, ולפי זמינות גם Garmin. מקור שאינו מספק תוואי לקריאה ישירה (למשל חסימת CORS או דרישת כניסה) לא יוצר קואורדינטות משוערות.
- כל תוואי בקובץ או בשיתוף מרובה מסלולים יוצג בנפרד עם נקודת ההתחלה האמיתית, לא נקודת עניין או מרכז מפה. אפשר להציג תוואי ולאשר את ההתחלה הרצויה. נקודות קיימות אינן מוחלפות, ואין כפילות בקואורדינטות זהות.
- **חילוץ מקובץ GPX בלבד** קורא קובץ מקומי ומאפשר לשמור נקודת התחלה בלי להעלות את התוואי. העלאת GPX רגילה מאפשרת גם בחירת ההתחלה.
- המסנן **מסלולים ללא נקודת התחלה** כולל סריקה של 10 רשומות בכל סבב. רק תוואי יחיד נבחר כתוצאה אוטומטית; המשתמש מסמן את המיקומים לאישור. שיתופים עם מספר תוואים עוברים לבחירה ידנית. אין פרסום אוטומטי.
- ניתן להגדיל את המפה כמעט למסך מלא, לצאת באמצעות Escape ולהתמקד במיקומים שנשמרו. גודל המפה מחושב לאחר הצגת הטופס או הלשונית.
- מפתח GitHub לעולם אינו נשלח לספקי המסלולים; הקריאות לתוואים ציבוריים נשלחות ללא credentials וללא פרוקסי חיצוני. פרסום הנתונים מתבצע רק לאחר אישור נפרד.
