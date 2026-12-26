import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../../src/i18n';
import HalfPriceModal from '../../src/components/offer/HalfPriceModal';

const reply = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

const submit = (email: string) => {
  render(<MemoryRouter><HalfPriceModal open onClose={() => {}} /></MemoryRouter>);
  fireEvent.change(screen.getByRole('textbox', { name: /email/i }), { target: { value: email } });
  fireEvent.submit(document.querySelector('form')!);
};

void React;
describe('HalfPriceModal', () => {
  beforeEach(() => vi.stubGlobal('fetch', reply(200, { ok: true })));
  afterEach(() => vi.unstubAllGlobals());

  it('states the renewal price and the email consent before the visitor submits', () => {
    render(<MemoryRouter><HalfPriceModal open onClose={() => {}} /></MemoryRouter>);
    expect(screen.getByText(/then €17\.99 a month/)).toBeTruthy();
    expect(screen.getByText(/you agree to get Libo emails/)).toBeTruthy();
  });
  it('sends the address with the consent version and asks to check the inbox', async () => {
    submit(' me@example.com ');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('me@example.com'));
    const body = JSON.parse((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
    expect(body).toMatchObject({ action: 'request', email: 'me@example.com', locale: 'en', website: '' });
    expect(body.consentVersion).toBeTruthy();
  });
  it('keeps the form and explains when the server refuses', async () => {
    vi.stubGlobal('fetch', reply(400, { ok: false, error: 'invalid_email' }));
    submit('nope');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/doesn't look right/));
    expect(document.querySelector('form')).toBeTruthy();
  });
});
