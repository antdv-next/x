import type { Ref } from "vue";

import {
  getCurrentInstance,
  nextTick,
  onBeforeUnmount,
  onMounted,
  onUpdated,
  shallowRef,
  watch,
} from "vue";

import {
  createFadeController,
  type FadeController,
  highlightFadeStore,
  isHighlightFadeSupported,
} from "../animation/highlightFade";

/**
 * Whether the highlight fade can run here; `false` on the server and after a
 * runtime failure.
 *
 * The server cannot tell, so it renders the DOM fade and its markup is what
 * the client hydrates: while hydrating (`vnode.el` already holds the
 * server-rendered node) the first client render keeps that structure and only
 * switches to the highlight engine after mount. A fresh client mount renders
 * the root itself and can use the engine right away.
 */
export const useHighlightFadeSupported = (): Ref<boolean> => {
  const hydrating = !!getCurrentInstance()?.vnode.el;
  const supported = shallowRef(isHighlightFadeSupported() && !hydrating);
  let unsubscribe: (() => void) | null = null;

  onMounted(() => {
    if (hydrating) {
      // Switch after this commit: the takeover baseline for the server markup
      // is recorded first, so text already on screen does not fade in again.
      void nextTick(() => {
        supported.value = isHighlightFadeSupported();
      });
    }
    unsubscribe = highlightFadeStore.subscribe(() => {
      supported.value = isHighlightFadeSupported();
    });
  });

  onBeforeUnmount(() => {
    unsubscribe?.();
    unsubscribe = null;
  });

  return supported;
};

interface Baseline {
  root: HTMLElement;
  /** Text already on screen; `null` means "whatever the root shows now" */
  text: string | null;
}

/**
 * Fade in text that arrives in the root while `streaming` is true. `mounted`
 * tells whether the root element is rendered. The root is read from a ref
 * rather than state because refs are attached before post-flush watchers run,
 * so the hydration commit already sees the server-rendered element. Post-flush
 * so that a newly created controller turns the first chunk transparent before
 * it is painted.
 */
export const useHighlightFade = (
  rootRef: Ref<HTMLElement | null>,
  mounted: Ref<boolean>,
  active: Ref<boolean>,
  streaming: Ref<boolean>,
  duration: Ref<number>,
): void => {
  let controller: FadeController | null = null;
  // What a new controller treats as already visible. Without an entry for the
  // current root, the content fades in from empty (a fresh answer's first
  // chunk).
  let baseline: Baseline | null = null;
  let stopTimer: (() => void) | null = null;

  const root = () => (mounted.value ? rootRef.value : null);

  // Content rendered without this fade (server HTML before hydration, the DOM
  // engine before switching) is already visible: take it over as is. The
  // switch into the engine arrives with the previous `active` value, before
  // the controller effect below runs for the new one.
  const takeOver = (wasActive: boolean | undefined) => {
    const element = root();
    if (!element) return;
    if (!active.value || wasActive === false) {
      baseline = { root: element, text: null };
    }
  };

  const dispose = () => {
    stopTimer?.();
    stopTimer = null;
    controller?.dispose();
    controller = null;
  };

  const run = () => {
    // A previous run's release timer must not outlive this run, as in an
    // effect cleanup.
    stopTimer?.();
    stopTimer = null;

    const element = root();
    if (!element || !active.value) return;
    if (streaming.value) {
      if (controller) {
        controller.setDuration(duration.value);
        controller.setStreaming(true);
      } else {
        controller = createFadeController(
          element,
          duration.value,
          baseline?.root === element ? baseline.text : "",
        );
      }
      return;
    }
    if (!controller) return;
    // Let the fades in flight finish, then stop observing. Remember the text
    // so that a resumed stream fades only what changed since.
    const current = controller;
    current.setStreaming(false);
    const timer = setTimeout(() => {
      baseline = { root: element, text: current.getText() };
      current.dispose();
      if (controller === current) controller = null;
    }, duration.value);
    stopTimer = () => clearTimeout(timer);
  };

  // Text rendered while no stream runs is on screen: keep it as the baseline
  // on every such commit, so a stream starting later fades only what it adds.
  const rememberVisibleText = () => {
    const element = root();
    if (element && active.value && !streaming.value && !controller) {
      baseline = { root: element, text: element.textContent ?? "" };
    }
  };

  onMounted(() => {
    takeOver(undefined);
    run();
    rememberVisibleText();
  });

  watch(
    [mounted, active],
    (_value, [, prevActive]) => {
      takeOver(prevActive);
      // The controller belongs to the current root and engine: drop it when
      // either changes, and let a newly active engine start from the baseline.
      dispose();
    },
    { flush: "post" },
  );

  watch([mounted, active, streaming, duration], run, { flush: "post" });

  onUpdated(rememberVisibleText);

  onBeforeUnmount(dispose);
};
