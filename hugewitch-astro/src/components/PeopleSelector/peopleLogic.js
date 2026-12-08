export function loadPeople() {
  // Logic to load people from session storage or URL
  const urlParams = new URLSearchParams(window.location.search);
  const people = urlParams.get('people')?.split(',') || [];
  return people;
}

export function savePeople(people) {
  // Logic to save people to session storage
  const url = new URL(window.location.href);
  url.searchParams.set('people', people.join(','));
  window.history.pushState({}, '', url.toString());
}

// Initialize on load
document.addEventListener('DOMContentLoaded', () => {
  const people = loadPeople();
  if (people.length > 0) {
    Alpine.store('selectedPeople', people);
  }
});