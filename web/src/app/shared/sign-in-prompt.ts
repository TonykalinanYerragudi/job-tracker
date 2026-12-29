import { Component, ElementRef, afterNextRender, inject, input, output } from '@angular/core';

// A small modal that asks a visitor to sign in. The parent decides what happens on each button.
@Component({
  selector: 'app-sign-in-prompt',
  template: `
    <div class="dialog-backdrop" (click)="cancel.emit()"></div>
    <div class="dialog card" role="dialog" aria-modal="true" aria-labelledby="sign-in-prompt-title"
         (keydown.escape)="cancel.emit()">
      <h2 id="sign-in-prompt-title">{{ title() }}</h2>
      @if (message()) {
        <p class="muted">{{ message() }}</p>
      }
      <div class="form-actions">
        <button type="button" class="button primary" (click)="signIn.emit()">Sign in</button>
        <button type="button" class="button" (click)="cancel.emit()">Cancel</button>
      </div>
    </div>
  `
})
export class SignInPromptComponent {
  readonly title = input.required<string>();
  readonly message = input<string | null>(null);
  readonly signIn = output<void>();
  readonly cancel = output<void>();

  constructor() {
    // Move keyboard focus into the dialog so Enter and Escape work right away.
    const host = inject(ElementRef<HTMLElement>);
    afterNextRender(() => host.nativeElement.querySelector('button')?.focus());
  }
}
