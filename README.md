# LogicSteel nesting – clickable prototype

Open **index.html** in Chrome or Edge (double-click; no install or server needed).

- All data is placeholder data stored in your browser (localStorage). Changes you make (new projects, approved jobs…) stay until you click **Reset demo data** at the bottom of the side navigation.
- Uploads accept real files. An `.ifc` file is read in the browser: assemblies, parts, profiles, grades, weights, Tekla phases and member geometry become the project's real BOM, phases and 3D wireframe (Overview, BOM, Model, nesting). Files are not sent anywhere.
- The Model tab of an uploaded project is an interactive 3D view: drag to rotate, right-drag to pan, scroll to zoom, double-click to fit, click a member to select it (3D / Top / Front / Side presets). Non-steel elements in the file (walls, slabs, ducts) are drawn grey; a file with no beams, columns or plates still opens, with a warning.
  - Try `samples/Demo_Hall_Tekla.ifc` (a Tekla-style portal-frame hall, 106 assemblies, 3 phases).
  - `samples/` has a matching set of other formats, all describing the same hall, so they match each other by part mark:

    | File | What happens on upload |
    |---|---|
    | `Demo_Hall_Tekla.ifc` / `.ifczip` | Full import (the .ifczip is unzipped in the browser) |
    | `Demo_Shed_Small.ifc`, `Demo_Hall_Large.ifc` | Same hall with 4 / 16 frames (50 / 218 assemblies) |
    | `Demo_Hall_Assembly.stp` | STEP product structure: assembly count is read, other numbers are estimates |
    | `Demo_Hall_BOM.csv` / `.xlsx` / `.xml` | Part list, matched by part mark to the model (138 parts) |
    | `Demo_Hall_NC.zip`, `P-131.nc1` | DSTV NC files: 36 files / 1 file, all matched |
    | `Demo_Hall_NC_rev2.zip` | 3 NC files that are not in the model → "don't match a part" warning with their names |
    | `Demo_Hall_truncated.ifc`, `Demo_Hall_NC_broken.zip`, `Demo_Hall_BOM_no_marks.csv`, `Demo_Hall_drawings.pdf` | Error states: damaged model, damaged archive, no part mark column, unsupported type |

    Tip: upload `Demo_Shed_Small.ifc` with `Demo_Hall_BOM.xml` to see a partial BOM match (122 of 138 rows).
  - Works best with Tekla exports (Tekla Common / Tekla Assembly / Tekla Quantity property sets). Other IFC files work too; missing marks, grades or weights show up as import warnings.
  - Browser storage holds about 5 MB, so very large models keep the first 2,500 assemblies.
  - STEP, NC1, BOM spreadsheets and drawing files are still simulated.
- Demo shortcuts on the New project screen: "Use sample files", "Add files with errors", "Files without a valid model".

Suggested demo route:
1. Projects → open **Hall B – DC Zwolle** → Overview, BOM (click part P-4011 / assembly B-401), Model.
2. BOM → **Start nesting** on Phase 2 → Create nesting jobs → Start nesting → Apply decisions → jobs calculate on the Nesting tab.
3. Open a job → review bars/plates → click a bar for the 2D/3D preview → Approve → Send to machine, or Decline with a reason.
4. Projects → **New project** → upload files → import check → map profile → Create project.
5. Projects → **New project** → upload `samples/Demo_Hall_Tekla.ifc` → the import check shows the real counts and a preview → Create project → BOM, Model and nesting use the data from the file.

Settings (gear icon), account (avatar) and project settings have no design yet; they are inferred and mostly non-functional.
Fonts: titles use Barlow Condensed as a stand-in for Stratum1; offline, system fonts are used.
