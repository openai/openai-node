// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import * as EventTypesAPI from './event-types';
import { EventTypes } from './event-types';
import { APIPromise } from '../../../../core/api-promise';
import { CursorPage, type CursorPageParams, PagePromise } from '../../../../core/pagination';
import { RequestOptions } from '../../../../internal/request-options';
import { path } from '../../../../internal/utils/path';
import {
  normalizeRequestOptionsForQuery,
  type QueryParams,
  type QueryRequestOptions,
} from '../../../../internal/query-request-options';

function resolveResourceRequestOptions(
  options: RequestOptions | undefined,
  buildOptions: (options: RequestOptions | undefined) => RequestOptions | Promise<RequestOptions>,
): Promise<RequestOptions> {
  return Promise.resolve(options).then(buildOptions);
}

export class Webhooks extends APIResource {
  eventTypes: EventTypesAPI.EventTypes = new EventTypesAPI.EventTypes(this._client);

  /**
   * Creates a webhook endpoint and returns its signing secret once. If a retry
   * reports that the URL already exists after a lost response, list the endpoints
   * and rotate the matching endpoint's secret.
   *
   * @example
   * ```ts
   * const organizationWebhookEndpointWithSecret =
   *   await client.admin.organization.webhooks.create({
   *     event_types: ['safety.warning_issued'],
   *     name: 'Safety warnings',
   *     url: 'https://example.com/openai/webhooks',
   *   });
   * ```
   */
  create(
    body: WebhookCreateParams,
    options?: RequestOptions,
  ): APIPromise<OrganizationWebhookEndpointWithSecret> {
    return this._client.post(
      '/organization/webhook_endpoints',
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        maxRetries: options?.maxRetries ?? 0,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Retrieves a webhook endpoint for the authenticated organization.
   *
   * @example
   * ```ts
   * const organizationWebhookEndpoint =
   *   await client.admin.organization.webhooks.retrieve(
   *     'whe_123',
   *   );
   * ```
   */
  retrieve(webhookEndpointID: string, options?: RequestOptions): APIPromise<OrganizationWebhookEndpoint> {
    return this._client.get(
      path`/organization/webhook_endpoints/${webhookEndpointID}`,
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Updates a webhook endpoint for the authenticated organization.
   *
   * @example
   * ```ts
   * const organizationWebhookEndpoint =
   *   await client.admin.organization.webhooks.update(
   *     'whe_123',
   *     {
   *       event_types: ['safety.warning_issued'],
   *       name: 'Operations warnings',
   *       url: 'https://example.com/openai/webhooks',
   *     },
   *   );
   * ```
   */
  update(
    webhookEndpointID: string,
    body: WebhookUpdateParams | null | undefined = {},
    options?: RequestOptions,
  ): APIPromise<OrganizationWebhookEndpoint> {
    return this._client.post(
      path`/organization/webhook_endpoints/${webhookEndpointID}`,
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Returns webhook endpoints for the authenticated organization in creation order.
   *
   * @example
   * ```ts
   * // Automatically fetches more pages as needed.
   * for await (const organizationWebhookEndpoint of client.admin.organization.webhooks.list()) {
   *   // ...
   * }
   * ```
   */
  list(
    query?: QueryParams<WebhookListParams> | null | undefined,
    options?: RequestOptions,
  ): PagePromise<OrganizationWebhookEndpointsPage, OrganizationWebhookEndpoint>;
  list(
    options?: QueryRequestOptions<WebhookListParams>,
  ): PagePromise<OrganizationWebhookEndpointsPage, OrganizationWebhookEndpoint>;
  list(
    query: WebhookListParams | QueryRequestOptions | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<OrganizationWebhookEndpointsPage, OrganizationWebhookEndpoint> {
    const normalizedOptions = normalizeRequestOptionsForQuery(query, ['after', 'limit', 'order'], options);
    if (normalizedOptions !== undefined) {
      options = normalizedOptions;
      query = {};
    }
    query = query as WebhookListParams | null | undefined;
    return this._client.getAPIList(
      '/organization/webhook_endpoints',
      CursorPage<OrganizationWebhookEndpoint>,
      resolveResourceRequestOptions(options, (options) => ({
        query,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Deletes a webhook endpoint for the authenticated organization.
   *
   * @example
   * ```ts
   * const organizationWebhookDeletion =
   *   await client.admin.organization.webhooks.delete(
   *     'whe_123',
   *   );
   * ```
   */
  delete(webhookEndpointID: string, options?: RequestOptions): APIPromise<OrganizationWebhookDeletion> {
    return this._client.delete(
      path`/organization/webhook_endpoints/${webhookEndpointID}`,
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Rotates the signing secret for a webhook endpoint in the authenticated
   * organization.
   *
   * @example
   * ```ts
   * const organizationWebhookEndpointWithSecret =
   *   await client.admin.organization.webhooks.rotateSecret(
   *     'whe_123',
   *     { keep_old_secret_active_for_24_hours: true },
   *   );
   * ```
   */
  rotateSecret(
    webhookEndpointID: string,
    body: WebhookRotateSecretParams | null | undefined = {},
    options?: RequestOptions,
  ): APIPromise<OrganizationWebhookEndpointWithSecret> {
    return this._client.post(
      path`/organization/webhook_endpoints/${webhookEndpointID}/rotate_secret`,
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        maxRetries: options?.maxRetries ?? 0,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Sends a sample event to a webhook endpoint for the authenticated organization.
   *
   * @example
   * ```ts
   * const organizationWebhookTestResult =
   *   await client.admin.organization.webhooks.test('whe_123', {
   *     event_type: 'safety.warning_issued',
   *   });
   * ```
   */
  test(
    webhookEndpointID: string,
    body: WebhookTestParams,
    options?: RequestOptions,
  ): APIPromise<OrganizationWebhookTestResult> {
    return this._client.post(
      path`/organization/webhook_endpoints/${webhookEndpointID}/test`,
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        maxRetries: options?.maxRetries ?? 0,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}

export type OrganizationWebhookEndpointsPage = CursorPage<OrganizationWebhookEndpoint>;

/**
 * Confirmation that the organization webhook endpoint was deleted.
 */
export interface OrganizationWebhookDeletion {
  /**
   * The ID of the deleted webhook endpoint.
   */
  id: string;

  /**
   * Always true after deletion.
   */
  deleted: true;

  /**
   * The object type, which is always webhook_endpoint.deleted.
   */
  object: 'webhook_endpoint.deleted';
}

export interface OrganizationWebhookEndpoint {
  /**
   * The unique ID of the webhook endpoint.
   */
  id: string;

  /**
   * The Unix timestamp when the endpoint was created.
   */
  created_at: number;

  /**
   * The event types that trigger deliveries to this endpoint.
   */
  event_types: Array<string>;

  /**
   * The human-readable name of the endpoint.
   */
  name: string;

  /**
   * The object type, which is always webhook_endpoint.
   */
  object: 'webhook_endpoint';

  /**
   * A masked hint for the endpoint's signing secret.
   */
  signing_secret_hint: string | null;

  /**
   * Last configuration or signing-secret change. Null for legacy endpoints without a
   * timestamp.
   */
  updated_at: number | null;

  /**
   * The HTTPS URL that receives webhook deliveries.
   */
  url: string;
}

export interface OrganizationWebhookEndpointWithSecret {
  /**
   * The unique ID of the webhook endpoint.
   */
  id: string;

  /**
   * The Unix timestamp when the endpoint was created.
   */
  created_at: number;

  /**
   * The event types that trigger deliveries to this endpoint.
   */
  event_types: Array<string>;

  /**
   * The human-readable name of the endpoint.
   */
  name: string;

  /**
   * The object type, which is always webhook_endpoint.
   */
  object: 'webhook_endpoint';

  /**
   * The endpoint's signing secret. This is returned only when the endpoint is
   * created or the secret is rotated.
   */
  signing_secret: string;

  /**
   * A masked hint for the endpoint's signing secret.
   */
  signing_secret_hint: string | null;

  /**
   * Last configuration or signing-secret change. Null for legacy endpoints without a
   * timestamp.
   */
  updated_at: number | null;

  /**
   * The HTTPS URL that receives webhook deliveries.
   */
  url: string;
}

/**
 * Webhook event types available to the authenticated organization.
 */
export interface OrganizationWebhookEventTypeList {
  /**
   * The webhook event types available to the authenticated organization.
   */
  data: Array<string>;

  /**
   * The object type, which is always list.
   */
  object: 'list';
}

/**
 * The destination response for an organization webhook test delivery.
 */
export interface OrganizationWebhookTestResult {
  /**
   * The event type sent in the test.
   */
  event_type: string;

  /**
   * The object type, which is always webhook_endpoint.test.
   */
  object: 'webhook_endpoint.test';

  /**
   * The HTTP status code returned by the endpoint.
   */
  status_code: number;

  /**
   * Whether the test request completed. Always true for returned results; use
   * status_code to determine the endpoint response.
   */
  success: true;

  /**
   * The ID of the webhook endpoint that received the test.
   */
  webhook_endpoint_id: string;
}

export interface WebhookCreateParams {
  /**
   * The event types that trigger deliveries to this endpoint.
   */
  event_types: Array<string>;

  /**
   * A human-readable name for the webhook endpoint.
   */
  name: string;

  /**
   * The HTTPS URL that receives webhook deliveries.
   */
  url: string;
}

export interface WebhookUpdateParams {
  /**
   * The complete set of event types that should trigger deliveries.
   */
  event_types?: Array<string>;

  /**
   * A new human-readable name for the webhook endpoint.
   */
  name?: string;

  /**
   * A new HTTPS URL that receives webhook deliveries.
   */
  url?: string;
}

export interface WebhookListParams extends Omit<CursorPageParams, 'after'> {
  /**
   * ID of the last webhook endpoint from the previous page.
   */
  after?: string | null;

  /**
   * Creation order, with ID as the tie-breaker.
   */
  order?: 'asc' | 'desc';
}

export interface WebhookRotateSecretParams {
  /**
   * Whether to keep the previous signing secret valid for 24 hours after rotation.
   * Defaults to true for workspace safety alerts and false for other organization
   * webhooks. Set to false to invalidate the previous secret immediately.
   */
  keep_old_secret_active_for_24_hours?: boolean;
}

export interface WebhookTestParams {
  /**
   * The event type to send as a sample delivery.
   */
  event_type: string;
}

Webhooks.EventTypes = EventTypes;

export declare namespace Webhooks {
  export {
    type OrganizationWebhookDeletion as OrganizationWebhookDeletion,
    type OrganizationWebhookEndpoint as OrganizationWebhookEndpoint,
    type OrganizationWebhookEndpointWithSecret as OrganizationWebhookEndpointWithSecret,
    type OrganizationWebhookEventTypeList as OrganizationWebhookEventTypeList,
    type OrganizationWebhookTestResult as OrganizationWebhookTestResult,
    type OrganizationWebhookEndpointsPage as OrganizationWebhookEndpointsPage,
    type WebhookCreateParams as WebhookCreateParams,
    type WebhookUpdateParams as WebhookUpdateParams,
    type WebhookListParams as WebhookListParams,
    type WebhookRotateSecretParams as WebhookRotateSecretParams,
    type WebhookTestParams as WebhookTestParams,
  };

  export { EventTypes as EventTypes };
}
