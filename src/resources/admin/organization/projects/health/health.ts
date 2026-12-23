// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../../core/resource';
import * as AlertRulesAPI from './alert-rules';
import {
  AlertRuleCreateParams,
  AlertRuleDeleteParams,
  AlertRuleListParams,
  AlertRuleRetrieveParams,
  AlertRuleUpdateParams,
  AlertRules,
} from './alert-rules';
import * as AlertsAPI from './alerts';
import { AlertRetrieveParams, Alerts } from './alerts';

export class Health extends APIResource {
  alerts: AlertsAPI.Alerts = new AlertsAPI.Alerts(this._client);
  alertRules: AlertRulesAPI.AlertRules = new AlertRulesAPI.AlertRules(this._client);
}

Health.Alerts = Alerts;
Health.AlertRules = AlertRules;

export declare namespace Health {
  export { Alerts as Alerts, type AlertRetrieveParams as AlertRetrieveParams };

  export {
    AlertRules as AlertRules,
    type AlertRuleCreateParams as AlertRuleCreateParams,
    type AlertRuleRetrieveParams as AlertRuleRetrieveParams,
    type AlertRuleUpdateParams as AlertRuleUpdateParams,
    type AlertRuleListParams as AlertRuleListParams,
    type AlertRuleDeleteParams as AlertRuleDeleteParams,
  };
}
