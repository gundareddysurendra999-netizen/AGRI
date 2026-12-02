/**
 * Haversine Distance Formula Utility
 * Calculates the great-circle distance between two points on the Earth's surface (in kilometers).
 */
export function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth's mean radius in kilometers
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
    Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;
  
  return parseFloat(distance.toFixed(1));
}

export function estimateTransitTimeHours(distanceKm, averageSpeedKmh = 20) {
  // Adds 15 minutes (0.25h) buffer for preparation and dispatch
  return parseFloat((distanceKm / averageSpeedKmh + 0.25).toFixed(2));
}
