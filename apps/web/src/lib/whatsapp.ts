import 'server-only';
import { waNumber } from './phone';

/**
 * WhatsApp Business Platform (Meta Cloud API), sent from the shop's own business number.
 * Off until the server has WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID (Hostinger environment variables, never in the code).
 * Messages the shop starts must use templates approved by Meta; their names and texts are in docs/WHATSAPP.md.
 */
const TOKEN = process.env.WHATSAPP_TOKEN ?? '';
const PHONE_ID = process.env.WHATSAPP_PHONE_NUMBER_ID ?? '';
const VERSION = process.env.WHATSAPP_API_VERSION ?? 'v23.0';
const LANG = process.env.WHATSAPP_TEMPLATE_LANG ?? 'fr';

export const whatsappConfigured = () => Boolean(TOKEN && PHONE_ID);

export type WaTemplate = 'ct_commande_recu' | 'ct_compte_client' | 'ct_essayage' | 'ct_commande_prete';
export interface WaResult { sent: boolean; reason?: 'not_configured' | 'no_phone' | 'error'; detail?: string }

/** A template whose header is a document: WhatsApp downloads the file from `link` and the client receives it in the message. */
export interface WaDocument { link: string; filename: string }

export async function sendWhatsAppTemplate(phone: string | null | undefined, template: WaTemplate, params: string[], document?: WaDocument): Promise<WaResult> {
  if (!whatsappConfigured()) return { sent: false, reason: 'not_configured' };
  const to = waNumber(phone);
  if (!to) return { sent: false, reason: 'no_phone' };
  try {
    const res = await fetch(`https://graph.facebook.com/${VERSION}/${PHONE_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp', to, type: 'template',
        template: { name: template, language: { code: LANG }, components: [
          ...(document ? [{ type: 'header', parameters: [{ type: 'document', document: { link: document.link, filename: document.filename } }] }] : []),
          { type: 'body', parameters: params.map((text) => ({ type: 'text', text: text.slice(0, 900) })) },
        ] },
      }),
      cache: 'no-store',
    });
    if (!res.ok) { const j = await res.json().catch(() => null) as { error?: { message?: string } } | null; return { sent: false, reason: 'error', detail: j?.error?.message ?? String(res.status) }; }
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: 'error', detail: (e as Error).message };
  }
}
