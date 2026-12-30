/** Ogni schermata scorre per conto suo (la pagina intera non scorre mai): qui si trova quella che scorre. */
export const scrollerOf = (el: Element) => el.closest<HTMLElement>(".app")!;

/** Riporta in cima la schermata aperta. */
export const scrollToTop = () => document.querySelector<HTMLElement>(".layer[data-top] > .app")?.scrollTo(0, 0);
