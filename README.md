# יומן אימונים

A Hebrew workout log for the iPhone Home Screen. Plain HTML, CSS and JavaScript: no build step, no server, no dependencies.

**Data.** Everything is saved on the phone (IndexedDB) as it is typed, and works offline. If Dropbox is connected, it syncs to the app's own Dropbox folder: `data.json`, `photos/`, and a weekly copy in `backups/`. No workout data is ever stored in this repository.

| File | What it does |
|---|---|
| `js/model.js` | Data rules: ids, weights, migrations, merging. No screen code. |
| `js/store.js` | Saving on the phone, backup and restore |
| `js/sync.js` | Dropbox |
| `js/app.js` | Screens |
| `js/themes.js` | The 12 colour themes |
| `js/config.js` | The Dropbox app key (an identifier, not a secret) |
| `sw.js` | Offline copy of the app |

**Changing the data format.** Never edit stored fields in place. Raise `SCHEMA` in `js/model.js`, add a step to `MIGRATIONS`, and add a test. The phone keeps a copy of the old data before converting.

**Before every release**

```
npm run stamp   # so phones notice the new version
npm test        # data rules
npm run e2e     # full run in a phone-sized browser (needs Playwright)
```

**Dropbox app settings.** Scoped access, App folder, permissions `files.content.read` and `files.content.write`. No redirect address is needed.

Font: Heebo, SIL Open Font License (`fonts/LICENSE-Heebo.txt`).
