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
