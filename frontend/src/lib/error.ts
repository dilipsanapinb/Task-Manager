import { isAxiosError } from 'axios';

export function getErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message) && message.length > 0) return String(message[0]);

    // No response at all — the request never reached the server (API
    // restarting after a code change, wrong host/port, connection dropped).
    // Worth distinguishing: the bare fallback reads like the server refused
    // the action and sends debugging in entirely the wrong direction.
    if (!error.response) {
      return `Could not reach the server (${error.code ?? 'network error'}). It may be restarting — please try again.`;
    }

    // Got a response but no usable message: keep the status so the failure is
    // still identifiable.
    return `${fallback} (HTTP ${error.response.status})`;
  }
  return fallback;
}
