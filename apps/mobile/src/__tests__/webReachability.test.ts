import { WEB_REACHABILITY } from '@/lib/webReachability';

describe('web connection check', () => {
  it('counts any answer from the server as online, even a 404 from the site root', async () => {
    const test = WEB_REACHABILITY.reachabilityTest!;
    expect(await test({ status: 404 } as Response)).toBe(true);
    expect(await test({ status: 200 } as Response)).toBe(true);
  });

  it('asks for the app’s own address, not the site root', () => {
    expect(WEB_REACHABILITY.reachabilityUrl).toMatch(/\/$/);
  });
});
