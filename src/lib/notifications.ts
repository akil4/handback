export type NotificationEventName =
  | "PERMIT_SUBMITTED"
  | "PERMIT_PARTIALLY_APPROVED"
  | "PERMIT_APPROVED"
  | "PERMIT_REJECTED"
  | "PERMIT_ACTIVATED"
  | "PERMIT_SUSPENDED"
  | "PERMIT_RESUMED"
  | "PERMIT_CANCELLED"
  | "PERMIT_CLOSED"
  | "PERMIT_CLOSED_VERIFIED"
  | "PERMIT_EXPIRED"
  | "EXTENSION_REQUESTED"
  | "EXTENSION_DECIDED";

export interface NotificationPayload {
  event: NotificationEventName;
  permitNumber: string;
  recipients: readonly string[];
  summary: string;
}

/**
 * Log-only notification stub. Swap in an email, SMS, or push provider for live alerts.
 * Logs intended recipients without dispatching external messages.
 */
export function notifyPermitEvent(payload: NotificationPayload): void {
  const target =
    payload.recipients.length > 0
      ? payload.recipients.join(", ")
      : "relevant stakeholders";
  console.info(
    `[notify stub] would notify ${target} about ${payload.permitNumber} (${payload.event}): ${payload.summary}`,
  );
}
