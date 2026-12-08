/**
 * Computes the next focusable tab/item index for roving-tabindex keyboard navigation.
 * Returns null if the pressed key is not a supported navigation key or totalCount <= 0.
 */
export function getNextRovingIndex(
  key: string,
  currentIndex: number,
  totalCount: number
): number | null {
  if (!Number.isInteger(totalCount) || totalCount <= 0) return null;
  const safeCurrent = Math.min(Math.max(0, currentIndex), totalCount - 1);

  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (safeCurrent + 1) % totalCount;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (safeCurrent - 1 + totalCount) % totalCount;
    case 'Home':
      return 0;
    case 'End':
      return totalCount - 1;
    default:
      return null;
  }
}
