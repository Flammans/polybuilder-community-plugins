# PolyBuilder Community - the plugin list

This repository holds **one thing**: the list of plugins PolyBuilder Community knows and offers in its Plugins screen.
It holds no plugin code and nothing of the application itself.

- **`plugins.json`** - the list. The application reads it from here and offers each plugin to install.
- **`plugins.schema.json`** - what an entry may say. A pull request whose entry does not match it is not merged.

## A plugin not in the list

Nobody needs this list to use a plugin. In PolyBuilder Community, **Plugins > Add a plugin** takes a folder or a zip
archive from your own disk - one you made, or your agent made. It is installed as it is, with the mark *From a file*.

## Asking for a plugin to be listed

1. Put your plugin's zip somewhere it can be downloaded for good (a GitHub release of your own repository is the usual
   place). A version, once listed, is never changed: a new version is a new zip and a new pull request.
2. Fork this repository and add an entry to `plugins.json` (keep the list in order of `id`):

   ```json
   {
     "id": "org.example.matte",
     "name": "Background Off",
     "summary": "Takes the background off a picture.",
     "kind": "service",
     "version": "0.3.1",
     "archive": "https://github.com/example/matte/releases/download/v0.3.1/org.example.matte-0.3.1.zip",
     "sha256": "the SHA-256 of that zip, 64 hex digits",
     "publisher": { "name": "Example Studio", "url": "https://example.org" },
     "licence": "MIT",
     "homepage": "https://github.com/example/matte"
   }
   ```

   The zip holds the plugin's folder - its `plugin.json` at the top, or inside one folder. `id`, `version` and `kind`
   must be the ones in that `plugin.json`.

   The SHA-256 pins the very zip that was looked at: the application refuses a download that is not it.
   `sha256sum file.zip` (Linux, macOS: `shasum -a 256 file.zip`) or, on Windows,
   `Get-FileHash file.zip -Algorithm SHA256` in PowerShell.
3. Open a pull request saying what the plugin does and what it asks for. It is looked at by hand and merged, or
   answered with why not.

A listed plugin can be taken off the list again (a pull request or the maintainer); the application then stops
offering it.
