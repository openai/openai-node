// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import * as AlertRulesAPI from './alert-rules';
import {
  AlertRuleCreateParams,
  AlertRuleDeleteParams,
  AlertRuleListParams,
  AlertRuleUpdateParams,
  AlertRules,
  DeletedHealthAlertRule,
  HealthAlertRule,
  HealthAlertRulesPage,
} from './alert-rules';
import * as AlertsAPI from './alerts';
import { Alerts, HealthAlert } from './alerts';

export class Health extends APIResource {
  alerts: AlertsAPI.Alerts = new AlertsAPI.Alerts(this._client);
  alertRules: AlertRulesAPI.AlertRules = new AlertRulesAPI.AlertRules(this._client);
}

Health.Alerts = Alerts;
Health.AlertRules = AlertRules;

export declare namespace Health {
  export { Alerts as Alerts, type HealthAlert as HealthAlert };

  export {
    AlertRules as AlertRules,
    type DeletedHealthAlertRule as DeletedHealthAlertRule,
    type HealthAlertRule as HealthAlertRule,
    type HealthAlertRulesPage as HealthAlertRulesPage,
    type AlertRuleCreateParams as AlertRuleCreateParams,
    type AlertRuleUpdateParams as AlertRuleUpdateParams,
    type AlertRuleListParams as AlertRuleListParams,
    type AlertRuleDeleteParams as AlertRuleDeleteParams,
  };
}
