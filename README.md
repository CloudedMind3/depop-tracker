# Depop Resale Tracker

Phone-first web app for logging resale items, sales and seller payouts. Saved on the phone, synced to a Google Sheet.

## Setup (about 15 minutes, easiest on a computer)

1. **Sheet:** make a new Google Sheet named "Depop Resale". Open Extensions > Apps Script, replace the code with `apps-script/Code.gs`, save.
2. **Keys:** Project Settings > Script properties. Add `OWNER_KEY` and `SELLER_KEY`, two different long random strings.
3. **Deploy:** Deploy > New deployment > Web app. Execute as **Me**, access **Anyone**. Copy the URL ending in `/exec`.
4. **GitHub:** create a repo named `depop-tracker`, upload these files (keep the `apps-script` folder), then Settings > Pages > deploy from `main`, root.
5. **Phones:** open the site, tap Settings, paste the URL and your key. Tyler uses OWNER_KEY, the seller gets only SELLER_KEY. Then Share > Add to Home Screen.

Never put either key in the repo. Do not share the Sheet itself with the seller, or the key limits mean nothing.

## Updating

- App changes: upload the new files to the repo.
- `Code.gs` changes: paste it in, then Deploy > Manage deployments > Edit > New version (same URL).

Every change is copied to the `Log` tab, so a bad edit or deletion can be recovered. If two phones edit the same item, the last save wins.
