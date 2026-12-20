# PolyBuilder Community plugins

`plugins.json` is the list of plugins PolyBuilder Community offers to install. The plugins themselves live in their own
repositories; a plugin that is not listed can still be installed from a zip or a folder on one's own disk.

## Listing a plugin

1. Attach the plugin as a zip to a GitHub release of its repository - `plugin.json` at the top of the zip, or inside one
   folder.
2. Add its entry to `plugins.json`, keeping the list in order of `id`. The fields are described in
   [`plugins.schema.json`](plugins.schema.json); `sha256` is the one GitHub shows for the asset on the release page.
3. Open a pull request. The check compares the entry with the release - the asset and its SHA-256, the `plugin.json`
   inside the zip, the picture - and is green before the pull request is reviewed.

A new version is a new release and a change of the entry.

## Compatibility

`api` is the plugin API a plugin is written for. PolyBuilder Community offers only the plugins whose API it speaks, so
when the API changes, plugins written for one the application no longer speaks are no longer offered.

## Example

```json
{
  "id": "org.example.matte",
  "name": "Background Off",
  "summary": "Takes the background off a picture.",
  "kind": "service",
  "api": "1",
  "version": "0.3.1",
  "permissions": ["gpu", "job-files"],
  "licence": "MIT",
  "repo": "example/matte",
  "tag": "v0.3.1",
  "asset": "org.example.matte-0.3.1.zip",
  "sha256": "4fd0bf8b248d6a2c9f8a2701af24241e577d0995c5bba6cdcc2e4cf81ed13cac",
  "image": "docs/matte.png"
}
```
