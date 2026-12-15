export type CardGrid<T> = { grid: HTMLElement; items: T[] };

// Build just enough for the first screen synchronously. A new search replaces
// the grids, which also cancels unfinished work from the previous query.
export function fillCardGrids<T>(
  groups: CardGrid<T>[],
  renderCard: (item: T) => HTMLElement,
  bindImages: (cards: DocumentFragment) => void,
  isActive?: () => boolean
): void {
  let group = 0;
  let index = 0;
  function append(limit: number) {
    if (isActive && !isActive()) return;
    const deadline = performance.now() + 5;
    let count = 0;
    while (group < groups.length && count < limit) {
      const { grid, items } = groups[group];
      if (!grid.isConnected) return;
      const cards = document.createDocumentFragment();
      while (index < items.length && count < limit) {
        cards.appendChild(renderCard(items[index++]));
        count++;
        if (count >= 12 && performance.now() >= deadline) break;
      }
      bindImages(cards);
      grid.appendChild(cards);
      if (index === items.length) {
        group++;
        index = 0;
      }
      if (performance.now() >= deadline) break;
    }
    if (group < groups.length) requestAnimationFrame(() => append(60));
  }
  append(24);
}
