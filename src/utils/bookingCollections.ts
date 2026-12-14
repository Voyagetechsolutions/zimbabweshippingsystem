import { useEffect, useState } from 'react';

export type BookingRoute = {
  id: string;
  name: string;
  dates: Array<{ id: string; date: string; label: string; periodId: string; period: string }>;
};

export function validPickupPostcode(postcode: string, country: string) {
  const compact = postcode.replace(/\s/g, '').toUpperCase();
  const uk = /^(GIR0AA|[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2})$/;
  const ireland = /^(D6W|[AC-FHKNPRTV-Y][0-9]{2})[0-9AC-FHKNPRTV-Y]{4}$/;
  return /ireland/i.test(country) ? ireland.test(compact) || (compact.startsWith('BT') && uk.test(compact)) : uk.test(compact);
}

export function collectionSelectionChanged(message: string) {
  return /choose a (published|collection route)|collection date: this date is not published|collection schedule: select an approved route/i.test(message);
}

type Lookup = (country: string, postcode: string, city: string) => PromiseLike<{
  data: BookingRoute[] | null;
  error: unknown;
}>;

export function useBookingCollections(lookup: Lookup, country: string, postcode: string, city: string) {
  const code = postcode.replace(/\s/g, '').toUpperCase();
  const town = /ireland/i.test(country) ? city.trim() : '';
  const ready = validPickupPostcode(code, country) && (!/ireland/i.test(country) || Boolean(town));
  const [retry, setRetry] = useState(0);
  const addressKey = JSON.stringify([country, code, town]);
  const key = `${addressKey}:${retry}`;
  const [result, setResult] = useState<{ key: string; routes: BookingRoute[]; failed: boolean }>();
  const [choice, setChoice] = useState<{ key: string; routeId: string; dateId?: string }>();

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const { data, error } = await lookup(country, code, town);
        if (active) setResult({ key, routes: error ? [] : data ?? [], failed: Boolean(error) });
      } catch {
        if (active) setResult({ key, routes: [], failed: true });
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [lookup, country, code, town, ready, key]);

  const current = ready && result?.key === key ? result : undefined;
  const routes = current?.routes ?? [];
  const selection = choice?.key === addressKey ? choice : undefined;
  const route = routes.find((item) => item.id === selection?.routeId) ?? routes[0];
  const date = route?.dates.find((item) => item.id === selection?.dateId) ?? route?.dates[0];

  return {
    ready, routes, route, date, loading: ready && !current, failed: Boolean(current?.failed),
    selectRoute: (routeId: string) => setChoice({ key: addressKey, routeId }),
    selectDate: (dateId: string) => { if (route) setChoice({ key: addressKey, routeId: route.id, dateId }); },
    reload: () => setRetry((attempt) => attempt + 1),
  };
}
