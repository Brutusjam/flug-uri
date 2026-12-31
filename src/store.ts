/** Kleine Einstellungen im Browser. Ohne Speicher gelten sie bis zum Neuladen. */
export const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
export const store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* gilt dann bis zum Neuladen */ } };

/** Auswahlknöpfe, von denen genau einer gilt. Mit `key` merkt sich der Browser die Wahl. */
export function choices(box: HTMLElement, name: string, list: [value: string, text: string][], pick: (v: string) => void, key = '') {
  const saved = (key && read(key)) || '', now = list.some(([v]) => v === saved) ? saved : list[0][0];
  for (const [value, text] of list) {
    const label = document.createElement('label'), input = Object.assign(document.createElement('input'), { type: 'radio', name, value, checked: value === now });
    input.addEventListener('change', () => { if (key) store(key, value); pick(value); });
    label.append(input, Object.assign(document.createElement('span'), { textContent: text }));
    box.append(label);
  }
  pick(now);
}
