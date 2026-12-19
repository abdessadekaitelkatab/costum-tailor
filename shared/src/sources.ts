/** Where a client heard of the shop (profiles.acquisition_source). Labels: i18n source.<code>. */
export const CLIENT_SOURCES = ['facebook', 'instagram', 'tiktok', 'youtube', 'google_maps', 'google', 'recommendation', 'walk_by', 'returning', 'other'] as const;
export type ClientSource = (typeof CLIENT_SOURCES)[number];
export const isClientSource = (x: unknown): x is ClientSource => typeof x === 'string' && (CLIENT_SOURCES as readonly string[]).includes(x);
