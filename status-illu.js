// Illustrationen der Statusseite (haviko.-Satz): füllt Platzhalter [data-illu-slot] mit dem Motiv.
// Eigenes Modul, damit status.js ohne Modul-Syntax auskommt; lädt von der eigenen Adresse (CSP script-src 'self').
import { illustration } from "./illustrations.js?v=1";

function fill() {
  document.querySelectorAll("[data-illu-slot]:not([data-illu-done])").forEach((el) => {
    el.dataset.illuDone = "1";
    el.innerHTML = illustration(el.dataset.illuSlot, { size: Number(el.dataset.illuSize) || 160 });
  });
}
fill();
new MutationObserver(fill).observe(document.documentElement, { childList: true, subtree: true });
