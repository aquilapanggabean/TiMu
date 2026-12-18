import { useEffect, type RefObject } from 'react';
import { animate, stagger, type JSAnimation } from 'animejs';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface ScrollRevealOptions {
  translateY?: number;
  scale?: number;
  duration?: number;
  staggerMs?: number;
  ease?: string;
  threshold?: number;
  once?: boolean;
}

/**
 * Animates matching descendants inside `containerRef` when they enter the viewport.
 * Elements already inside or near the initial viewport animate immediately without hiding first.
 * Cleanup safely cancels animations and clears inline opacity/transform for StrictMode.
 */
export function useScrollReveal(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
  options: ScrollRevealOptions = {},
  deps: ReadonlyArray<unknown> = []
): void {
  const {
    translateY = 18,
    scale = 1,
    duration = 560,
    staggerMs = 65,
    ease = 'outExpo',
    threshold = 0.08,
    once = true,
  } = options;

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const nodes = Array.from(root.querySelectorAll<HTMLElement>(selector));
    if (nodes.length === 0) return;

    if (prefersReducedMotion()) {
      for (const node of nodes) {
        node.style.opacity = '';
        node.style.transform = '';
      }
      return;
    }

    const activeAnimations: JSAnimation[] = [];
    const hiddenPending: HTMLElement[] = [];

    const runReveal = (targets: HTMLElement[]) => {
      if (targets.length === 0) return;
      const anim = animate(targets, {
        opacity: [0, 1],
        translateY: [translateY, 0],
        ...(scale !== 1 ? { scale: [scale, 1] } : {}),
        duration,
        delay: targets.length > 1 ? stagger(staggerMs) : 0,
        ease,
        onComplete: () => {
          for (const el of targets) {
            el.style.opacity = '';
            el.style.transform = '';
          }
        },
      });
      activeAnimations.push(anim);
    };

    const rect = root.getBoundingClientRect();
    const inInitialView = rect.top <= window.innerHeight * 0.96;

    if (inInitialView || typeof IntersectionObserver === 'undefined') {
      runReveal(nodes);
      return () => {
        for (const anim of activeAnimations) anim.revert();
        for (const node of nodes) {
          node.style.opacity = '';
          node.style.transform = '';
        }
      };
    }

    for (const node of nodes) {
      node.style.opacity = '0';
      hiddenPending.push(node);
    }

    let revealed = false;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && (!revealed || !once)) {
            revealed = true;
            runReveal(nodes);
            if (once) observer.disconnect();
          }
        }
      },
      { threshold, rootMargin: '0px 0px -28px 0px' }
    );

    observer.observe(root);

    return () => {
      observer.disconnect();
      for (const anim of activeAnimations) anim.revert();
      for (const node of hiddenPending) {
        node.style.opacity = '';
        node.style.transform = '';
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selector, translateY, scale, duration, staggerMs, ease, threshold, once, ...deps]);
}

/**
 * Imperatively animates a batch of matching descendants inside a container (used on tab/filter switches).
 */
export function animateStaggerBatch(
  container: HTMLElement | null,
  selector: string,
  options: {
    translateY?: number;
    duration?: number;
    staggerMs?: number;
    ease?: string;
  } = {}
): () => void {
  if (!container || prefersReducedMotion()) return () => {};
  const nodes = Array.from(container.querySelectorAll<HTMLElement>(selector));
  if (nodes.length === 0) return () => {};

  const {
    translateY = 12,
    duration = 420,
    staggerMs = 55,
    ease = 'outExpo',
  } = options;

  const anim = animate(nodes, {
    opacity: [0, 1],
    translateY: [translateY, 0],
    duration,
    delay: nodes.length > 1 ? stagger(staggerMs) : 0,
    ease,
    onComplete: () => {
      for (const node of nodes) {
        node.style.opacity = '';
        node.style.transform = '';
      }
    },
  });

  return () => {
    anim.revert();
    for (const node of nodes) {
      node.style.opacity = '';
      node.style.transform = '';
    }
  };
}

/**
 * Smoothly rolls a numeric counter from `from` to `to` using animejs.
 */
export function animateCounterValue(
  from: number,
  to: number,
  onUpdate: (value: number) => void,
  duration = 560,
  ease = 'outExpo'
): () => void {
  if (prefersReducedMotion() || from === to) {
    onUpdate(to);
    return () => {};
  }

  const counter = { value: from };
  const anim = animate(counter, {
    value: to,
    duration,
    ease,
    onUpdate: () => {
      onUpdate(Math.round(counter.value));
    },
    onComplete: () => {
      onUpdate(to);
    },
  });

  return () => {
    anim.pause();
  };
}

/**
 * Crisp tactile hover elevation using GPU-only transform without altering layout dimensions.
 */
export function animateHoverElevation(el: HTMLElement | null, active: boolean): void {
  if (!el || prefersReducedMotion()) return;
  animate(el, {
    translateY: active ? -4 : 0,
    duration: active ? 220 : 260,
    ease: active ? 'outQuad' : 'outExpo',
  });
}

/**
 * Staggered entrance for elements matched by a document-level selector. Re-runs when `deps` change.
 */
export function useEntrance(
  selector: string,
  deps: ReadonlyArray<unknown> = [],
  options: { translateY?: number; staggerMs?: number; duration?: number } = {}
): void {
  const { translateY = 16, staggerMs = 70, duration = 560 } = options;
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
    if (nodes.length === 0) return;
    const anim = animate(nodes, {
      opacity: [0, 1],
      translateY: [translateY, 0],
      duration,
      delay: stagger(staggerMs),
      ease: 'outExpo',
      onComplete: () => {
        for (const el of nodes) {
          el.style.opacity = '';
          el.style.transform = '';
        }
      },
    });
    return () => {
      anim.revert();
      for (const el of nodes) {
        el.style.opacity = '';
        el.style.transform = '';
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selector, ...deps]);
}

/** Sweeps a horizontal progress fill from 0 to its width. */
export function useBarSweep(selector: string, deps: ReadonlyArray<unknown> = []): void {
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
    if (nodes.length === 0) return;
    for (const n of nodes) n.style.transformOrigin = 'left center';
    const anim = animate(nodes, { scaleX: [0, 1], duration: 900, delay: 250, ease: 'outExpo' });
    return () => {
      anim.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selector, ...deps]);
}
