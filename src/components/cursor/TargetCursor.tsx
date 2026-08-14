import { useEffect, useRef } from "react";
import gsap from "gsap";
import type { CursorSettings } from "../customization/CustomizationTypes";
import "./TargetCursor.css";

//These selectors identify the interactive elements that the frame can surround
const DEFAULT_TARGET_SELECTOR = "a, button, input, select, textarea, summary, [role='button'], [tabindex]:not([tabindex='-1']), .cursor-target, .line-sidebar__item, .track-marker, .circuit-node";

//TargetCursorProps contains visual settings and an optional custom target list
type TargetCursorProps = {
  settings: CursorSettings;
  targetSelector?: string;
};

//TargetCursor draws a custom pointer and snaps its frame around interactive elements
export default function TargetCursor({ settings, targetSelector = DEFAULT_TARGET_SELECTOR }: TargetCursorProps) {
  //cursorRef tracks the fixed pointer container and frameRef tracks its corner frame
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  //Set up pointer tracking and rebuild it whenever customization settings change
  useEffect(() => {
    const cursor = cursorRef.current;
    const frame = frameRef.current;
    //Stop when the elements are unavailable or the device uses a coarse pointer
    if (!cursor || !frame) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;

    //Respect reduced-motion preferences by removing animation duration
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reducedMotion ? 0 : Math.max(0, settings.hoverDuration);
    let activeTarget: Element | null = null;
    let spinTween: gsap.core.Tween | null = null;

    //Switch to the configured target color while hovering an interactive element
    const setCursorColor = (isTarget: boolean) => {
      frame.style.setProperty("--target-color", isTarget ? settings.cursorColorOnTarget : settings.cursorColor);
    };

    //Spin the free cursor frame until it reaches an interactive target
    const startSpin = () => {
      if (reducedMotion || spinTween) return;
      spinTween = gsap.to(frame, {
        rotation: 360,
        duration: Math.max(0.5, settings.spinDuration),
        ease: "none",
        repeat: -1,
      });
    };

    //Stop the free spin and return the frame to its normal rotation
    const stopSpin = () => {
      spinTween?.kill();
      spinTween = null;
      gsap.to(frame, { rotation: 0, duration, ease: "power3.out" });
    };

    //Resize and move the frame around the nearest supported target
    const animateFrame = (target: Element | null, clientX: number, clientY: number) => {
      //Walk up from the element under the pointer to the nearest target selector
      const nextTarget = target?.closest(targetSelector) ?? null;
      const rect = nextTarget?.getBoundingClientRect();
      const isTarget = Boolean(rect);

      //Update color and spin only when the active target actually changes
      if (nextTarget !== activeTarget) {
        activeTarget = nextTarget;
        setCursorColor(isTarget);
        if (isTarget) stopSpin();
        else startSpin();
      }

      //Return to the small free cursor when there is no target under the pointer
      if (!rect) {
        gsap.to(frame, { x: 0, y: 0, width: 34, height: 34, opacity: 1, duration, ease: "power3.out" });
        frame.style.setProperty("--parallax-x", "0px");
        frame.style.setProperty("--parallax-y", "0px");
        return;
      }

      //Add a nine-pixel gap around every side of the target element
      const frameWidth = rect.width + 18;
      const frameHeight = rect.height + 18;
      const offsetX = rect.left + rect.width / 2 - clientX;
      const offsetY = rect.top + rect.height / 2 - clientY;
      gsap.to(frame, {
        x: offsetX,
        y: offsetY,
        width: frameWidth,
        height: frameHeight,
        opacity: 1,
        duration,
        ease: "power3.out",
      });

      //Offset the corners slightly based on the pointer's position inside the target
      if (settings.parallaxOn) {
        const normalizedX = ((clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 8;
        const normalizedY = ((clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 8;
        frame.style.setProperty("--parallax-x", `${normalizedX.toFixed(2)}px`);
        frame.style.setProperty("--parallax-y", `${normalizedY.toFixed(2)}px`);
      } else {
        frame.style.setProperty("--parallax-x", "0px");
        frame.style.setProperty("--parallax-y", "0px");
      }
    };

    //quickTo reuses GSAP tweens so pointer movement stays efficient
    const quickX = gsap.quickTo(cursor, "x", { duration: reducedMotion ? 0 : 0.08, ease: "power3.out" });
    const quickY = gsap.quickTo(cursor, "y", { duration: reducedMotion ? 0 : 0.08, ease: "power3.out" });

    //handlePointerMove follows the pointer and checks the element beneath it
    const handlePointerMove = (event: PointerEvent) => {
      const element = document.elementFromPoint(event.clientX, event.clientY);
      quickX(event.clientX);
      quickY(event.clientY);
      animateFrame(element, event.clientX, event.clientY);
      cursor.style.opacity = "1";
    };

    //Hide the custom cursor when the pointer leaves the browser window
    const hideCursor = () => {
      cursor.style.opacity = "0";
      activeTarget = null;
    };

    //Apply the initial styles and center the frame using its current dimensions
    document.body.classList.toggle("target-cursor-active", settings.hideDefaultCursor);
    frame.style.setProperty("--target-color", settings.cursorColor);
    gsap.set(cursor, { x: window.innerWidth / 2, y: window.innerHeight / 2 });
    gsap.set(frame, {
      xPercent: -50,
      yPercent: -50,
      x: 0,
      y: 0,
      width: 34,
      height: 34,
      opacity: 1,
      rotation: 0,
    });
    startSpin();

    //Start listening for pointer movement and browser focus changes
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("blur", hideCursor);
    document.documentElement.addEventListener("mouseleave", hideCursor);

    //Remove listeners and animations when the component unmounts or resets
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("blur", hideCursor);
      document.documentElement.removeEventListener("mouseleave", hideCursor);
      spinTween?.kill();
      gsap.killTweensOf(cursor);
      gsap.killTweensOf(frame);
      document.body.classList.remove("target-cursor-active");
    };
  }, [settings, targetSelector]);

  return (
    //This element is visual only, so aria-hidden keeps it out of the accessibility tree
    <div ref={cursorRef} className="target-cursor" aria-hidden="true">
      <span className="target-cursor__dot" />
      <div ref={frameRef} className="target-cursor__frame">
        <span className="target-cursor__corner target-cursor__corner--tl" />
        <span className="target-cursor__corner target-cursor__corner--tr" />
        <span className="target-cursor__corner target-cursor__corner--br" />
        <span className="target-cursor__corner target-cursor__corner--bl" />
      </div>
    </div>
  );
}
