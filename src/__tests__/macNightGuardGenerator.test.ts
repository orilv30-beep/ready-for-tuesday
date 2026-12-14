import { describe, expect, it } from 'vitest';
import { cloneDefaultNightGuardSettings } from '../lib/constants';
import {
  buildNightGuardRedirectUrl,
  generateMacNightGuardInstaller,
} from '../lib/macNightGuardGenerator';

describe('macNightGuardGenerator', () => {
  it('builds safe #night-guard?from=safari redirect URLs', () => {
    expect(
      buildNightGuardRedirectUrl(
        'https://orilv30-beep.github.io/ready-for-tuesday/?foo=1#old',
      ),
    ).toBe('https://orilv30-beep.github.io/ready-for-tuesday/#night-guard?from=safari');

    expect(buildNightGuardRedirectUrl("javascript:alert('xss')")).toBe(
      'https://orilv30-beep.github.io/ready-for-tuesday/#night-guard?from=safari',
    );
  });

  it('generates macOS installer with 23:00/23:15/23:30/06:30 schedule, Safari loop, BSD date, and uninstall script', () => {
    const config = cloneDefaultNightGuardSettings();
    const script = generateMacNightGuardInstaller(
      config,
      'https://orilv30-beep.github.io/ready-for-tuesday/',
    );

    expect(script).toContain("WARNING_TIME='23:00'");
    expect(script).toContain("LOCK_TIME='23:15'");
    expect(script).toContain("SLEEP_TIME='23:30'");
    expect(script).toContain("UNLOCK_TIME='06:30'");
    expect(script).toContain('REPEAT_INTERVAL_MIN=15');
    expect(script).toContain("'youtube.com'");
    expect(script).not.toContain('netflix.com');
    expect(script).toContain("'IINA' 'VLC' 'QuickTime Player' 'Steam'");
    expect(script).toContain('repeat with idx from tabCount to 1 by -1');
    expect(script).toContain('tabUrl does not contain "#night-guard"');
    expect(script).toContain('date -v-1d +%Y-%m-%d');
    expect(script).toContain('10#$(date +%H)');
    expect(script).toContain('pmset sleepnow');
    expect(script).toContain('uninstall.sh');
  });

  it('filters out malicious domain and app inputs from generated script', () => {
    const config = {
      ...cloneDefaultNightGuardSettings(),
      blocked_domains: ['youtube.com', 'evil.com; rm -rf /', 'bad domain'],
      blocked_apps: ['VLC', 'Steam"; do shell script "id', '$(whoami)'],
    };

    const script = generateMacNightGuardInstaller(
      config,
      'http://localhost:5173/',
    );

    expect(script).toContain("BLOCKED_DOMAINS=('youtube.com')");
    expect(script).toContain("BLOCKED_APPS=('VLC')");
    expect(script).not.toContain('evil.com');
    expect(script).not.toContain('rm -rf /');
    expect(script).not.toContain('do shell script "id');
    expect(script).not.toContain('$(whoami)');
  });

  it('embeds salted SHA-256 hash, release app, and dual-agent override checks when partner password is set', () => {
    const salt = '0123456789abcdef0123456789abcdef';
    const hash =
      'a'.repeat(64);
    const config = {
      ...cloneDefaultNightGuardSettings(),
      override_password_salt: salt,
      override_password_hash: hash,
    };

    const script = generateMacNightGuardInstaller(
      config,
      'https://orilv30-beep.github.io/ready-for-tuesday/',
    );

    expect(script).toContain(`OVERRIDE_SALT='${salt}'`);
    expect(script).toContain(`OVERRIDE_HASH='${hash}'`);
    expect(script).toContain('override.sh');
    expect(script).toContain('שחרור שומר לילה.app');
    expect(script).toContain('osacompile');
    expect(script).toContain('/usr/bin/shasum -a 256');
    expect(script).toContain('override.env');
    expect(script).toContain('<integer>30</integer>');
    expect(script).toContain('uninstall.sh');
  });

  it('sanitizes non-hex override_password_salt and override_password_hash values', () => {
    const config = {
      ...cloneDefaultNightGuardSettings(),
      override_password_salt: "evil'; rm -rf / #",
      override_password_hash: '$(cat /etc/passwd)',
    };

    const script = generateMacNightGuardInstaller(
      config,
      'https://orilv30-beep.github.io/ready-for-tuesday/',
    );

    expect(script).toContain("OVERRIDE_SALT=''");
    expect(script).toContain("OVERRIDE_HASH=''");
    expect(script).not.toContain('rm -rf /');
    expect(script).not.toContain('/etc/passwd');
  });
});

