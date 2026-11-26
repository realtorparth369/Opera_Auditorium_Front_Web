# Southern Alberta Jubilee Auditorium – Live 3D Seat Experience

This project is rebuilt around the real Node.js/Tessitura booking API and the supplied Jubilee Auditorium stage and seat-view references.

## What is included

- Live performance list from `POST /api/shop-booking/productions`.
- Performance details and zone/pricing data from `/api/shop-booking/init?performanceId=...`.
- Live seat availability from `/api/shop-booking/seats`.
- Seat selection and cart submission through `POST /api/cart/add-seats`.
- No demo seats are shown when the live seat endpoint fails or returns no usable seat records.
- Seat availability is refreshed every 30 seconds while a performance is open.
- 3D auditorium stage with a dark blue main curtain, mauve upper curtain, warm timber stage wings, black stage floor, side stairs, stage lighting, speaker arrays, acoustic ceiling, side walls and balcony structures.
- Supplied opera baritone and soprano GLB models are retained on stage.
- Background music uses `public/back.mp3`; the existing mute/unmute control is retained.
- The supplied seat-view photograph is used as the representative reference for Second Balcony Left Centre.

## Configure the Node.js API

The included `.env` contains the API base URL from the supplied project. Update it if your Node.js server address changes:

```env
VITE_API_BASE_URL=http://localhost:3000
```

The frontend expects the Node.js server to expose these routes:

- `POST /api/shop-booking/productions`
- `GET /api/shop-booking/init?performanceId=...`
- `GET /api/shop-booking/seats?performanceId=...&zoneIds=...`
- `POST /api/cart/add-seats`

The seat endpoint must return actual seat IDs, row/seat labels, availability status, zone IDs and X/Y seat-map coordinates. Those coordinates are normalized into the auditorium's 3D seating geometry. Seat status and seat IDs are taken from the API response, not from locally generated sample availability.

The existing project uses zone IDs 858–867 for Main Floor, 868–872 for First Balcony, and 874–877 for Second Balcony, matching the zone grouping already present in the supplied SectionSelector source. If your backend uses different zone IDs, update `getLevel` in `src/data/liveSeatLayout.ts`.

## Run locally

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
```

## Notes

- The auditorium model is a 3D visual reconstruction guided by the supplied stage photograph and seat-view reference. It is not a laser-scanned architectural model.
- Seat coordinates are based on live seat-map X/Y coordinates returned by the backend and normalized into the 3D room. If the backend returns zone-local coordinates rather than auditorium-wide coordinates, those coordinate systems must be combined server-side or normalized per zone with a zone placement map.
- The first enabled price type returned for each zone is used when submitting selected seats. If your ticketing flow requires customers to choose between multiple price types, add that choice before cart submission.
- Audio playback is subject to browser autoplay rules. If playback is blocked, interact with the page and use the music toggle.


## Latest auditorium dimension and camera update

- Expanded the live seating X-coordinate span from 29 to 33.5 world units.
- Shifted all live seating 4.8 world units farther from the stage to create a wider stage-to-front-row apron.
- Widened the stage group and auditorium shell, walls, ceiling, balcony soffits and rails.
- Increased manual camera movement speed from 3.8 to 6.4 world units/second and improved pointer movement responsiveness.
- Replaced the old launch spline with a classic three-phase launch: short stage-facing approach, a full 360-degree horizontal camera rotation while positioned in the gap between the stage and first row, then a smooth dolly backward to the full-auditorium overview.
- The 360-degree rotation is performed in place at approximately (0, 5.35, -8.0), between the stage front and the relocated first row.

## Latest seating and camera refinement

- Launch now performs the cinematic approach and 360-degree turn between the stage and the Main Floor front row, then settles near the stage facing the full Main Floor seating area.
- Main Floor camera overview uses a wider field of view to keep the full seating width in frame.
- First Balcony seating is shifted 6 units farther back; Second Balcony is shifted 12 units farther back. Both tiers face the stage using per-seat stage-facing rotations.
- Balcony soffits and room shell extend to cover the relocated rear seating rows.
- Each seating row has a stepped elevation profile across Main Floor and both balconies.
- Seat selection is limited to 8 seats; seats can be toggled off and removed from the selected-seat list.
- The selection panel shows each selected seat's live price as well as the total.
- Background music defaults to ON and has a visible MUSIC ON/OFF control. Browsers that block autoplay start playback after the first user interaction.


## Latest auditorium refinement

- Separated live seat centers to maintain a minimum 0.54 world-unit gap within each section row, preventing touching/merged chair visuals.
- Rotated each chair assembly to face the stage using its computed seat-facing direction.
- Rebuilt row flooring as individual row segments with solid platform slabs, front risers and continuous tier foundations.
- Expanded the room shell and seating width slightly.
- Added camera boundaries derived from the active level's live seat extents; the camera cannot pass the last row or leave the auditorium shell.
- Moved First Balcony and Second Balcony seating farther back and retained the stage-facing curve.
- Rebuilt stage access stairs as six solid treads rising from auditorium floor level to the stage deck.
- Performance cards are scrollable and only performances whose venue metadata contains “Jubilee Auditorium” are shown.
- Added a Change Performance control at the upper-left below the auditorium header.

For local setup, copy `.env.example` to `.env` and set `VITE_API_BASE_URL` to your Node.js backend URL. The distributed ZIP intentionally omits the machine-specific `.env` file.
