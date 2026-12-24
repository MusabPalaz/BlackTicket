import { normalizeObservable, refang } from '@black-ticket/shared';
import type { ObservableInputDto } from '../observables/dto/observable.dto';

/** What an analyst typed, in the form `indicatorText` holds. */
export function indicatorSearchTerm(text: string): string {
  return refang(text).trim().toLowerCase();
}

/**
 * An alert's indicators as searchable text, one per line.
 *
 * Normalised like the observables they become on a case, so a search finds an
 * address however the SIEM spelled it. A value that is not valid for its type is
 * kept as sent: it will be rejected on import, but it is still in the alert.
 */
export function indicatorText(items: Pick<ObservableInputDto, 'type' | 'value'>[]): string {
  const values = items.map((item) => {
    const result = normalizeObservable(item.type, item.value);
    return (result.ok ? result.value.normalized : refang(item.value)).trim().toLowerCase();
  });
  return [...new Set(values)].filter(Boolean).join('\n');
}
