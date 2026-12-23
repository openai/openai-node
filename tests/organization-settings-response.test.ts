import { expect, expectTypeOf, test, vi } from 'vitest';
import OpenAI from 'openai';

test.each([true, false])('organization settings nullable response values (%s)', async (hasValues) => {
  const profile = {
    title: hasValues ? 'Synthetic organization' : null,
    name: hasValues ? 'synthetic-organization' : null,
    description: hasValues ? 'Synthetic organization description' : null,
  };
  const creation = hasValues
    ? {
        service_account_keys: { allowed: true },
        user_owned_project_keys: { allowed: false },
      }
    : null;
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(
      Response.json({
        object: 'organization',
        id: 'org_synthetic',
        created_at: 123,
        personal: false,
        ...profile,
      }),
    )
    .mockResolvedValueOnce(Response.json({ object: 'organization.api_key_settings', creation }));
  const client = new OpenAI({
    apiKey: null,
    adminAPIKey: 'synthetic-admin-key',
    baseURL: 'https://example.test/v1',
    maxRetries: 0,
    fetch,
  });

  const organization = await client.admin.organization.retrieve();
  expect(organization.title).toBe(profile.title);
  expect(organization.name).toBe(profile.name);
  expect(organization.description).toBe(profile.description);
  const settings = await client.admin.organization.apiKeySettings.retrieve();
  if (hasValues) {
    expect(settings.creation?.service_account_keys.allowed).toBe(true);
    expect(settings.creation?.user_owned_project_keys.allowed).toBe(false);
  } else {
    expect(settings.creation).toBeNull();
  }
  expect(fetch.mock.calls.map(([request]) => new URL(String(request)).pathname)).toEqual([
    '/v1/organization',
    '/v1/organization/api_key_settings',
  ]);
});

test('organization update inputs require at least one field', () => {
  type Organization = OpenAI['admin']['organization'];
  type ProfileUpdate = Parameters<Organization['update']>[0];
  type KeySettingsUpdate = Parameters<Organization['apiKeySettings']['update']>[0];

  expectTypeOf<Record<never, never>>().not.toExtend<ProfileUpdate>();
  expectTypeOf<{ title: string }>().toExtend<ProfileUpdate>();
  expectTypeOf<{ description: '' }>().toExtend<ProfileUpdate>();
  expectTypeOf<{ title: string; description: string }>().toExtend<ProfileUpdate>();

  interface Allowance {
    allowed: boolean;
  }
  expectTypeOf<{ creation: Record<never, never> }>().not.toExtend<KeySettingsUpdate>();
  expectTypeOf<{ creation: { service_account_keys: Allowance } }>().toExtend<KeySettingsUpdate>();
  expectTypeOf<{ creation: { user_owned_project_keys: Allowance } }>().toExtend<KeySettingsUpdate>();
  expectTypeOf<{
    creation: { service_account_keys: Allowance; user_owned_project_keys: Allowance };
  }>().toExtend<KeySettingsUpdate>();
});
