// Converts variable render-frame deltas into deterministic fixed simulation steps.
export function consumeFixedSteps(accumulatorMs, deltaMs, stepMs, maxSteps = 5) {
    if (![accumulatorMs, deltaMs, stepMs, maxSteps].every(Number.isFinite) || stepMs <= 0 || maxSteps < 1) {
        throw new TypeError('Invalid fixed-step clock arguments.');
    }
    const maxAccumulator = stepMs * maxSteps;
    const accumulated = Math.min(maxAccumulator, Math.max(0, accumulatorMs) + Math.max(0, deltaMs));
    const steps = Math.min(maxSteps, Math.floor((accumulated + 1e-8) / stepMs));
    return {
        steps,
        remainderMs: Math.max(0, accumulated - steps * stepMs),
    };
}
