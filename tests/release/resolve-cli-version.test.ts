import { describe, expect, it } from 'vitest';
import { resolveCliVersion } from '../../buildTools/vite-cli-shared';

describe('resolveCliVersion', () => {
  const packageJson = { version: '0.1.0' };

  it('uses package.json when HAGI_CLI_VERSION is not set', () => {
    expect(resolveCliVersion(packageJson, {})).toBe('0.1.0');
    expect(resolveCliVersion(packageJson, { HAGI_CLI_VERSION: '  ' })).toBe('0.1.0');
  });

  it('uses the server release version from HAGI_CLI_VERSION', () => {
    expect(resolveCliVersion(packageJson, { HAGI_CLI_VERSION: '0.2.7' })).toBe('0.2.7');
    expect(resolveCliVersion(packageJson, { HAGI_CLI_VERSION: '0.1.0-beta.107' })).toBe('0.1.0-beta.107');
  });

  it('fails the build for a value that is not SemVer', () => {
    expect(() => resolveCliVersion(packageJson, { HAGI_CLI_VERSION: 'latest' })).toThrow(/HAGI_CLI_VERSION must be a SemVer/);
    expect(() => resolveCliVersion(packageJson, { HAGI_CLI_VERSION: 'v0.2.7' })).toThrow(/HAGI_CLI_VERSION/);
  });
});
