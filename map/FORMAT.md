# Map data format (version 1)

Source: Overture Maps release 2026-12-16.0 (`transportation/segment`, `transportation/connector`, `base/infrastructure`). Every record used is marked `ODbL-1.0` in its `sources` field (OpenStreetMap, plus one TomTom Orbis segment).
Show this text in the app: **© OpenStreetMap contributors, Overture Maps Foundation**, with a link to https://opendatacommons.org/licenses/odbl/. The files in `data/` are a derived database, so they stay under ODbL 1.0. `map.js` is code and is not covered by it.

## Files

| File | Content |
|---|---|
| `data/index.json` (শুধু বানানোর সময়) | release, licence, attribution, and per area: `id`, `name` (Bangla), `bbox`, `tiles`, `bytes`, `nameBytes`, `counts` |
| `data/t/<x>_<y>.bin` | one tile: junctions, half-roads, points |
| `data/n/<x>_<y>.json` | optional road names for the same tile |

Grid: unit = 0.00001° (about 1.1 m). `X = (lon - 88) / 1e-5`, `Y = (lat - 20) / 1e-5`. A tile is 2500 units = 0.025° (about 2.5 × 2.8 km), `x = floor(X / 2500)`, `y = floor(Y / 2500)`. A missing tile means "no data here", not an error.

## `t/*.bin`

`uv` = unsigned LEB128 varint. `zz` = zigzag varint. `pos` = 3 bytes: x low 8 bits; x high 4 bits | (y low 4 bits << 4); y high 8 bits (units from the tile's south-west corner).

    'P' 'M' 0x01   uv tileX   uv tileY   uv nJunctions   uv nPoints
    junction × nJunctions (Morton order):
      pos
      u8   bits 0-3 arm count | bit 4: every track starts at pos | bit 5: tracks = arms (then no count follows)
      u8 × arms   bits 0-5 bearing / 5.625° (clockwise from north) | bits 6-7 class
      [uv nTracks]          only if bit 5 is clear
      track × nTracks:
        u8   bits 4-7 arm index | bit 3 dead end | bits 0-2 n points (7 → uv n-7 follows)
        n × (zz dx, zz dy)  first from pos, then from the previous point; if bit 4 is set, pos itself is an implied first point
    point × nPoints:
      pos   u8 type

Arm class: 0 main (trunk, primary, secondary), 1 road (tertiary, unclassified, residential), 2 lane (living street, service, track), 3 footpath only.
Point type: 0 crossing tagged as marked, 1 crossing with no marking information or tagged unmarked, 2 traffic signal, 3 overbridge entrance (stair foot or bridge end, so one bridge has 2 or more).

A *track* is half of a road between two junctions: from the junction to the exact middle. The matching half sits with the other junction and ends on the same grid point, also across tile borders. A dead end is stored in full. A dual carriageway gives two tracks with the same arm index.

`kind` is not stored; `kindOf()` derives it: with 3+ main arms, only main and ordinary arms count; otherwise footpath-only arms are left out if 3 arms remain; 5 means 5 or more.

## `n/*.json`

`{"n": [names], "j": {"<junction index in the tile>": [per arm: 0 = no name, else 1 + index in n]}}`. Bangla if the map has it, otherwise English.

## How junctions are made (`tools/build.py`)

Dropped: motorways, rail, water, roads under construction, roads closed to everyone, sidewalks drawn separately, driveways, parking aisles, dead-end stubs under 12 m, and flyovers (elevated with a parallel road underneath).
Merged into one junction: connected nodes under 12 m apart; both sides of a dual carriageway joined by a piece up to 42 m; roundabouts; small slip-road triangles; at big crossings (3+ main-road directions), nodes within 35 m along the main road. A cluster never exceeds 115 m.
Arm bearing: 15 m along the arm (28 m at large crossings). Arms under 22° apart, and the two halves of a dual carriageway, become one arm.
Overbridge: an elevated footway that crosses an ordinary or main road at ground level. Foot bridges over canals are left out.

## Rebuild

    MAPWORK=/some/scratch python tools/fetch.py && MAPWORK=... python tools/build.py && MAPWORK=... python tools/encode.py
    MAPWORK=... python tools/dump.py && MAPWORK=... node tools/sim.js n=100 seed=1        # simulation

Needs pyarrow, numpy, shapely, requests. About 560 MB of range requests, 26 MB kept on disk. Set the release in `tools/fetch.py` (`REL`) and `tools/encode.py`.

## `bd.bin` in this app

`tools/map/pack.py` joins all `t/*.bin` tiles into one file: u32 (little endian) header length, a JSON header (`release`, `attribution`, `license`, `areas`, `t`: tile name to [offset, length]), then the tiles. Road names (`n/`) are not shipped.
