import fs from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

// One version per behavior boundary, so a handful of servers cover the legacy
// names, item flattening, named windows, durability and item-component paths.
const BOUNDARY_VERSIONS = [
  '1.8.8', // oldest supported
  '1.12.2', // last legacy names and textures
  '1.13.2', // item flattening
  '1.18.2', // modern named windows
  '1.19.4', // {Damage} durability
  '1.20.6', // item components
]

// Consumers resolve these inside our caret ranges, so a release can reach them
// without this package publishing anything.
const TRACKED_PACKAGES = ['mineflayer', 'minecraft-data', 'minecraft-assets']

function supported() {
  return require('mineflayer/lib/version')
}

function installedVersion(name) {
  return require(`${name}/package.json`).version
}

// The 26.x scheme dropped the leading "1." and needs the Java 25 runtime.
function javaFor(version) {
  return Number.parseInt(version, 10) >= 26 ? '25' : '21'
}

function entries(versions) {
  return [...new Set(versions)].map((version) => ({ version, java: javaFor(version) }))
}

function emitMatrix(versions, reason) {
  console.log(`matrix=${JSON.stringify(entries(versions))}`)
  if (reason) console.log(`reason=${reason}`)
}

function compareVersions(left, right) {
  const a = left.split('.').map(Number)
  const b = right.split('.').map(Number)
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0)
    if (difference !== 0) return difference
  }
  return 0
}

function readBaseline(args) {
  const index = args.indexOf('--baseline')
  const path = index === -1 ? undefined : args[index + 1]
  if (!path) {
    console.error('canary needs --baseline <file>, written by the snapshot command')
    process.exit(1)
  }
  return JSON.parse(fs.readFileSync(path, 'utf8'))
}

function snapshot() {
  return {
    versions: supported().testedVersions,
    packages: Object.fromEntries(TRACKED_PACKAGES.map((name) => [name, installedVersion(name)])),
  }
}

function emitCanaryMatrix(baseline) {
  const { testedVersions, latestSupportedVersion } = supported()

  const untested = testedVersions.filter((version) => !baseline.versions.includes(version))
  if (untested.length > 0) {
    emitMatrix(untested, `new-version-support:${untested.join(',')}`)
    return
  }

  const moved = TRACKED_PACKAGES.filter(
    (name) => compareVersions(installedVersion(name), baseline.packages[name]) > 0,
  )
  if (moved.length > 0) {
    const changed = moved.map((name) => `${name}@${installedVersion(name)}`).join(',')
    emitMatrix([latestSupportedVersion], `new-packages:${changed}`)
    return
  }

  emitMatrix([], 'up-to-date')
}

const [command, ...args] = process.argv.slice(2)

switch (command) {
  case 'all':
    emitMatrix(supported().testedVersions)
    break
  case 'boundaries':
    emitMatrix([...BOUNDARY_VERSIONS, supported().latestSupportedVersion])
    break
  case 'latest':
    console.log(`version=${supported().latestSupportedVersion}`)
    console.log(`java=${javaFor(supported().latestSupportedVersion)}`)
    break
  case 'snapshot':
    console.log(JSON.stringify(snapshot()))
    break
  case 'canary':
    emitCanaryMatrix(readBaseline(args))
    break
  default:
    console.error('usage: versions.mjs <all|boundaries|latest|snapshot|canary> [--baseline <file>]')
    process.exitCode = 1
}
