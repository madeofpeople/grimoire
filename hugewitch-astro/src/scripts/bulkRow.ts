import Alpine from 'alpinejs';
import { createCitySelect } from '../lib/city-select';
import { DEFAULT_PERSON_COLOR } from '../lib/people';
import type { PeopleListStore } from './people-store';

// Factory function for bulk editor rows
export function bulkRow(person: any) {
    return {
        person,
        draft: JSON.parse(JSON.stringify(person)),
        error: '',
        citySelect: null as any,
        initCitySelect() {
            if (this.citySelect) return;
            const selectEl = this.$refs.city;
            if (selectEl) {
                this.citySelect = createCitySelect(selectEl, null);
            }
        },
        commit() {
            this.error = '';
            this.initCitySelect();
            const cityValue = this.citySelect?.getValue?.() || '';
            const datetimeValue = this.$refs.datetime?.value || '';
            if (this.draft.name.trim() === '' || cityValue === '') {
                this.error = 'Name and city are required';
                return;
            }
            if (cityValue && datetimeValue) {
                const store = Alpine.store('peopleList') as PeopleListStore;
                const index = store.people.findIndex((item: any) => item.id === this.person.id);
                if (index !== -1) {
                    store.people[index] = {
                        ...store.people[index],
                        name: this.draft.name,
                        birth_date: this.draft.date,
                        birth_time: this.draft.time || '00:00',
                        birth_city_id: cityValue,
                        birth_city_tz: undefined,
                        birth_lat: undefined,
                        birth_lon: undefined,
                        color: this.draft.color || 'var(--color-accent)',
                    };
                    this.error = '';
                }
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