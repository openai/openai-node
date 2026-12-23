// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import * as WebhooksAPI from './webhooks';
import { APIPromise } from '../../../../core/api-promise';
import { RequestOptions } from '../../../../internal/request-options';

export class EventTypes extends APIResource {
  /**
   * Returns webhook event types visible to the authenticated organization.
   *
   * @example
   * ```ts
   * const organizationWebhookEventTypeList =
   *   await client.admin.organization.webhooks.eventTypes.list();
   * ```
   */
  list(options?: RequestOptions): APIPromise<WebhooksAPI.OrganizationWebhookEventTypeList> {
    return this._client.get(
      '/organization/webhook_event_types',
      Promise.resolve(options).then<RequestOptions>((options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}
