/**
 * Pure Copilot error formatting (no DOM), so it can be unit-checked.
 * Wording stays simple English and always carries the error code/status
 * so a screenshot pinpoints the cause.
 */
export interface CopilotErrorLike {
  message?: string;
  code?: string;
  status?: number;
  httpStatus?: number;
  providerStatus?: string;
}

export function isNetworkFailure(err: CopilotErrorLike): boolean {
  // status 0 = fetch never got an HTTP response (offline, function
  // killed/timed out, or our own client timeout aborted it).
  return err.status === 0;
}

export function formatCopilotError(err: CopilotErrorLike): string {
  if (isNetworkFailure(err)) {
    return 'Could not reach the AI service (error NETWORK). Please check your connection and try again in a moment.';
  }
  const base =
    err.message ||
    (err.code === 'AI_UNAVAILABLE'
      ? 'The AI service is busy right now. Please try again in a moment.'
      : 'Something went wrong. Please try again.');
  const tag =
    err.httpStatus && !base.includes(`error ${err.httpStatus}`)
      ? ` (error ${err.httpStatus}${err.providerStatus ? ` ${err.providerStatus}` : ''})`
      : err.code && !base.includes(err.code)
        ? ` (${err.code})`
        : '';
  return `${base}${tag}`;
}
