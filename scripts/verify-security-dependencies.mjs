import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const { satisfies } = require('semver')
const fromConsumer = name => createRequire(require.resolve(name))
const workboxRequire = fromConsumer('workbox-build')
const builderRequire = fromConsumer('app-builder-lib')
const universalRequire = fromConsumer('@electron/universal')
const asarRequire = fromConsumer('@electron/asar')
const asar = require('@electron/asar')

const fixture = async (t, files) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'ogame-security-deps-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  for (const [name, contents] of Object.entries(files)) {
    const filename = path.join(directory, name)
    await mkdir(path.dirname(filename), { recursive: true })
    await writeFile(filename, contents)
  }
  return directory
}

test('active Workbox and Electron consumers resolve patched glob and minimatch versions', () => {
  const globVersion = workboxRequire('glob/package.json').version
  assert.ok(satisfies(globVersion, '>=14.0.2'), `Workbox glob ${globVersion} is vulnerable to CVE-2026-118773`)

  const globRequire = createRequire(workboxRequire.resolve('glob'))
  for (const [consumer, load] of [['glob', globRequire], ['app-builder-lib', builderRequire], ['@electron/universal', universalRequire]]) {
    const version = load('minimatch/package.json').version
    assert.ok(satisfies(version, '>=11.0.1'), `${consumer} minimatch ${version} is vulnerable to CVE-2026-118764`)
  }
})

test('legacy ASAR consumers retain callback glob and default-function minimatch APIs', async t => {
  const directory = await fixture(t, { 'entry.js': 'entry', 'nested/module.js': 'module', 'ignored.txt': 'text' })
  const legacyGlob = asarRequire('glob')
  const legacyMinimatch = asarRequire('minimatch')
  assert.ok(satisfies(asarRequire('glob/package.json').version, '<9'))
  assert.ok(satisfies(asarRequire('minimatch/package.json').version, '<7'))
  assert.equal(typeof legacyGlob.glob, 'function')
  assert.equal(typeof legacyMinimatch, 'function')
  const matches = await promisify(legacyGlob.glob)('**/*.js', { cwd: directory })
  assert.deepEqual(matches.sort(), ['entry.js', 'nested/module.js'])
  assert.equal(legacyMinimatch('nested/module.js', '**/*.js'), true)
  assert.equal(legacyMinimatch('ignored.txt', '**/*.js'), false)
})

test('Workbox precache enumeration still honors patterns, ignores and content revisions', async t => {
  const directory = await fixture(t, {
    'index.html': '<html>game</html>',
    'assets/app.js': 'console.log(1)',
    'assets/app.js.map': 'source map',
    'ignored/private.js': 'private',
    'README.txt': 'not cached'
  })
  const { getManifest } = require('workbox-build')
  const options = { globDirectory: directory, globPatterns: ['**/*.{html,js}'], globIgnores: ['ignored/**'] }
  const before = await getManifest(options)
  assert.deepEqual(before.warnings, [])
  assert.equal(before.count, 2)
  assert.deepEqual(before.manifestEntries.map(entry => entry.url).sort(), ['assets/app.js', 'index.html'])
  for (const entry of before.manifestEntries) assert.match(entry.revision, /^[a-f0-9]{32}$/)

  await writeFile(path.join(directory, 'assets/app.js'), 'console.log(2)')
  const after = await getManifest(options)
  const revision = (manifest, url) => manifest.manifestEntries.find(entry => entry.url === url).revision
  assert.notEqual(revision(before, 'assets/app.js'), revision(after, 'assets/app.js'))
  assert.equal(revision(before, 'index.html'), revision(after, 'index.html'))
})

test('Electron FileMatcher preserves the project release allowlist and node_modules exclusion', async t => {
  const files = {
    'docs/index.html': 'game',
    'docs/assets/app.js': 'app',
    'dist-electron/main.js': 'main',
    'public/favicon.ico': 'icon',
    LICENSE: 'license',
    'package.json': '{}',
    'docs/node_modules/hidden/index.js': 'must not ship',
    'node_modules/hidden/index.js': 'must not ship',
    'src/main.ts': 'source',
    'pkg/old-release.exe': 'old release'
  }
  const directory = await fixture(t, files)
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const { FileMatcher } = require('app-builder-lib/out/fileMatcher.js')
  const filter = new FileMatcher(directory, path.join(directory, 'release'), value => value, pkg.build.files).createFilter()
  const included = []
  for (const name of Object.keys(files)) {
    const filename = path.join(directory, name)
    if (filter(filename, await stat(filename))) included.push(name)
  }
  assert.deepEqual(included.sort(), ['LICENSE', 'dist-electron/main.js', 'docs/assets/app.js', 'docs/index.html', 'package.json', 'public/favicon.ico'])
  assert.equal(filter(path.join(directory, 'docs'), await stat(path.join(directory, 'docs'))), true)
})

test('legacy ASAR packaging still crawls files and applies unpack glob patterns', async t => {
  const directory = await fixture(t, { 'source/main.js': 'console.log(1)', 'source/vendor/native.node': 'native binary fixture' })
  const archive = path.join(directory, 'app.asar')
  await asar.createPackageWithOptions(path.join(directory, 'source'), archive, { unpack: '*.node' })
  assert.equal(asar.extractFile(archive, 'main.js').toString(), 'console.log(1)')
  assert.equal(asar.extractFile(archive, 'vendor/native.node').toString(), 'native binary fixture')
  assert.equal(asar.statFile(archive, 'vendor/native.node').unpacked, true)
})

test('universal consumers retain named minimatch with matchBase allowlist behavior', () => {
  const { minimatch } = universalRequire('minimatch')
  assert.equal(typeof minimatch, 'function')
  assert.equal(minimatch('native/arm64-only.node', '*-only.node', { matchBase: true }), true)
  assert.equal(minimatch('native/arm64-only.node', '*-only.node'), false)
  assert.equal(minimatch('native/unexpected.js', '*-only.node', { matchBase: true }), false)
})

// @electron/universal is a macOS packager whose ASAR path handling assumes '/'.
test('universal ASAR merging applies single-architecture allowlists with patched minimatch', {
  skip: process.platform === 'win32' ? 'macOS universal ASAR path handling is unsupported on Windows' : false
}, async t => {
  const directory = await fixture(t, {
    'x64/shared.js': 'shared application code',
    'x64/x64-only.txt': 'x64 resources',
    'arm64/shared.js': 'shared application code',
    'arm64/arm64-only.txt': 'arm64 resources'
  })
  const x64AsarPath = path.join(directory, 'x64.asar')
  const arm64AsarPath = path.join(directory, 'arm64.asar')
  const outputAsarPath = path.join(directory, 'universal.asar')
  await asar.createPackage(path.join(directory, 'x64'), x64AsarPath)
  await asar.createPackage(path.join(directory, 'arm64'), arm64AsarPath)
  const { mergeASARs } = universalRequire('./asar-utils.js')
  await assert.rejects(mergeASARs({ x64AsarPath, arm64AsarPath, outputAsarPath, singleArchFiles: '*.node' }), /not covered by allowList rule/)
  await mergeASARs({ x64AsarPath, arm64AsarPath, outputAsarPath, singleArchFiles: '*-only.txt' })
  assert.equal(asar.extractFile(outputAsarPath, 'shared.js').toString(), 'shared application code')
  assert.equal(asar.extractFile(outputAsarPath, 'x64-only.txt').toString(), 'x64 resources')
  assert.equal(asar.extractFile(outputAsarPath, 'arm64-only.txt').toString(), 'arm64 resources')
})
