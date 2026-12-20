export interface KuwaitArea {
  id: string;
  ar: string;
  en: string;
  lat: number;
  lng: number;
}

export const KUWAIT_AREAS: KuwaitArea[] = [
  { id: 'dajeej', ar: 'الضجيج - الفروانية', en: 'Al Dajeej - Farwaniya', lat: 29.2611, lng: 47.9497 },
  { id: 'farwaniya', ar: 'الفروانية', en: 'Farwaniya', lat: 29.2775, lng: 47.9586 },
  { id: 'khaitan', ar: 'خيطان', en: 'Khaitan', lat: 29.2889, lng: 47.9711 },
  { id: 'al_rai', ar: 'الري الصناعية', en: 'Al Rai Industrial', lat: 29.3136, lng: 47.9456 },
  { id: 'shuwaikh', ar: 'الشويخ الصناعية', en: 'Shuwaikh Industrial', lat: 29.3361, lng: 47.9344 },
  { id: 'ardiya', ar: 'العارضية الصناعية', en: 'Ardiya Industrial', lat: 29.2978, lng: 47.9036 },
  { id: 'jleeb', ar: 'جليب الشيوخ', en: 'Jleeb Al-Shuyoukh', lat: 29.2708, lng: 47.9219 },
  { id: 'kuwait_city', ar: 'مدينة الكويت', en: 'Kuwait City', lat: 29.3759, lng: 47.9774 },
  { id: 'sharq', ar: 'شرق - العاصمة', en: 'Sharq - Capital', lat: 29.3831, lng: 47.9897 },
  { id: 'hawalli', ar: 'حولي', en: 'Hawalli', lat: 29.3328, lng: 48.0286 },
  { id: 'salmiya', ar: 'السالمية', en: 'Salmiya', lat: 29.3339, lng: 48.0761 },
  { id: 'jabriya', ar: 'الجابرية', en: 'Jabriya', lat: 29.3189, lng: 48.0239 },
  { id: 'mishref', ar: 'مشرف', en: 'Mishref', lat: 29.2797, lng: 48.0594 },
  { id: 'bayan', ar: 'بيان', en: 'Bayan', lat: 29.3025, lng: 48.0467 },
  { id: 'sabah_al_salem', ar: 'صباح السالم', en: 'Sabah Al-Salem', lat: 29.2533, lng: 48.0628 },
  { id: 'mubarak_al_kabeer', ar: 'مبارك الكبير', en: 'Mubarak Al-Kabeer', lat: 29.2119, lng: 48.0706 },
  { id: 'qurain', ar: 'القرين', en: 'Al-Qurain', lat: 29.1981, lng: 48.0631 },
  { id: 'mahboula', ar: 'المهبولة', en: 'Mahboula', lat: 29.1458, lng: 48.1303 },
  { id: 'mangaf', ar: 'المنقف', en: 'Mangaf', lat: 29.0972, lng: 48.1306 },
  { id: 'fahaheel', ar: 'الفحيحيل', en: 'Fahaheel', lat: 29.0825, lng: 48.1303 },
  { id: 'ahmadi', ar: 'الأحمدي', en: 'Al Ahmadi', lat: 29.0769, lng: 48.0839 },
  { id: 'shuaiba', ar: 'الشعيبة الصناعية', en: 'Shuaiba Industrial', lat: 29.0358, lng: 48.1486 },
  { id: 'mina_abdullah', ar: 'ميناء عبدالله', en: 'Mina Abdullah', lat: 29.0014, lng: 48.1517 },
  { id: 'jahra', ar: 'الجهراء', en: 'Al Jahra', lat: 29.3375, lng: 47.6581 },
  { id: 'sulaibiya', ar: 'الصليبية الصناعية', en: 'Sulaibiya Industrial', lat: 29.2894, lng: 47.8264 },
  { id: 'amghara', ar: 'أمغرة الصناعية', en: 'Amghara Industrial', lat: 29.3106, lng: 47.7436 },
  { id: 'subhan', ar: 'صبحان الصناعية', en: 'Subhan Industrial', lat: 29.2392, lng: 47.9978 },
  { id: 'wafra', ar: 'الوفرة', en: 'Al Wafra', lat: 28.6003, lng: 48.0833 },
];

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function matchNearestKuwaitArea(lat: number, lng: number): { areaAr: string; areaEn: string; distanceKm: number } {
  const inKuwaitBounds = lat >= 28.45 && lat <= 30.15 && lng >= 46.45 && lng <= 48.65;
  let closest = KUWAIT_AREAS[0];
  let minDistance = haversineKm(lat, lng, closest.lat, closest.lng);

  for (let i = 1; i < KUWAIT_AREAS.length; i++) {
    const candidate = KUWAIT_AREAS[i];
    const dist = haversineKm(lat, lng, candidate.lat, candidate.lng);
    if (dist < minDistance) {
      minDistance = dist;
      closest = candidate;
    }
  }

  if (!inKuwaitBounds) {
    return {
      areaAr: `خارج نطاق الكويت (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      areaEn: `Outside Kuwait (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      distanceKm: minDistance,
    };
  }

  return {
    areaAr: closest.ar,
    areaEn: closest.en,
    distanceKm: minDistance,
  };
}

export async function resolveKuwaitAreaFromGps(
  lat: number,
  lng: number
): Promise<{ areaAr: string; areaEn: string }> {
  const fallback = matchNearestKuwaitArea(lat, lng);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const [arRes, enRes] = await Promise.all([
      fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=ar`, {
        signal: controller.signal,
      }),
      fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=en`, {
        signal: controller.signal,
      }),
    ]);
    clearTimeout(timer);

    if (arRes.ok && enRes.ok) {
      const arData = await arRes.json();
      const enData = await enRes.json();
      const arAddr = arData?.address || {};
      const enAddr = enData?.address || {};
      const arPart = arAddr.suburb || arAddr.neighbourhood || arAddr.city_district || arAddr.city || arAddr.state;
      const enPart = enAddr.suburb || enAddr.neighbourhood || enAddr.city_district || enAddr.city || enAddr.state;
      if (arPart && enPart) {
        return {
          areaAr: String(arPart).slice(0, 120),
          areaEn: String(enPart).slice(0, 120),
        };
      }
    }
  } catch {
    // Fall back deterministically to Kuwait district coordinate matcher
  }

  return {
    areaAr: fallback.areaAr.slice(0, 120),
    areaEn: fallback.areaEn.slice(0, 120),
  };
}
