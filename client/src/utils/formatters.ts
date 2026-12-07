export function formatTimeAgo(dateStr: string): string {
  if (!dateStr || typeof dateStr !== 'string') return 'Recently';
  try {
    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) return 'Recently';
    const diffMin = Math.round((Date.now() - date.getTime()) / 60000);
    if (!Number.isFinite(diffMin) || diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    return `${Math.round(diffMin / 60)}h ago`;
  } catch {
    return 'Recently';
  }
}

export function formatAQILabel(category: string): string {
  if (!category || typeof category !== 'string') return 'Unknown';
  switch (category.toLowerCase()) {
    case 'good': return 'Satisfactory';
    case 'moderate': return 'Moderate';
    case 'poor': return 'Poor';
    case 'unhealthy': return 'Very Unhealthy';
    case 'severe': return 'Severe';
    case 'hazardous': return 'Hazardous / Emergency';
    default: return category;
  }
}
