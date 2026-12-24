const HANDLED_ERROR = Symbol('arecofixHandledError');

type HandledError = {
    [HANDLED_ERROR]?: boolean;
};

/**
 * Marks an error as already logged/notified by a lower layer (e.g. the HTTP
 * interceptor) so the global error handler does not emit a duplicate event.
 */
export function markErrorHandled(error: unknown): void {
    if (!error || typeof error !== 'object') return;
    try {
        (error as HandledError)[HANDLED_ERROR] = true;
    } catch {
        // Frozen/non-extensible error objects are safe to ignore.
    }
}

export function isErrorHandled(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    return (error as HandledError)[HANDLED_ERROR] === true;
}
