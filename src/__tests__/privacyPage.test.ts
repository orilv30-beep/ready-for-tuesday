/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const privacyHtmlPath = resolve(process.cwd(), 'public/privacy.html');
const html = readFileSync(privacyHtmlPath, 'utf8');

describe('public/privacy.html', () => {
  it('declares Hebrew RTL on the root html element and includes an English LTR section', () => {
    expect(html).toMatch(/<html\b[^>]*\blang="he"[^>]*\bdir="rtl"[^>]*>/);
    expect(html).toMatch(/<section\b[^>]*\blang="en"[^>]*\bdir="ltr"[^>]*>/);
  });

  it('includes required contact, permissions link, app references, and Google Limited Use disclosure', () => {
    expect(html).toContain('orilv30@gmail.com');
    expect(html).toContain('https://myaccount.google.com/permissions');
    expect(html).toContain('izun-zugi.vercel.app');
    expect(html).toContain('Limited Use');
    expect(html).toContain(
      'https://developers.google.com/terms/api-services-user-data-policy',
    );
  });

  it('does not falsely describe Google Calendar access as read-only and has no scripts', () => {
    expect(html).not.toContain('קריאה בלבד');
    expect(html.toLowerCase()).not.toContain('read-only');
    expect(html.toLowerCase()).not.toContain('<script');
  });
});
