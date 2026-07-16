# Syncthing Conflict Merge (Obsidian)

Auto-merges Syncthing `.sync-conflict-*` files for Obsidian settings JSON (`app.json`, plugin `data.json`, etc.) using key-union logic similar to Obsidian Sync.

- **GitHub (BRAT):** https://github.com/AugenAugenAugen/obsidian-syncthing-merge  
  In BRAT: `AugenAugenAugen/obsidian-syncthing-merge`
- **Forgejo:** optional mirror on your forge

## BRAT install

1. Community plugins → **BRAT** → *Add Beta plugin*
2. `AugenAugenAugen/obsidian-syncthing-merge`
3. Enable **Syncthing Conflict Merge**

BRAT reads `manifest.json` on `main`, then downloads `main.js`, `manifest.json`, and `styles.css` from the matching GitHub **Release** (tag = version, e.g. `0.1.0`).

## Releases

Push a semver tag (same as `manifest.json` version). GitHub Actions builds and uploads release assets:

```bash
npm version patch   # or edit manifest.json
git push && git push --tags
```

## Manual install

```bash
git clone https://github.com/AugenAugenAugen/obsidian-syncthing-merge.git \
  ~/Documents/Obsidian/.obsidian/plugins/syncthing-conflict-merge
```

Or build from source:

```bash
cd obsidian-syncthing-merge
npm install
npm run build
cp main.js manifest.json styles.css /path/to/vault/.obsidian/plugins/syncthing-conflict-merge/
```

## Behaviour

- Scans on startup (3s delay) and every 5 minutes while Obsidian is open
- Watches for new `.sync-conflict-*` files
- Merges `.obsidian/*.json` except device-local files (`workspace.json`, `graph.json`, …)
- Trashes conflict files after successful merge
- Command palette: **Scan and merge Syncthing conflicts**

Pair with a vault `.stignore` for `workspace*` / `cache` (template: `99 - Meta/syncthing-stignore-template.txt`).

## Development

```bash
npm test
npm run build
```
