# WhatsApp Business API (Meta Cloud API)

The platform sends WhatsApp messages automatically from the shop's business number once two server variables are set.
Until then, staff use the click-to-send WhatsApp buttons (they open WhatsApp on the device with the message ready).

## 1. Meta setup (done by the business owner)
1. A new phone number (SIM) that is **not** used in the WhatsApp app (or remove WhatsApp from it first).
2. https://developers.facebook.com → My Apps → Create app → type **Business** → add the **WhatsApp** product.
3. WhatsApp → API Setup → **Add phone number**, verify it by SMS/call, set the display name "COSTUM TAILOR".
4. Business settings → Users → **System users** → create one (Admin) → **Generate token** for the app with the
   permissions `whatsapp_business_messaging` and `whatsapp_business_management` (permanent token).
5. Note the **Phone number ID** (WhatsApp → API Setup).
6. Add a payment method in WhatsApp Manager (Meta charges per conversation/message).

## 2. Templates to create (WhatsApp Manager → Message templates, category **Utility**, language **French**)
Names must match exactly.

| Name | Body |
|---|---|
| `ct_commande_recu` | **Header: Document** (upload any sample PDF when creating it). Body: Bonjour {{1}}, merci pour votre commande {{2}} chez COSTUM TAILOR. Votre reçu est joint à ce message. |
| `ct_compte_client` | Bonjour {{1}}, votre compte COSTUM TAILOR est prêt pour suivre vos commandes, vos mesures et vos rendez-vous. Connexion : {{2}} · E-mail : {{3}} · Mot de passe provisoire : {{4}}. Changez-le après votre première connexion. |
| `ct_essayage` | Bonjour {{1}}, votre essayage pour la commande {{2}} est prévu {{3}}. À bientôt chez COSTUM TAILOR. |
| `ct_commande_prete` | Bonjour {{1}}, votre commande {{2}} est prête. Reste à payer : {{3}}. À bientôt chez COSTUM TAILOR. |

The receipt goes **as the PDF itself** in the message (no link): the server gives WhatsApp the receipt's private
address and WhatsApp attaches the file.

Meta may refuse a template that contains a password; if `ct_compte_client` is refused, remove the password part
and the client uses "Mot de passe oublié" on the sign-in page.

## 3. Server variables (Hostinger → the site → Environment variables; never in the code or the chat)
- `WHATSAPP_TOKEN` = the system-user token
- `WHATSAPP_PHONE_NUMBER_ID` = the phone number ID
- optional: `WHATSAPP_API_VERSION` (default `v23.0`), `WHATSAPP_TEMPLATE_LANG` (default `fr`)

Then redeploy. When are messages sent:
- order saved in the shop, or "Envoyer le reçu (PDF) sur WhatsApp" on the order page → `ct_commande_recu` with the PDF
- "Créer le compte du client" → `ct_compte_client`
- fitting date set or changed → `ct_essayage`
- order moved to "Prête" → `ct_commande_prete`

## Until the API is set up
"Envoyer le reçu (PDF) sur WhatsApp" sends the PDF file itself, never a link:
- iPad / iPhone / Android / Safari on Mac: the share sheet opens with the PDF → WhatsApp → the client.
  If the client is not in WhatsApp yet, open their chat first (link under the button), then send the PDF again.
- Android app 2.1+: Android's share sheet with the PDF.
- Mac app and computer browsers: the PDF is saved in Downloads and the client's WhatsApp chat opens: drop the file in.
