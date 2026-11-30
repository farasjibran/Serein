import assert from 'node:assert/strict';

/**
 * Update the Homebrew cask with checksums for both macOS architectures.
 * @param {string} source Existing cask source.
 * @param {string} version Release version.
 * @param {{arm: string, intel: string}} checksums Package checksums.
 * @returns {string} Updated cask source.
 */
export function updateCask(source, version, checksums) {
  assert.match(source, /^  version "[^"]+"$/m, 'Cannot locate Homebrew cask version');
  const checksumPattern = /^  sha256 (?:"[0-9a-f]{64}"|arm: "[0-9a-f]{64}", intel: "[0-9a-f]{64}")$/m;
  assert.match(source, checksumPattern, 'Cannot locate Homebrew cask checksums');
  assert.match(source, /^  url "[^"\n]*macOS-(?:ARM64|#\{arch\})\.zip"$/m,
    'Cannot locate Homebrew cask URL');
  for (const checksum of [checksums.arm, checksums.intel]) {
    assert.match(checksum, /^[0-9a-f]{64}$/, 'Invalid Homebrew cask checksum');
  }

  return source
    .replace(/^  version "[^"]+"$/m, `  version "${version}"`)
    .replace(checksumPattern, `  sha256 arm: "${checksums.arm}", intel: "${checksums.intel}"`)
    .replace(/macOS-(?:ARM64|#\{arch\})\.zip/g, 'macOS-#{arch}.zip')
    .replace(/^  depends_on arch: :arm64\n/m, '')
    .replace(/^  arch arm: "ARM64", intel: "X64"\n\n/m, '')
    .replace(/^  url /m, '  arch arm: "ARM64", intel: "X64"\n\n  url ');
}
