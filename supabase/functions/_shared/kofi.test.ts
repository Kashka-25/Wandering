import { describe, expect, it } from 'vitest';
import { readKofi, sameToken } from './kofi';

const TOKEN = 'e58df006-d830-4114-96e9-6bbbfcb2b776';

/** Shaped like Ko-fi's documented example, as a monthly membership payment. */
const membership = {
  verification_token: TOKEN,
  message_id: '2defe7b3-a0a9-4495-991c-ad08cd0dc51d',
  timestamp: '2026-11-22T15:22:49Z',
  type: 'Subscription',
  is_public: true,
  from_name: 'Jo Example',
  message: 'For the stars',
  amount: '4.00',
  url: 'https://ko-fi.com/Home/CoffeeShop?txid=00000000-1111-2222-3333-444444444444',
  email: 'Jo.Example@Example.com',
  currency: 'AUD',
  is_subscription_payment: true,
  is_first_subscription_payment: true,
  kofi_transaction_id: '00000000-1111-2222-3333-444444444444',
  shop_items: null,
  tier_name: 'Celestial Atlas',
  shipping: null,
};

describe('Ko-fi webhooks', () => {
  it('reads a membership payment', () => {
    expect(readKofi(JSON.stringify(membership), TOKEN)).toEqual({
      kind: 'membership',
      payment: {
        messageId: membership.message_id,
        transactionId: membership.kofi_transaction_id,
        email: 'jo.example@example.com',
        amount: 4,
        currency: 'AUD',
        tier: 'Celestial Atlas',
        paidAt: '2026-11-22T15:22:49.000Z',
      },
    });
  });

  it('refuses anything without the right verification token', () => {
    expect(readKofi(JSON.stringify({ ...membership, verification_token: 'guess' }), TOKEN)).toEqual(
      {
        kind: 'bad_token',
      },
    );
    expect(readKofi(JSON.stringify(membership), '')).toEqual({ kind: 'bad_token' });
    const { verification_token: _t, ...noToken } = membership;
    void _t;
    expect(readKofi(JSON.stringify(noToken), TOKEN)).toEqual({ kind: 'bad_token' });
  });

  it('ignores tips and shop orders: they do not unlock the atlas', () => {
    const tip = { ...membership, type: 'Donation', is_subscription_payment: false };
    expect(readKofi(JSON.stringify(tip), TOKEN)).toEqual({ kind: 'ignored' });
    const shop = { ...membership, type: 'Shop Order', is_subscription_payment: false };
    expect(readKofi(JSON.stringify(shop), TOKEN)).toEqual({ kind: 'ignored' });
  });

  it.each([
    [null],
    ['not json'],
    [JSON.stringify({ ...membership, email: 'no-at-sign' })],
    [JSON.stringify({ ...membership, timestamp: 'yesterday' })],
    [JSON.stringify({ ...membership, kofi_transaction_id: '' })],
  ])('refuses a malformed payload %#', (data) => {
    expect(readKofi(data, TOKEN)).toEqual({ kind: 'malformed' });
  });

  it('compares tokens fully', () => {
    expect(sameToken('abc', 'abc')).toBe(true);
    expect(sameToken('abc', 'abd')).toBe(false);
    expect(sameToken('abc', 'abcd')).toBe(false);
  });
});
