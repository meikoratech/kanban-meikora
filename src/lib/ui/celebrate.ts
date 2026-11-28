/**
 * Confete curto ao concluir uma task. Sem biblioteca: alguns <span> animados pelo
 * CSS (.confetti-piece em globals.css), removidos ao fim. Respeita "reduzir movimento"
 * e a preferencia guardada no navegador.
 */

const STORAGE_KEY = "kanban:celebrar";
const COLORS = ["#ff5a5f", "#e11d48", "#ffb3b5", "#f59e0b", "#10b981", "#ffffff"];
const PIECES = 28;

let lastPointer: { x: number; y: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("pointerup", (event) => (lastPointer = { x: event.clientX, y: event.clientY }), true);
}

export function celebrationEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setCelebrationEnabled(enabled: boolean) {
  try {
    if (enabled) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, "off");
  } catch {
    // Sem storage (modo privado): vale so nesta aba.
  }
}

export function celebrate(random: () => number = Math.random) {
  if (typeof window === "undefined" || !celebrationEnabled()) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const origin = lastPointer ?? { x: window.innerWidth / 2, y: window.innerHeight / 3 };
  for (let index = 0; index < PIECES; index += 1) {
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    piece.setAttribute("aria-hidden", "true");
    const angle = random() * Math.PI * 2;
    const distance = 60 + random() * 120;
    piece.style.left = `${origin.x}px`;
    piece.style.top = `${origin.y}px`;
    piece.style.background = COLORS[index % COLORS.length];
    piece.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
    piece.style.setProperty("--dy", `${Math.sin(angle) * distance + 80}px`);
    piece.style.setProperty("--rot", `${Math.round(random() * 720 - 360)}deg`);
    document.body.appendChild(piece);
    piece.addEventListener("animationend", () => piece.remove(), { once: true });
    window.setTimeout(() => piece.remove(), 1500);
  }
}
