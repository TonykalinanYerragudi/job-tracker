import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { App } from './app';
import { FakeAuth, createFakeAuth, provideFakeAuth } from './auth/testing';

describe('App header', () => {
  let auth: FakeAuth;

  async function render(options: { signedIn: boolean; name?: string | null }) {
    auth = createFakeAuth(options);
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideFakeAuth(auth)]
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    return fixture;
  }

  const text = (el: HTMLElement, selector: string) => el.querySelector(selector)?.textContent?.trim();
  const buttonNamed = (el: HTMLElement, label: string) =>
    Array.from(el.querySelectorAll('button')).find(b => b.textContent?.trim() === label);

  it('shows the brand', async () => {
    const fixture = await render({ signedIn: false });
    expect(text(fixture.nativeElement, '.brand')).toContain('Job Tracker');
  });

  it('signed in: shows the user name and a Sign out button that signs out', async () => {
    const fixture = await render({ signedIn: true, name: 'Ada Lovelace' });
    const el = fixture.nativeElement as HTMLElement;

    expect(text(el, '.user-name')).toBe('Ada Lovelace');
    const signOut = buttonNamed(el, 'Sign out');
    expect(signOut).toBeTruthy();

    signOut!.click();
    expect(auth.signOut).toHaveBeenCalledOnce();
  });

  it('signed in without a name: shows "Signed in" instead', async () => {
    const fixture = await render({ signedIn: true, name: null });
    expect(text(fixture.nativeElement, '.user-name')).toBe('Signed in');
  });

  it('signed out: shows the jobs links and a Sign in button, no user and no Sign out', async () => {
    const fixture = await render({ signedIn: false });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.user-name')).toBeNull();
    expect(buttonNamed(el, 'Sign out')).toBeUndefined();
    expect(Array.from(el.querySelectorAll('nav a')).map(a => a.textContent?.trim())).toEqual(['Jobs', 'Add job']);

    buttonNamed(el, 'Sign in')!.click();
    expect(auth.signIn).toHaveBeenCalledWith('/');
  });

  it('session expired: asks the user to sign in again and returns to the current page', async () => {
    const fixture = await render({ signedIn: true, name: 'Ada' });
    await TestBed.inject(Router).navigateByUrl('/'); // router.url is "/"
    auth.sessionExpired.set(true);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(text(el, '.session-expired span')).toContain('Your session has expired');
    buttonNamed(el, 'Sign in again')!.click();
    expect(auth.signIn).toHaveBeenCalledWith('/');
  });
});
