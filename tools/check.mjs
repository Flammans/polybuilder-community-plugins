// Checks plugins.json - the shape (plugins.schema.json), the order and uniqueness of ids - and every entry that is new or
// changed against its GitHub release: the release exists and is not a draft or a pre-release, the asset is there, its
// SHA-256 as GitHub records it is the entry's, the plugin.json inside the zip says the same id, version, kind, api and
// permissions, and the image is a picture at that tag.
//
// It never runs anything from the pull request: the list is read as data (git show), the zip is read as data.
// Environment: BASE, HEAD_REF (git refs; HEAD_REF's list is checked), TRUSTED (true: the author may change other files),
// GITHUB_TOKEN (read-only, for the API's limits).
import { execFileSync } from 'node:child_process'
import { readFileSync, appendFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'

const MAX_ZIP = 200 * 1024 * 1024
const MAX_IMAGE = 2 * 1024 * 1024
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const OURS = 'Flammans/polybuilder-plugins'

// ---------------------------------------------------------------- the schema's keywords this list uses
export function validate(value, schema, at = '') {
  const out = []
  const type = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value
  if (schema.const !== undefined && value !== schema.const) out.push(`${at || '/'}: must be ${JSON.stringify(schema.const)}`)
  if (schema.enum && !schema.enum.includes(value)) out.push(`${at || '/'}: must be one of ${schema.enum.join(', ')}`)
  if (schema.type && schema.type !== type) { out.push(`${at || '/'}: must be ${schema.type === 'object' ? 'an object' : `a ${schema.type}`}`); return out }
  if (type === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) out.push(`${at}: is empty`)
    if (schema.maxLength !== undefined && value.length > schema.maxLength) out.push(`${at}: is longer than ${schema.maxLength}`)
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) out.push(`${at}: "${value}" is not written as it must be (${schema.pattern})`)
  }
  if (type === 'array') {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(`${at}: has more than ${schema.maxItems} items`)
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) out.push(`${at}: has an item twice`)
    if (schema.items) value.forEach((v, i) => out.push(...validate(v, schema.items, `${at}/${i}`)))
  }
  if (type === 'object') {
    for (const k of schema.required ?? []) if (!(k in value)) out.push(`${at || '/'}: "${k}" is missing`)
    for (const [k, v] of Object.entries(value)) {
      if (schema.properties?.[k]) out.push(...validate(v, schema.properties[k], `${at}/${k}`))
      else if (schema.additionalProperties === false) out.push(`${at || '/'}: "${k}" is not a field of the list`)
    }
  }
  return out
}

// ---------------------------------------------------------------- plugin.json out of a zip, read as data
export function pluginJsonOf(zip) {
  let eocd = -1
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); --i) if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) throw new Error('the asset is not a zip')
  const count = zip.readUInt16LE(eocd + 10)
  let at = zip.readUInt32LE(eocd + 16)
  const found = []
  for (let n = 0; n < count; ++n) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== 0x02014b50) throw new Error('the zip is damaged')
    const method = zip.readUInt16LE(at + 10), size = zip.readUInt32LE(at + 20)
    const nameLen = zip.readUInt16LE(at + 28), extraLen = zip.readUInt16LE(at + 30), commentLen = zip.readUInt16LE(at + 32)
    const local = zip.readUInt32LE(at + 42)
    const name = zip.toString('utf8', at + 46, at + 46 + nameLen)
    if (/^([^/]+\/)?plugin\.json$/.test(name)) found.push({ name, method, size, local })
    at += 46 + nameLen + extraLen + commentLen
  }
  found.sort((a, b) => a.name.length - b.name.length)
  const f = found[0]
  if (!f) throw new Error('the zip has no plugin.json at its top or inside one folder')
  if (f.size > 1024 * 1024) throw new Error('its plugin.json is too big')
  if (zip.readUInt32LE(f.local) !== 0x04034b50) throw new Error('the zip is damaged')
  const start = f.local + 30 + zip.readUInt16LE(f.local + 26) + zip.readUInt16LE(f.local + 28)
  const raw = zip.subarray(start, start + f.size)
  const data = f.method === 0 ? raw : f.method === 8 ? inflateRawSync(raw, { maxOutputLength: 4 * 1024 * 1024 }) : null
  if (!data) throw new Error('its plugin.json is packed in a way not read here (store or deflate it)')
  return JSON.parse(data.toString('utf8'))
}

// ---------------------------------------------------------------- one entry against its release
async function github(path) {
  const res = await fetch('https://api.github.com/' + path, {
    headers: { Accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) },
  })
  return { status: res.status, body: res.status === 200 ? await res.json() : null }
}

export async function checkRelease(e) {
  const out = []
  const where = `${e.repo}@${e.tag}`
  const rel = await github(`repos/${e.repo}/releases/tags/${encodeURIComponent(e.tag)}`)
  if (rel.status !== 200) return [`${e.id}: there is no release ${where} on GitHub`]
  if (rel.body.draft || rel.body.prerelease) out.push(`${e.id}: ${where} is a draft or a pre-release`)
  const asset = (rel.body.assets ?? []).find((a) => a.name === e.asset)
  if (!asset) return [...out, `${e.id}: ${where} has no asset ${e.asset}`]
  if (asset.digest !== `sha256:${e.sha256}`) out.push(`${e.id}: GitHub records ${asset.digest || 'no SHA-256'} for ${e.asset}, the entry says sha256:${e.sha256}`)
  if (asset.size > MAX_ZIP) return [...out, `${e.id}: ${e.asset} is bigger than ${MAX_ZIP / 1048576} MB`]
  const zipRes = await fetch(asset.browser_download_url)
  if (zipRes.status !== 200) return [...out, `${e.id}: ${e.asset} could not be downloaded (${zipRes.status})`]
  try {
    const m = pluginJsonOf(Buffer.from(await zipRes.arrayBuffer()))
    for (const k of ['id', 'version', 'kind', 'api'])
      if (String(m[k] ?? '') !== String(e[k])) out.push(`${e.id}: its plugin.json says ${k} "${m[k] ?? ''}", the entry "${e[k]}"`)
    const said = [...(m.permissions ?? [])].sort().join(', '), listed = [...e.permissions].sort().join(', ')
    if (said !== listed) out.push(`${e.id}: its plugin.json asks for [${said}], the entry lists [${listed}]`)
  } catch (err) { out.push(`${e.id}: ${err.message}`) }
  if (e.image) {
    const img = await fetch(`https://raw.githubusercontent.com/${e.repo}/${encodeURIComponent(e.tag)}/${e.image}`, { method: 'HEAD' })
    const type = (img.headers.get('content-type') || '').split(';')[0]
    const size = Number(img.headers.get('content-length') || 0)
    if (img.status !== 200) out.push(`${e.id}: there is no ${e.image} in ${where}`)
    else if (!IMAGE_TYPES.includes(type)) out.push(`${e.id}: ${e.image} is not a PNG, JPEG or WebP picture (${type || 'no type'})`)
    else if (size > MAX_IMAGE) out.push(`${e.id}: ${e.image} is bigger than 2 MB`)
  }
  return out
}

// ---------------------------------------------------------------- the whole list, and what a pull request may change
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const listAt = (ref) => { try { return JSON.parse(git('show', `${ref}:plugins.json`)) } catch { return { plugins: [] } } }

export function checkList(list, schema) {
  const out = validate(list, schema)
  if (out.length) return out
  // the one every drawing plugin is better with stands first, the others in order of id
  const FIRST = ['com.polybuilder.prompt-writer']
  const ids = list.plugins.map((p) => p.id)
  ids.forEach((id, i) => {
    if (i && ids.indexOf(id) < i) out.push(`${id} is listed twice`)
    else if (i && FIRST.includes(id)) out.push(`${id} stands first in the list`)
    else if (i && !FIRST.includes(ids[i - 1]) && ids[i - 1] >= id) out.push(`${id} must come before ${ids[i - 1]} (the list is in order of id)`)
  })
  // PolyBuilder's own plugins are released from Flammans/polybuilder-plugins, and only from there
  for (const p of list.plugins ?? [])
    if (String(p.id).startsWith('com.polybuilder.') !== (p.repo === OURS))
      out.push(`${p.id}: com.polybuilder.* ids belong to ${OURS}, and it releases nothing else`)
  return out
}

async function main() {
  const base = process.env.BASE || 'HEAD~1', head = process.env.HEAD_REF || 'HEAD'
  const problems = []
  if (process.env.TRUSTED !== 'true') {
    const changed = git('diff', '--name-only', `${base}...${head}`).split('\n').filter(Boolean)
    for (const f of changed) if (f !== 'plugins.json') problems.push(`${f}: a pull request from outside changes plugins.json only`)
  }
  const schema = JSON.parse(readFileSync(new URL('../plugins.schema.json', import.meta.url), 'utf8'))   // the base's, trusted
  const list = listAt(head)
  problems.push(...checkList(list, schema))
  if (!problems.length) {
    const before = new Map((listAt(base).plugins ?? []).map((p) => [p.id, JSON.stringify(p)]))
    const touched = list.plugins.filter((p) => before.get(p.id) !== JSON.stringify(p))
    for (const e of touched) problems.push(...await checkRelease(e))
    console.log(`${list.plugins.length} listed, ${touched.length} new or changed and checked against their releases`)
  }
  const said = problems.length ? problems.map((p) => '- ' + p).join('\n') : 'All good.'
  console.log(said)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### plugins.json\n\n${said}\n`)
  process.exit(problems.length ? 1 : 0)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
