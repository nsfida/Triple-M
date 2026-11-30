# Premium Car Rentals Workspace — v18

## Folders
| Link | Folder | What |
|---|---|---|
| `/` | `index.html`, `assets/` | Sign-in + home page (shared styles and code in `assets/`) |
| `/deposit-waiver/` | `deposit-waiver/` | Deposit Waiver Control Center |
| `/collection-center/` | `collection-center/` | Collection Center |
| `/vehicles/` | `vehicles/` | Vehicles Center (new) |
| — | `migrations/` | Database SQL files (run in Supabase, in order) |
| — | `Deposit Waiver/` | Your report files |

## Updating from v17
No database change. Upload the new files (replace everything). Then Vehicles Center → Salik tags → **Upload Salik list** (or Import & update) with the Salik “Vehicle and Tag List” Excel.

## Updating from v16
1. Supabase → SQL Editor → run **migrations/SQL_008.sql** (only this one is new). Existing data is not touched.
2. Upload the whole folder to your hosting. The old `script/`, `shared/`, `style/` and `collection/` folders are no longer used and can be deleted. Old links (`collection.html`, `index.html#/dashboard`) still forward to the new pages.
3. Sign in, open **Vehicles Center → Import & update** and upload `my-vehicles.xls` (RTA Report Of Vehicles).
4. Give other users Vehicles access in **Collection Center → Settings → Users & access** (No access / View / Edit).
