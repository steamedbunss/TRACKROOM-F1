import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { gsap } from "gsap";
import "./PixelTransition.css";

// Props for the pixel wipe transition between two layers of content.
export type PixelTransitionProps = {
  firstContent: ReactNode;
  secondContent: ReactNode;
  gridSize?: number;
  pixelColor?: string;
  animationStepDuration?: number;
  once?: boolean;
  aspectRatio?: string;
  className?: string;
  style?: CSSProperties;
};

function PixelTransition({
  firstContent,
  secondContent,
  gridSize = 7,
  pixelColor = "currentColor",
  animationStepDuration = 0.3,
  once = false,
  aspectRatio = "100%",
  className = "",
  style = {},
}: PixelTransitionProps) {
  // DOM node that holds the generated pixel grid overlay.
  const pixelGridRef = useRef<HTMLDivElement | null>(null);

  // DOM node for the "revealed" second content layer.
  const activeRef = useRef<HTMLDivElement | null>(null);

  // Keep a handle to the mid-animation delayedCall so we can cancel it.
  const delayedCallRef = useRef<gsap.core.Tween | null>(null);

  // Whether the second content is currently showing.
  const [isActive, setIsActive] = useState(false);

  // Detect touch / coarse pointers so we use click instead of hover.
  const isTouchDevice = typeof window !== "undefined"
    && ("ontouchstart" in window || navigator.maxTouchPoints > 0 || window.matchMedia("(pointer: coarse)").matches);

  // Rebuild the pixel grid whenever the size or color changes.
  useEffect(() => {
    const pixelGridElement = pixelGridRef.current;
    if (!pixelGridElement) return;

    // Clear any previous pixels before creating a fresh grid.
    pixelGridElement.innerHTML = "";

    // Guard against zero or fractional grid sizes.
    const safeGridSize = Math.max(1, Math.round(gridSize));
    const size = 100 / safeGridSize;

    // Create one absolutely positioned div per cell in the grid.
    for (let row = 0; row < safeGridSize; row += 1) {
      for (let column = 0; column < safeGridSize; column += 1) {
        const pixel = document.createElement("div");
        pixel.classList.add("pixelated-image-card__pixel");
        pixel.style.backgroundColor = pixelColor;
        pixel.style.width = `${size}%`;
        pixel.style.height = `${size}%`;
        pixel.style.left = `${column * size}%`;
        pixel.style.top = `${row * size}%`;
        pixelGridElement.appendChild(pixel);
      }
    }
  }, [gridSize, pixelColor]);

  // Run the show/hide pixel animation in both directions.
  const animatePixels = (activate: boolean) => {
    setIsActive(activate);

    const pixelGridElement = pixelGridRef.current;
    const activeElement = activeRef.current;
    if (!pixelGridElement || !activeElement) return;

    const pixels = pixelGridElement.querySelectorAll<HTMLElement>(".pixelated-image-card__pixel");
    if (!pixels.length) return;

    // Kill any in-flight tweens so overlapping hovers do not fight each other.
    gsap.killTweensOf(pixels);
    delayedCallRef.current?.kill();

    // Start with every pixel hidden, then reveal them randomly.
    gsap.set(pixels, { display: "none" });

    const staggerDuration = animationStepDuration / pixels.length;

    gsap.to(pixels, {
      display: "block",
      duration: 0,
      stagger: { each: staggerDuration, from: "random" },
    });

    // Midway through the wipe, swap which content layer is visible.
    delayedCallRef.current = gsap.delayedCall(animationStepDuration, () => {
      activeElement.style.display = activate ? "block" : "none";
      activeElement.style.pointerEvents = activate ? "none" : "";
    });

    // After the swap, hide the pixels again with the same random stagger.
    gsap.to(pixels, {
      display: "none",
      duration: 0,
      delay: animationStepDuration,
      stagger: { each: staggerDuration, from: "random" },
    });
  };

  // Desktop: reveal on pointer enter if not already showing.
  const handleEnter = () => {
    if (!isActive) animatePixels(true);
  };

  // Desktop: hide again on leave unless once-mode is enabled.
  const handleLeave = () => {
    if (isActive && !once) animatePixels(false);
  };

  // Touch: tap toggles the revealed state (unless once-mode locks it on).
  const handleClick = () => {
    if (!isActive) animatePixels(true);
    else if (!once) animatePixels(false);
  };

  // Render the card shell with default content, active content, and the pixel overlay.
  return (
    <div
      className={`pixelated-image-card ${className}`}
      style={style}
      onMouseEnter={!isTouchDevice ? handleEnter : undefined}
      onMouseLeave={!isTouchDevice ? handleLeave : undefined}
      onClick={isTouchDevice ? handleClick : undefined}
      onFocus={!isTouchDevice ? handleEnter : undefined}
      onBlur={!isTouchDevice ? handleLeave : undefined}
      tabIndex={0}
    >
      {/* Aspect-ratio spacer so the card keeps a stable height. */}
      <div style={{ paddingTop: aspectRatio }} aria-hidden="true" />

      <div className="pixelated-image-card__default" aria-hidden={isActive}>{firstContent}</div>

      <div className="pixelated-image-card__active" ref={activeRef} aria-hidden={!isActive}>{secondContent}</div>

      <div className="pixelated-image-card__pixels" ref={pixelGridRef} aria-hidden="true" />
    </div>
  );
}

export default PixelTransition;
