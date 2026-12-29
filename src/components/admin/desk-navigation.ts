export function confirmDeskDeparture() {
  return !document.querySelector('[data-desk-unsaved="true"]') || window.confirm('Leave without saving your changes?');
}
