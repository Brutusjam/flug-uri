import type { Kind } from './animal';
import { choices } from './store';

export type Task = 'frei' | 'rettung' | 'tiere' | 'nebel' | 'milch' | 'gipfel';
export type Page = 'aufgaben' | 'figur' | 'wetter' | 'karte' | 'tierbuch' | 'tasten' | 'einstellungen';

const START: Record<Task, string> = { frei: 'Losfliegen', rettung: 'Rettung starten', tiere: 'Tiere suchen', nebel: 'Suche starten', milch: 'Auftrag annehmen', gipfel: 'Rätsel lösen' };
const AGAIN: Record<Task, string> = { frei: 'Zurück zum Start', rettung: 'Neu starten', tiere: 'Andere Gruppe suchen', nebel: 'Neue Suche', milch: 'Neuer Auftrag', gipfel: 'Neues Rätsel' };
const HINT: Record<Kind | 'egal', string> = {
  egal: 'Zuerst kommen Tiere, die in deinem Tierbuch noch fehlen.',
  steinbock: 'Steinböcke leben weit oben an steilen Felsen, ab etwa 1750 m.',
  gaemse: 'Gämsen leben an felsigen Hängen über dem Wald, ab etwa 1250 m.',
  murmeltier: 'Murmeltiere wohnen in Bauen auf Alpwiesen, ab etwa 1400 m.',
};
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Einstiegsmenü und Pause: links die Bereiche, rechts der Inhalt, unten der Startknopf. */
export class Menu {
  /** Laufende Aufgabe, null vor dem ersten Start */
  running: { task: Task; kind: Kind | null } | null = null;
  task: Task = 'frei';
  kind: Kind | null = null;
  page: Page = 'aufgaben';
  onStart: (fresh: boolean) => void = () => {};
  onPage: (p: Page) => void = () => {};
  readonly go = $<HTMLButtonElement>('go');
  private readonly root = $('menu');
  private readonly again = $<HTMLButtonElement>('again');
  private readonly tabs = [...document.querySelectorAll<HTMLButtonElement>('#nav button')];

  constructor() {
    for (const b of this.tabs) b.addEventListener('click', () => this.show(b.value as Page));
    for (const i of this.tasks) i.addEventListener('change', () => { this.task = i.value as Task; this.refresh(); });
    choices($('kinds'), 'kind', [['egal', 'Egal welche'], ['steinbock', 'Steinböcke'], ['gaemse', 'Gämsen'], ['murmeltier', 'Murmeltiere']], (v) => {
      this.kind = v === 'egal' ? null : (v as Kind);
      $('habitat').textContent = HINT[v as Kind | 'egal'];
      this.refresh();
    });
    this.go.addEventListener('click', () => this.onStart(!this.same));
    this.again.addEventListener('click', () => this.onStart(true));
    // Eingabetaste auf einer Auswahl startet
    this.root.addEventListener('keydown', (e) => { if (e.code === 'Enter' && e.target instanceof HTMLInputElement && !this.go.disabled) { e.preventDefault(); this.go.click(); } });
  }

  private get tasks() { return document.querySelectorAll<HTMLInputElement>('input[name=task]'); }
  private get same() { return this.running?.task === this.task && (this.task !== 'tiere' || this.running.kind === this.kind); }

  ready() {
    this.go.disabled = false;
    this.show(this.page);
    this.refresh();
  }

  /** Setzt die Auswahl auf das, was gerade läuft. `info`: Stand der Aufgabe */
  open(page: Page, info: string) {
    if (this.running) {
      this.task = this.running.task;
      this.kind = this.running.kind;
      for (const i of this.tasks) i.checked = i.value === this.task;
      const kind = document.querySelector<HTMLInputElement>(`input[name=kind][value=${this.kind ?? 'egal'}]`)!;
      kind.checked = true;
      $('habitat').textContent = HINT[this.kind ?? 'egal'];
    }
    $('state').textContent = info;
    this.root.inert = false;
    this.root.classList.remove('gone');
    this.show(page);
    this.refresh();
  }
  close() {
    this.root.classList.add('gone');
    this.root.inert = true;
  }

  show(page: Page) {
    this.page = page;
    for (const b of this.tabs) b.ariaCurrent = b.value === page ? 'page' : null;
    for (const s of document.querySelectorAll<HTMLElement>('#pane > section')) s.hidden = s.id !== `p-${page}`;
    $('pane').scrollTop = 0;
    this.onPage(page);
  }

  private refresh() {
    $('hunt').hidden = this.task !== 'tiere';
    $('fact').hidden = this.task !== 'nebel';
    $('fact-milch').hidden = this.task !== 'milch';
    if (this.go.disabled) return;
    this.go.textContent = this.same ? 'Weiter' : START[this.task];
    this.again.hidden = !this.same;
    this.again.textContent = AGAIN[this.task];
  }
}
