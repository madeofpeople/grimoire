import { createCitySelect } from '../lib/city-select';

// Factory function for bulk editor rows. Edits are committed through the
// people API; the server re-renders the rows.
export function bulkRow(person: any) {
    return {
        person,
        draft: JSON.parse(JSON.stringify(person)),
        error: '',
        citySelect: null as any,
        initCitySelect() {
            if (this.citySelect) return;
            const selectEl = (this as any).$refs.city;
            if (selectEl) {
                this.citySelect = createCitySelect(selectEl, null);
            }
        },
        async commit() {
            this.error = '';
            this.initCitySelect();
            const cityValue = this.citySelect?.getValue?.() || '';
            const datetimeValue = (this as any).$refs.datetime?.value || '';
            if (this.draft.name.trim() === '' || cityValue === '') {
                this.error = 'Name and city are required';
                return;
            }
            if (cityValue && datetimeValue) {
                const [date, time] = datetimeValue.split('T');
                const response = await fetch(`/api/people/${encodeURIComponent(this.person.id)}?view=table`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: this.draft.name,
                        birth_date: date,
                        birth_time: time || '00:00',
                        birth_city_id: cityValue,
                        color: this.draft.color || 'var(--color-accent)',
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
            this.draft.date = date;
            this.draft.time = time || '00:00';
        }
    };
}

// Expose globally for Alpine's x-data to find it (must run before Alpine.start())
if (typeof window !== 'undefined') {
    (window as any).bulkRow = bulkRow;
}
