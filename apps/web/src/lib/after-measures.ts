/** The order a client's first measurements interrupt: "<model slug>?<its query>", carried through the measurement pages.
 *  Only a slug and simple query characters pass, so the value can never lead outside the client's own order pages. */
export const orderResume = (v: unknown): string => typeof v === 'string' && v.length <= 400 && /^[a-z0-9-]+(\?[\w=&-]*)?$/i.test(v) ? v : '';

/** Address of that order once the measurement profile exists. */
export function resumeHref(orderBase: string, then: string, profileId: string): string {
  const [slug, query = ''] = orderResume(then).split('?');
  const q = new URLSearchParams(query);
  q.set('profile', profileId);
  return `${orderBase}${slug ? `/${slug}` : ''}?${q}`;
}
