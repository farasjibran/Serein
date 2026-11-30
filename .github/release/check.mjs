// Offline release smoke; never invokes semantic-release publishing or Apple services.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load } from 'js-yaml';
import { analyzeCommits } from '@semantic-release/commit-analyzer';
import { generateNotes } from '@semantic-release/release-notes-generator';
import getLastRelease from './node_modules/semantic-release/lib/get-last-release.js';
import { generateReleaseNotes } from './notes.mjs';
import { updateCask } from './cask.mjs';

const logger = { log() {} };
for (const [message, expected] of [
  ['fix(ui): fix scrolling', 'patch'], ['feat(ui): add search', 'minor'],
  ['feat!: change storage format', 'major'], ['docs: update guide', null],
]) {
  assert.equal(await analyzeCommits({ preset: 'conventionalcommits' }, {
    cwd: process.cwd(), logger, commits: [{ message, hash: 'abcdef1' }],
  }), expected);
}
assert.equal(getLastRelease({
  branch: { type: 'release', tags: [
    { version: '1.1.0-nightly.20260913.9', gitTag: 'v1.1.0-nightly.20260913.9', channels: [null] },
    { version: '1.0.0', gitTag: 'v1.0.0', channels: [null] },
  ] }, options: { tagFormat: 'v${version}' },
}).version, '1.0.0');
const notes = await generateNotes({ preset: 'conventionalcommits' }, {
  cwd: process.cwd(), logger, options: { repositoryUrl: 'https://github.com/example/serein' },
  commits: [{ message: 'fix(ui): fix scrolling', hash: 'abcdef1' }],
  lastRelease: { gitTag: 'v1.0.0' }, nextRelease: { version: '1.0.1', gitTag: 'v1.0.1' },
});
assert(notes.includes('fix scrolling'));

const releaseNotesContext = {
  cwd: process.cwd(), logger, options: { repositoryUrl: 'https://github.com/ViceVerse-cz/Serein' },
  commits: [
    { hash: 'eb98a663421d6e142fe0f5f3be6f175a1b95a8e9', author: { name: 'Release Note Author', email: 'release-note-author@example.invalid' }, message: 'feat(ui): add category and channel permission settings (#149)' },
    { hash: 'baec1dfc7b5755b0f063a1ea16d05f81936d0dc0', author: { name: 'Audio Note Author', email: 'audio-note-author@example.invalid' }, message: 'feat(audio): bundle notification sounds (#140)' },
  ],
  lastRelease: { gitTag: 'v1.0.0' },
  nextRelease: { version: '1.0.0', gitHead: 'v1.0.0-nightly.10.1' },
};
const prodNotes = await generateReleaseNotes('production', { preset: 'conventionalcommits' }, releaseNotesContext);
assert(prodNotes.includes('category and channel permission settings'));
assert(prodNotes.includes('notification sounds'));
assert(prodNotes.includes('by Release Note Author'));
assert(prodNotes.includes('[#149](https://github.com/ViceVerse-cz/Serein/pull/149)'));
assert(prodNotes.includes('## New Contributors'));
assert(prodNotes.indexOf('## New Contributors') > prodNotes.indexOf('notification sounds'));
assert(prodNotes.includes('Release Note Author made their first contribution'));

const nightlyNotes = await generateReleaseNotes('nightly', { preset: 'conventionalcommits' }, releaseNotesContext);
assert(nightlyNotes.includes('category and channel permission settings'));
assert(!nightlyNotes.includes('notification sounds'));

const workflow = load(readFileSync('.github/workflows/release.yml', 'utf8'));
assert.deepEqual(Object.keys(workflow.on), ['schedule', 'workflow_dispatch']);
assert(workflow.jobs.build.strategy.matrix.os.includes('windows-11-arm'));
assert(workflow.jobs.build.strategy.matrix.os.includes('macos-15-intel'));
const intelXcode = workflow.jobs.build.steps.find(step => step.name === 'Select Xcode with macOS 26 SDK');
assert(intelXcode.run.includes('Xcode_26.3.app'));
const ciWorkflow = load(readFileSync('.github/workflows/ci.yml', 'utf8'));
const draftPackage = ciWorkflow.jobs['intel-draft-package'];
assert.equal(draftPackage['runs-on'], 'macos-15-intel');
assert(draftPackage.if.includes('draft == true'));
const draftUpload = draftPackage.steps.find(step => step.uses?.startsWith('actions/upload-artifact@'));
assert.equal(draftUpload.with.path, 'Serein-macOS-X64-adhoc.zip');
assert.equal(draftUpload.with.archive, false);
assert.equal(draftPackage.env.CARGO_PROFILE_RELEASE_LTO, 'off');
assert.equal(draftPackage.env.CARGO_PROFILE_RELEASE_CODEGEN_UNITS, '16');
assert(draftPackage.steps.some(step => step.uses?.startsWith('Swatinem/rust-cache@')));

// Exercise the workflow commands with a synthetic lipo that checks order and architecture.
function checkMacPackageCommand(command, runnerArch, binaryArch, succeeds) {
  const directory = mkdtempSync(join(tmpdir(), 'serein-package-'));
  try {
    const bin = join(directory, 'bin');
    mkdirSync(bin);
    for (const name of ['cargo', 'codesign', 'ditto']) {
      writeFileSync(join(bin, name), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    }
    writeFileSync(join(bin, 'lipo'), `#!/bin/sh
      [ "$#" -eq 3 ] && [ "$1" = 'dist/Serein.app/Contents/MacOS/serein' ] &&
        [ "$2" = '-verify_arch' ] && [ "$3" = "$SYNTHETIC_BINARY_ARCH" ]
    `, { mode: 0o755 });
    const run = () => execFileSync('bash', ['-e', '-c', command], {
      cwd: directory,
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PACKAGE_ROOT: 'dist',
        RUNNER_OS: 'macOS', RUNNER_ARCH: runnerArch, SYNTHETIC_BINARY_ARCH: binaryArch,
        TAG: 'v1.2.3', GITHUB_ENV: join(directory, 'github-env') },
      stdio: 'pipe',
    });
    if (succeeds) assert.doesNotThrow(run);
    else assert.throws(run);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
const releasePackage = workflow.jobs.build.steps.find(step => step.name === 'Package app');
const draftArchive = draftPackage.steps.find(step => step.name === 'Verify and archive Intel app');
for (const [runnerArch, binaryArch] of [['X64', 'x86_64'], ['ARM64', 'arm64']]) {
  checkMacPackageCommand(releasePackage.run, runnerArch, binaryArch, true);
  checkMacPackageCommand(releasePackage.run, runnerArch, 'ppc', false);
}
checkMacPackageCommand(draftArchive.run, 'X64', 'x86_64', true);
checkMacPackageCommand(draftArchive.run, 'X64', 'arm64', false);
const caskSource = readFileSync('Casks/serein.rb', 'utf8');
const checksums = { arm: 'a'.repeat(64), intel: 'b'.repeat(64) };
const cask = updateCask(caskSource, '1.2.3', checksums);
assert(cask.includes('arch arm: "ARM64", intel: "X64"'));
assert(cask.includes(`sha256 arm: "${checksums.arm}", intel: "${checksums.intel}"`));
assert(cask.includes('macOS-#{arch}.zip'));
assert(!cask.includes('depends_on arch: :arm64'));
assert.equal(updateCask(cask, '1.2.3', checksums), cask);
assert.throws(() => updateCask(caskSource, '1.2.3', { ...checksums, intel: 'invalid' }));
const nextChecksums = { arm: 'c'.repeat(64), intel: 'd'.repeat(64) };
const nextCask = updateCask(cask, '1.2.4', nextChecksums);
assert(nextCask.includes('version "1.2.4"'));
assert(nextCask.includes(`sha256 arm: "${nextChecksums.arm}", intel: "${nextChecksums.intel}"`));
assert.throws(() => updateCask(cask.replace('macOS-#{arch}.zip', 'other.zip'), '1.2.3', checksums));
for (const job of [...Object.values(workflow.jobs), draftPackage]) {
  for (const step of job.steps ?? []) {
    if (step.run && step.shell !== 'pwsh') execFileSync('bash', ['-n'], { input: step.run });
  }
}
execFileSync('bash', ['-n', 'packaging/macos/sign-release.sh']);
execFileSync('bash', ['packaging/macos/test_sign_release.sh'], { stdio: 'inherit' });
execFileSync(process.env.PYTHON || 'python3', ['-c', `
import glob, os, pathlib, shutil, subprocess, tempfile, tomllib
root = pathlib.Path.cwd()
manifest = tomllib.loads((root / 'Cargo.toml').read_text())
with tempfile.TemporaryDirectory() as directory:
    fixture = pathlib.Path(directory)
    paths = ['Cargo.toml', 'Cargo.lock', 'fuzz/Cargo.lock', 'packaging/macos/Info.plist']
    for member in manifest['workspace']['members']:
        paths.extend(glob.glob(member + '/Cargo.toml'))
    for path in paths:
        (fixture / path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / path, fixture / path)
    os.chdir(fixture)
    for version in ['1.2.3-nightly.20260913.9', '1.2.3']:
        subprocess.run([os.sys.executable, str(root / '.github/release/version.py'), version], check=True)
        assert tomllib.loads(pathlib.Path('Cargo.toml').read_text())['workspace']['package']['version'] == version
        for lock in ['Cargo.lock', 'fuzz/Cargo.lock']:
            packages = tomllib.loads(pathlib.Path(lock).read_text())['package']
            original = tomllib.loads((root / lock).read_text())['package']
            assert [p for p in packages if 'source' in p] == [p for p in original if 'source' in p]
            assert next(p['version'] for p in packages if p['name'] == 'model' and 'source' not in p) == version
    import plistlib
    assert plistlib.loads(pathlib.Path('packaging/macos/Info.plist').read_bytes())['CFBundleShortVersionString'] == '1.2.3'
`], { stdio: 'inherit' });
console.log('Release smoke passed: semantic bumps/notes, nightly isolation, manifest/lock versions, YAML and shell syntax.');
