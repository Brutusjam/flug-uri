/** Startbild vor dem Hauptmenü. Die Welt lädt dahinter weiter. */
export class Splash {
  /** true, solange das Startbild zu sehen ist */
  open = true;
  private readonly root = document.getElementById('splash')!;
  private readonly button: HTMLButtonElement;

  /** `behind`: alles, was hinter dem Startbild liegt; `done`: danach */
  constructor(behind: HTMLElement[], done: () => void) {
    // Gegenentwurf zum Vergleichen: ?start=neu
    if (new URLSearchParams(location.search).get('start') === 'neu') {
      const other = document.getElementById('splash-neu') as HTMLTemplateElement;
      this.root.replaceChildren(other.content.cloneNode(true));
      this.root.classList.add('neu');
    }
    this.button = document.getElementById('ready') as HTMLButtonElement;
    for (const b of behind) b.inert = true;
    this.button.focus();
    this.button.addEventListener('click', () => {
      if (!this.open) return;
      this.open = false;
      for (const b of behind) b.inert = false;
      this.root.classList.add('gone');
      this.root.inert = true;
      done();
    });
    addEventListener('keydown', (e) => {
      const start = e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space';
      // eine gehaltene Taste soll nicht gleich den nächsten Knopf drücken
      if (start && e.repeat) return e.preventDefault();
      // die Tasten gelten auch, wenn man vorher neben den Knopf geklickt hat
      if (!this.open || !start || e.target === this.button) return;
      e.preventDefault();
      this.button.click();
    }, true);
  }
}
