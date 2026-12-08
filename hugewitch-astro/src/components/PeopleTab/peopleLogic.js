import { pb } from '../../lib/pb';
import { createCitySelect } from '../../client/scripts/utils/city-selector';

// Extract city selection logic from grimoire.js
function createCitySelector(selector, errorTarget) {
  let request;
  const select = createCitySelect(selector, errorTarget);
  
  return {
    select,
    addOption: (option) => select.addOption(option),
    setValue: (value, silent) => select.setValue(value, silent),
    on: (event, callback) => select.on(event, callback),
    clear: (silent) => select.clear(silent),
  };
}

// Extract people form logic from grimoire.js
function handlePersonForm(personForm, personError, personCity, personName, personDateTime) {
  const form = personForm;
  const errorTarget = personError;
  const citySelector = createCitySelector('#person-city', errorTarget);
  
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorTarget.textContent = '';
    const name = personName.value.trim();
    const [date, time] = personDateTime.value.split('T');
    const cityId = String(citySelector.select.getValue());
    
    if (!name || !date || !time || !cityId) {
      errorTarget.textContent = 'Please fill in a name, birth date and time, and city.';
      return;
    }
    
    try {
      const cityResponse = await fetch(`/api/cities?id=${encodeURIComponent(cityId)}`);
      if (cityResponse.ok) {
        const city = await cityResponse.json();
        const { tz, latitude: lat, longitude: lon } = city || {};
        const store = Alpine.store('peopleList');
        const failure = store.add({
          name,
          date,
          time,
          place: city?.label || '',
          cityId,
          tz,
          lat,
          lon,
        });
        if (failure) {
          errorTarget.textContent = failure;
        } else {
          form.reset();
          citySelector.clear();
          personForm.resetModal();
        }
      }
    } catch (error) {
      console.error('Unable to load city details:', error);
      errorTarget.textContent = 'Failed to load city details.';
    }
  });
}

// Export functions for use in PeopleTab.astro
export { createCitySelector, handlePersonForm };