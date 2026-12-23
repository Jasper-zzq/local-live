// Older mobile WebViews (e.g. Quark, UC, Android Chromium < 116, iOS Safari < 17.4)
// lack AbortSignal.any (and Chromium < 103 / Safari < 16 lack AbortSignal.timeout).

export function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === "function" && AbortSignal.timeout !== timeoutSignal)
    return AbortSignal.timeout(ms);
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
  }, ms);
  (timer as { unref?: () => void }).unref?.();
  return controller.signal;
}

export function combineSignals(signals: AbortSignal[]): AbortSignal {
  const aborted = signals.find((s) => s.aborted);
  const controller = new AbortController();
  if (aborted) {
    controller.abort(aborted.reason);
    return controller.signal;
  }
  const cleanups: (() => void)[] = [];
  for (const sig of signals) {
    const onAbort = () => {
      for (const cleanup of cleanups) cleanup();
      cleanups.length = 0;
      controller.abort(sig.reason);
    };
    sig.addEventListener("abort", onAbort, { once: true });
    cleanups.push(() => sig.removeEventListener("abort", onAbort));
  }
  return controller.signal;
}

export function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === "function") return AbortSignal.any(signals);
  return combineSignals(signals);
}

if (typeof AbortSignal !== "undefined") {
  if (typeof AbortSignal.timeout !== "function") {
    Object.defineProperty(AbortSignal, "timeout", {
      configurable: true,
      writable: true,
      value: timeoutSignal,
    });
  }
  if (typeof AbortSignal.any !== "function") {
    Object.defineProperty(AbortSignal, "any", {
      configurable: true,
      writable: true,
      value: combineSignals,
    });
  }
  if (typeof AbortSignal.prototype.throwIfAborted !== "function") {
    Object.defineProperty(AbortSignal.prototype, "throwIfAborted", {
      configurable: true,
      writable: true,
      value: function throwIfAborted(this: AbortSignal) {
        if (this.aborted) {
          throw this.reason ?? new DOMException("The operation was aborted.", "AbortError");
        }
      },
    });
  }
}
