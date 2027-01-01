import type TomSelect from 'tom-select';
import { createCitySelect } from '../lib/city-select';
import type { PersonRecord } from './people-data';

interface BulkRowRefs {
    datetime?: HTMLInputElement;
    city?: HTMLSelectElement;
}

// Factory function for bulk editor rows. Edits are committed through the
// people API; the server re-renders the rows.
export function bulkRow(person: PersonRecord) {
    return {
        person,
        draft: JSON.parse(JSON.stringify(person)) as PersonRecord,
        error: '',
        citySelect: null as TomSelect | null,
        init() {
            this.initCitySelect();
        },
        initCitySelect() {
            if (this.citySelect) return;
            const refs = (this as unknown as { $refs: BulkRowRefs }).$refs;
            const el = (this as unknown as { $el?: HTMLElement }).$el;
            const selectEl = refs.city ?? el?.querySelector('select');
            if (!selectEl) return;
            const city = createCitySelect(selectEl, null);
            this.citySelect = city;
            if (this.person.birth_city_id) {
                city.addOption({
                    id: this.person.birth_city_id,
                    // "City, Region, Country", the same label the date wheel's
                    // location field shows. Falls back to the stored name.
                    label: this.person.birth_city_label || this.person.birth_city || this.person.birth_city_id,
                });
                city.setValue(this.person.birth_city_id, true);
            }
            city.on('change', () => {
                const cityId = String(city.getValue());
                if (!cityId) return;
                const label = (city.options[cityId] as { label?: string } | undefined)?.label ?? '';
                this.draft.birth_city_id = cityId;
                this.draft.birth_city = label.split(',')[0].trim() || label;
                this.commit();
            });
        },
        async commit() {
            this.error = '';
            this.initCitySelect();
            const rawCity = this.citySelect?.getValue?.() || '';
            const cityValue = Array.isArray(rawCity) ? rawCity[0] ?? '' : rawCity;
            const datetimeValue = (this as unknown as { $refs: BulkRowRefs }).$refs.datetime?.value || '';
            if (this.draft.name.trim() === '' || cityValue === '') {
                this.error = 'Name and city are required';
                return;
            }
            if (cityValue && datetimeValue) {
                const [date, time] = datetimeValue.split('T');
                const label = (this.citySelect?.options?.[cityValue] as { label?: string } | undefined)?.label ?? '';
                const response = await fetch(`/api/people/${encodeURIComponent(this.person.id)}?view=table`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: this.draft.name,
                        birth_date: date,
                        birth_time: time || '00:00',
                        birth_city: label.split(',')[0].trim() || label,
                        birth_city_id: cityValue,
                        color: this.draft.color || '#ff14af',
                    }),
                    credentials: 'include',
                });
                if (!response.ok) {
                    this.error = 'Unable to save person';
                    return;
                }
                this.error = '';
                document.body.dispatchEvent(new Event('people:refresh'));
            } else {
                this.error = 'All fields are required';
            }
        },
        setDateTime(value: string) {
            const [date, time] = value.split('T');
            this.draft.birth_date = date;
            this.draft.birth_time = time || '00:00';
            this.commit();
        },
        setColor(value: string) {
            // The picker fires `element-changed` on its first render too; only
            // commit when the color actually changed.
            if (!value || value === this.draft.color) return;
            this.draft.color = value;
            this.commit();
        }
    };
}

// Expose globally for Alpine's x-data to find it (must run before Alpine.start())
if (typeof window !== 'undefined') {
    (window as Window & { bulkRow?: typeof bulkRow }).bulkRow = bulkRow;
}
