// Server-rendered HTML fragment for the People tab's person list.
//
// HTMX swaps this fragment into the people list container. The selection is
// carried in the URL param ?people=pb_id1,pb_id2, so the fragment marks the
// matching checkboxes as checked.

export interface PeopleFragmentPerson {
  id: string;
  name: string;
  color?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderPeopleListFragment(
  people: PeopleFragmentPerson[],
  selectedIds: string[],
): string {
  const selected = new Set(selectedIds);
  const rows = people
    .map((person) => {
      const checked = selected.has(person.id) ? ' checked' : '';
      return `<div class="people-row">
  <label class="people-option">
    <input type="checkbox" name="people" value="${escapeHtml(person.id)}"${checked} />
    <span>${escapeHtml(person.name)}</span>
  </label>
</div>`;
    })
    .join('\n');

  return `<div id="people-list-htmx" class="people-list">${rows}</div>`;
}
